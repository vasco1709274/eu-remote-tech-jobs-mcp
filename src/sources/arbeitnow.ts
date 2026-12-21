import { sharedCache } from "../cache.js";
import { fetchJson } from "../http.js";
import {
  classifyEuRemote,
  classifyRoleCategory,
  detectVisaSponsorship,
  extractSkills,
  isTechRole,
  parseSalaryEur,
  stripHtmlToSnippet,
} from "../normalize.js";
import type { NormalizedJob, SourceFetchStatus } from "../types.js";

interface ArbeitnowJob {
  slug: string;
  company_name: string;
  title: string;
  description?: string;
  remote?: boolean;
  url: string;
  tags?: string[];
  job_types?: string[];
  location?: string;
  created_at?: number;
}

interface ArbeitnowResponse {
  data?: ArbeitnowJob[];
}

const CACHE_KEY = "source:arbeitnow:v1";

export async function fetchArbeitnowJobs(): Promise<{
  jobs: NormalizedJob[];
  status: SourceFetchStatus;
}> {
  const started = performance.now();
  const cached = sharedCache.get(CACHE_KEY) as { jobs: NormalizedJob[]; fetchedCount: number } | undefined;
  if (cached) {
    return {
      jobs: cached.jobs,
      status: {
        source: "arbeitnow",
        ok: true,
        fetchedCount: cached.fetchedCount,
        euRemoteCount: cached.jobs.length,
        cached: true,
        latencyMs: Math.round(performance.now() - started),
      },
    };
  }

  try {
    // Fetch first 2 pages (~200 recent EU jobs) concurrently
    const pages = await Promise.allSettled([
      fetchJson<ArbeitnowResponse>("https://www.arbeitnow.com/api/job-board-api?page=1", { timeoutMs: 9000 }),
      fetchJson<ArbeitnowResponse>("https://www.arbeitnow.com/api/job-board-api?page=2", { timeoutMs: 9000 }),
    ]);

    const rawJobs: ArbeitnowJob[] = [];
    for (const p of pages) {
      if (p.status === "fulfilled" && Array.isArray(p.value.data)) {
        rawJobs.push(...p.value.data);
      }
    }
    if (rawJobs.length === 0) {
      throw new Error("Arbeitnow returned 0 jobs across requested pages");
    }

    const normalized: NormalizedJob[] = [];
    for (const j of rawJobs) {
      if (!j.title || !j.company_name || !j.url) continue;
      const loc = j.location ?? "Europe";
      const descText = stripHtmlToSnippet(j.description, 600);
      const { isEuEligible, remoteScope } = classifyEuRemote(loc, descText, j.remote === true);
      if (!isEuEligible || !j.remote) continue;

      const roleCategory = classifyRoleCategory(j.title, (j.tags ?? []).join(" "));
      const skills = extractSkills(`${j.title} ${descText}`, j.tags ?? []);
      if (!isTechRole(j.title, roleCategory, skills)) continue;

      // Look for salary mention in description snippet
      const salaryMatch = descText.match(/(?:€|EUR|\$|USD|£|GBP)\s?\d[\d.,kK\s–-]{2,24}/i);
      const salary = parseSalaryEur(salaryMatch?.[0] ?? null);

      normalized.push({
        id: `arbeitnow:${j.slug}`,
        title: j.title.trim(),
        company: j.company_name.trim(),
        source: "arbeitnow",
        url: j.url,
        locationRaw: loc,
        remoteScope: remoteScope === "other" ? "country_eu" : remoteScope,
        isEuEligible: true,
        roleCategory,
        skills,
        ...salary,
        visaSponsorship: detectVisaSponsorship(descText),
        employmentType: j.job_types?.[0] ?? null,
        postedAt: j.created_at ? new Date(j.created_at * 1000).toISOString() : null,
        snippet: descText.slice(0, 320),
      });
    }

    sharedCache.set(CACHE_KEY, { jobs: normalized, fetchedCount: rawJobs.length });
    return {
      jobs: normalized,
      status: {
        source: "arbeitnow",
        ok: true,
        fetchedCount: rawJobs.length,
        euRemoteCount: normalized.length,
        cached: false,
        latencyMs: Math.round(performance.now() - started),
      },
    };
  } catch (err) {
    return {
      jobs: [],
      status: {
        source: "arbeitnow",
        ok: false,
        fetchedCount: 0,
        euRemoteCount: 0,
        cached: false,
        latencyMs: Math.round(performance.now() - started),
        error: err instanceof Error ? err.message : String(err),
      },
    };
  }
}
