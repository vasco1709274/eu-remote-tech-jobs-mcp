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

interface RemotiveJob {
  id: number;
  url: string;
  title: string;
  company_name: string;
  category?: string;
  tags?: string[];
  job_type?: string;
  publication_date?: string;
  candidate_required_location?: string;
  salary?: string;
  description?: string;
}

interface RemotiveResponse {
  jobs?: RemotiveJob[];
}

export const REMOTIVE_ATTRIBUTION =
  "Source: Remotive (https://remotive.com) — keep clickable Remotive job URL & linkback.";

const CACHE_KEY = "source:remotive:v1";

export async function fetchRemotiveJobs(): Promise<{
  jobs: NormalizedJob[];
  status: SourceFetchStatus;
}> {
  const started = performance.now();
  const cached = sharedCache.get(CACHE_KEY) as { jobs: NormalizedJob[]; fetchedCount: number } | undefined;
  if (cached) {
    return {
      jobs: cached.jobs,
      status: {
        source: "remotive",
        ok: true,
        fetchedCount: cached.fetchedCount,
        euRemoteCount: cached.jobs.length,
        cached: true,
        latencyMs: Math.round(performance.now() - started),
      },
    };
  }

  try {
    // Remotive rate-limit guidance: keep requests minimal & cached (10-min TTL)
    const data = await fetchJson<RemotiveResponse>(
      "https://remotive.com/api/remote-jobs?category=software-dev&limit=150",
      { timeoutMs: 9000 }
    );
    const rawJobs = data.jobs ?? [];
    const normalized: NormalizedJob[] = [];

    for (const j of rawJobs) {
      if (!j.title || !j.company_name || !j.url) continue;
      const loc = j.candidate_required_location ?? "";
      const descText = stripHtmlToSnippet(j.description, 500);
      const { isEuEligible, remoteScope } = classifyEuRemote(loc, descText, true);
      if (!isEuEligible) continue;

      const roleCategory = classifyRoleCategory(j.title, j.category ?? "");
      const skills = extractSkills(`${j.title} ${descText}`, j.tags ?? []);
      if (!isTechRole(j.title, roleCategory, skills)) continue;

      const salary = parseSalaryEur(j.salary);
      normalized.push({
        id: `remotive:${j.id}`,
        title: j.title.trim(),
        company: j.company_name.trim(),
        source: "remotive",
        url: j.url, // MUST remain clickable Remotive URL per Remotive API terms
        attribution: REMOTIVE_ATTRIBUTION,
        locationRaw: loc || "Worldwide (Remote)",
        remoteScope,
        isEuEligible: true,
        roleCategory,
        skills,
        ...salary,
        visaSponsorship: detectVisaSponsorship(descText),
        employmentType: j.job_type ?? null,
        postedAt: j.publication_date ? new Date(j.publication_date).toISOString() : null,
        snippet: descText.slice(0, 320),
      });
    }

    sharedCache.set(CACHE_KEY, { jobs: normalized, fetchedCount: rawJobs.length });
    return {
      jobs: normalized,
      status: {
        source: "remotive",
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
        source: "remotive",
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
