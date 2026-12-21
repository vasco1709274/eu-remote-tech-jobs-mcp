import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { startStandbyServer, type StandbyServerHandle } from "../src/server.js";
import type {
  CompanyRolesResult,
  MarketSummaryResult,
  SearchJobsResult,
} from "../src/types.js";

describe("Apify Standby MCP Server end-to-end (live APIs)", () => {
  let handle: StandbyServerHandle;
  let client: Client;
  let baseUrl: string;

  before(async () => {
    handle = await startStandbyServer(0);
    baseUrl = `http://127.0.0.1:${handle.port}`;
    client = new Client({ name: "integration-test-client", version: "1.0.0" });
    const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`));
    await client.connect(transport);
  });

  after(async () => {
    await client.close();
    await handle.close();
  });

  it("responds 200 to Apify Standby readiness probe and /health", async () => {
    const probe = await fetch(`${baseUrl}/`, {
      headers: { "x-apify-container-server-readiness-probe": "1" },
    });
    assert.equal(probe.status, 200);
    assert.equal(await probe.text(), "ok");

    const health = await fetch(`${baseUrl}/health`);
    assert.equal(health.status, 200);
    const body = (await health.json()) as { status: string; mcpEndpoint: string; memoryMb: { rss: number } };
    assert.equal(body.status, "ok");
    assert.equal(body.mcpEndpoint, "/mcp");
    assert.ok(body.memoryMb.rss < 256, `Expected RSS < 256 MB, got ${body.memoryMb.rss} MB`);
  });

  it("lists all 3 MCP tools via Streamable HTTP", async () => {
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name).sort();
    assert.deepEqual(names, [
      "get_company_open_roles",
      "search_eu_remote_jobs",
      "summarize_eu_remote_market",
    ]);
  });

  it("executes live search_eu_remote_jobs across Remotive, Arbeitnow, Greenhouse, and Ashby", async () => {
    const t0 = performance.now();
    const coldResp = await client.callTool({
      name: "search_eu_remote_jobs",
      arguments: { limit: 40 },
    });
    const coldMs = Math.round(performance.now() - t0);

    const textBlock = (coldResp.content as { type: string; text: string }[])[0];
    assert.equal(textBlock.type, "text");
    const parsed = JSON.parse(textBlock.text) as SearchJobsResult;

    console.log(
      `[LIVE search_eu_remote_jobs] cold=${coldMs}ms totalMatched=${parsed.totalMatched} returned=${parsed.returnedCount}`
    );
    for (const s of parsed.sources) {
      console.log(
        `  source=${s.source} ok=${s.ok} fetched=${s.fetchedCount} euRemote=${s.euRemoteCount} cached=${s.cached} latency=${s.latencyMs}ms${s.error ? " err=" + s.error : ""}`
      );
    }

    assert.ok(parsed.totalMatched > 10, `Expected >10 live EU remote jobs, got ${parsed.totalMatched}`);
    assert.ok(parsed.jobs.length > 0);
    assert.ok(parsed.sources.filter((s) => s.ok).length >= 5, "Expected >=5 healthy live sources");

    // Verify Remotive attribution & clickable URL compliance if any Remotive job returned
    const remotiveJobs = parsed.jobs.filter((j) => j.source === "remotive");
    for (const rj of remotiveJobs) {
      assert.ok(rj.url.startsWith("https://remotive.com/"), `Remotive URL must link to remotive.com: ${rj.url}`);
      assert.ok(rj.attribution?.includes("remotive.com"), "Remotive job must include attribution linkback");
    }

    // Verify warm TTL cache hit latency
    const t1 = performance.now();
    await client.callTool({
      name: "search_eu_remote_jobs",
      arguments: { query: "engineer", limit: 10 },
    });
    const warmMs = Math.round(performance.now() - t1);
    console.log(`[LIVE search_eu_remote_jobs] warm(cached)=${warmMs}ms`);
    assert.ok(warmMs < 500, `Expected warm cached MCP call < 500ms, got ${warmMs}ms`);
  });

  it("executes live get_company_open_roles against Greenhouse, Ashby, and Lever", async () => {
    const [ghRes, ashbyRes, leverRes] = await Promise.all([
      client.callTool({
        name: "get_company_open_roles",
        arguments: { ats: "greenhouse", board_slug: "gitlab", eu_remote_only: true, limit: 10 },
      }),
      client.callTool({
        name: "get_company_open_roles",
        arguments: { ats: "ashby", board_slug: "linear", limit: 10 },
      }),
      client.callTool({
        name: "get_company_open_roles",
        arguments: { ats: "lever", board_slug: "zoox", limit: 5 },
      }),
    ]);

    const gh = JSON.parse((ghRes.content as { text: string }[])[0].text) as CompanyRolesResult;
    const ashby = JSON.parse((ashbyRes.content as { text: string }[])[0].text) as CompanyRolesResult;
    const lever = JSON.parse((leverRes.content as { text: string }[])[0].text) as CompanyRolesResult;

    console.log(
      `[LIVE get_company_open_roles] greenhouse:gitlab=${gh.totalOpenRoles} (euMatched=${gh.matchedCount}), ashby:linear=${ashby.totalOpenRoles}, lever:zoox=${lever.totalOpenRoles}`
    );

    assert.ok(gh.totalOpenRoles > 0, "Expected live GitLab roles on Greenhouse");
    assert.ok(ashby.totalOpenRoles > 0, "Expected live Linear roles on Ashby");
    assert.ok(lever.totalOpenRoles > 0, "Expected live Zoox roles on Lever");
  });

  it("executes live summarize_eu_remote_market and verifies memory stays well under 256 MB", async () => {
    const t0 = performance.now();
    const resp = await client.callTool({
      name: "summarize_eu_remote_market",
      arguments: { days_window: 7 },
    });
    const latencyMs = Math.round(performance.now() - t0);
    const summary = JSON.parse((resp.content as { text: string }[])[0].text) as MarketSummaryResult;

    const mem = process.memoryUsage();
    const rssMb = Math.round((mem.rss / 1024 / 1024) * 10) / 10;
    const heapMb = Math.round((mem.heapUsed / 1024 / 1024) * 10) / 10;

    console.log(
      `[LIVE summarize_eu_remote_market] latency=${latencyMs}ms totalJobs=${summary.totalEuRemoteJobs} new7d=${summary.newInWindowCount} withSalary=${summary.jobsWithSalaryCount} medianEur=${summary.salaryEurStats.median}`
    );
    console.log(
      `[TOP SKILLS] ${summary.topSkills.slice(0, 6).map((s) => `${s.skill}(${s.count})`).join(", ")}`
    );
    console.log(`[MEMORY] RSS=${rssMb} MB | HeapUsed=${heapMb} MB (limit: 256 MB)`);

    assert.ok(summary.totalEuRemoteJobs > 10);
    assert.ok(summary.topSkills.length > 0);
    assert.ok(summary.bySource.length >= 2);
    assert.ok(rssMb < 256, `Expected RSS < 256 MB, got ${rssMb} MB`);
  });
});
