import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { TtlCache } from "../src/cache.js";
import {
  classifyEuRemote,
  classifyRoleCategory,
  deduplicateJobs,
  detectVisaSponsorship,
  extractSkills,
  parseSalaryEur,
  stripHtmlToSnippet,
} from "../src/normalize.js";
import type { NormalizedJob } from "../src/types.js";

describe("normalize utilities", () => {
  it("classifies EU, EMEA, Worldwide, and US-only remote locations accurately", () => {
    assert.deepEqual(classifyEuRemote("Remote - EU", "", true), {
      isEuEligible: true,
      remoteScope: "eu",
    });
    assert.deepEqual(classifyEuRemote("EMEA Remote", "", true), {
      isEuEligible: true,
      remoteScope: "emea",
    });
    assert.deepEqual(classifyEuRemote("Worldwide", "", true), {
      isEuEligible: true,
      remoteScope: "worldwide",
    });
    assert.deepEqual(classifyEuRemote("Remote - Portugal", "", true), {
      isEuEligible: true,
      remoteScope: "country_eu",
    });
    assert.deepEqual(classifyEuRemote("USA Only", "", true), {
      isEuEligible: false,
      remoteScope: "other",
    });
    assert.deepEqual(classifyEuRemote("San Francisco, CA", "", false), {
      isEuEligible: false,
      remoteScope: "other",
    });
  });

  it("parses and normalizes salaries in EUR, USD, GBP, and k-shorthand", () => {
    const eur = parseSalaryEur("€75,000 - €95,000");
    assert.equal(eur.salaryCurrency, "EUR");
    assert.equal(eur.minSalaryEur, 75000);
    assert.equal(eur.maxSalaryEur, 95000);

    const usd = parseSalaryEur("$100k - $150k");
    assert.equal(usd.salaryCurrency, "USD");
    assert.equal(usd.minSalaryEur, 92000);
    assert.equal(usd.maxSalaryEur, 138000);

    const gbp = parseSalaryEur("£80,000");
    assert.equal(gbp.salaryCurrency, "GBP");
    assert.equal(gbp.minSalaryEur, 93600);

    const none = parseSalaryEur("Competitive compensation");
    assert.equal(none.minSalaryEur, null);
    assert.equal(none.maxSalaryEur, null);
  });

  it("extracts skills, role categories, visa sponsorship, and clean HTML snippets", () => {
    const skills = extractSkills("Senior TypeScript & PostgreSQL Engineer with Kubernetes and AWS");
    assert.ok(skills.includes("TypeScript"));
    assert.ok(skills.includes("PostgreSQL"));
    assert.ok(skills.includes("Kubernetes"));
    assert.ok(skills.includes("AWS"));

    assert.equal(classifyRoleCategory("Senior DevOps & Kubernetes Engineer"), "devops-infra");
    assert.equal(classifyRoleCategory("Staff Machine Learning Engineer"), "data-ai");
    assert.equal(classifyRoleCategory("Full-Stack TypeScript Developer"), "fullstack");
    assert.equal(classifyRoleCategory("Engineering Manager, Core Platform"), "engineering-management");

    assert.equal(detectVisaSponsorship("We offer full relocation and visa sponsorship to Germany."), "yes");
    assert.equal(detectVisaSponsorship("Unfortunately we cannot sponsor visas for this role."), "no");
    assert.equal(detectVisaSponsorship("Flexible remote hours."), "unknown");

    const snippet = stripHtmlToSnippet("<p>Hello <b>EU</b>&nbsp;world!</p><script>alert(1)</script>", 50);
    assert.equal(snippet, "Hello EU world!");
  });

  it("deduplicates identical company+title jobs while merging skills and preferring richer records", () => {
    const base: NormalizedJob = {
      id: "arbeitnow:1",
      title: "Senior Backend Engineer",
      company: "Acme Corp",
      source: "arbeitnow",
      url: "https://arbeitnow.com/1",
      locationRaw: "EU Remote",
      remoteScope: "eu",
      isEuEligible: true,
      roleCategory: "backend",
      skills: ["Go"],
      salaryRaw: null,
      salaryCurrency: null,
      minSalaryEur: null,
      maxSalaryEur: null,
      visaSponsorship: "unknown",
      employmentType: null,
      postedAt: null,
      snippet: "Go role",
    };
    const richer: NormalizedJob = {
      ...base,
      id: "greenhouse:acme:2",
      source: "greenhouse",
      url: "https://boards.greenhouse.io/acme/jobs/2",
      skills: ["PostgreSQL"],
      minSalaryEur: 90000,
      maxSalaryEur: 110000,
    };

    const deduped = deduplicateJobs([base, richer]);
    assert.equal(deduped.length, 1);
    assert.equal(deduped[0].source, "greenhouse");
    assert.ok(deduped[0].skills.includes("Go"));
    assert.ok(deduped[0].skills.includes("PostgreSQL"));
  });

  it("enforces TTL expiration and maxEntries bound in TtlCache", async () => {
    const cache = new TtlCache<string>(30, 2);
    cache.set("a", "1");
    cache.set("b", "2");
    cache.set("c", "3");
    assert.equal(cache.size, 2);
    assert.equal(cache.get("a"), undefined);
    assert.equal(cache.get("c"), "3");

    await new Promise((r) => setTimeout(r, 45));
    assert.equal(cache.get("c"), undefined);
  });
});
