import { Actor } from "apify";
import { safeCharge } from "./billing.js";
import { startStandbyServer } from "./server.js";
import {
  getCompanyOpenRoles,
  searchEuRemoteJobs,
  summarizeEuRemoteMarket,
} from "./sources/index.js";
import type { AtsProvider, RoleCategory, SourceId } from "./types.js";

interface ActorRunInput {
  mode?: "search" | "company_roles" | "market_summary";
  query?: string;
  skills?: string[];
  roleCategory?: RoleCategory | "all";
  minSalaryEur?: number;
  visaSponsorship?: boolean;
  sources?: SourceId[];
  limit?: number;
  ats?: AtsProvider;
  boardSlug?: string;
  euRemoteOnly?: boolean;
  daysWindow?: number;
}

function isStandbyMode(): boolean {
  const origin = process.env.APIFY_META_ORIGIN ?? Actor.config.get("metaOrigin");
  return origin === "STANDBY" || process.env.STANDBY_MODE === "true";
}

function resolvePort(): number {
  const envPort =
    process.env.ACTOR_WEB_SERVER_PORT ??
    process.env.ACTOR_STANDBY_PORT ??
    process.env.PORT;
  if (envPort && Number.isFinite(Number(envPort))) {
    return Number(envPort);
  }
  const cfgPort = Actor.config.get("containerPort") ?? Actor.config.get("standbyPort");
  return typeof cfgPort === "number" && cfgPort > 0 ? cfgPort : 4321;
}

await Actor.init();

if (isStandbyMode()) {
  const port = resolvePort();
  const handle = await startStandbyServer(port);
  console.log(
    `[eu-remote-tech-jobs-mcp] Standby MCP server listening on http://0.0.0.0:${handle.port}/mcp`
  );

  const shutdown = async () => {
    console.log("[eu-remote-tech-jobs-mcp] Shutting down Standby server...");
    await handle.close();
    await Actor.exit();
  };

  process.once("SIGTERM", () => void shutdown());
  process.once("SIGINT", () => void shutdown());
} else {
  const input = (await Actor.getInput<ActorRunInput>()) ?? {};
  const mode = input.mode ?? "search";

  if (mode === "company_roles") {
    if (!input.ats || !input.boardSlug) {
      await Actor.fail("When mode='company_roles', both 'ats' and 'boardSlug' are required.");
    } else {
      await safeCharge("company-roles-lookup", 1);
      const result = await getCompanyOpenRoles({
        ats: input.ats,
        boardSlug: input.boardSlug,
        query: input.query,
        euRemoteOnly: input.euRemoteOnly ?? false,
        limit: input.limit ?? 30,
      });
      if (result.jobs.length > 0) {
        await Actor.pushData(result.jobs);
      }
      await Actor.setValue("OUTPUT", result);
      console.log(
        `[eu-remote-tech-jobs-mcp] Pushed ${result.returnedCount}/${result.totalOpenRoles} roles from ${result.ats}:${result.boardSlug}`
      );
    }
  } else if (mode === "market_summary") {
    await safeCharge("market-summary", 1);
    const summary = await summarizeEuRemoteMarket({
      roleCategory: input.roleCategory ?? "all",
      sources: input.sources,
      daysWindow: input.daysWindow ?? 7,
    });
    await Actor.pushData(summary);
    await Actor.setValue("OUTPUT", summary);
    console.log(
      `[eu-remote-tech-jobs-mcp] Market summary computed across ${summary.totalEuRemoteJobs} EU remote tech jobs.`
    );
  } else {
    await safeCharge("job-search-query", 1);
    const result = await searchEuRemoteJobs({
      query: input.query,
      skills: input.skills,
      roleCategory: input.roleCategory ?? "all",
      minSalaryEur: input.minSalaryEur,
      visaSponsorship: input.visaSponsorship,
      sources: input.sources,
      limit: input.limit ?? 25,
    });
    if (result.jobs.length > 0) {
      await Actor.pushData(result.jobs);
    }
    await Actor.setValue("OUTPUT", result);
    console.log(
      `[eu-remote-tech-jobs-mcp] Pushed ${result.returnedCount} of ${result.totalMatched} matched EU remote tech jobs.`
    );
  }

  await Actor.exit();
}
