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
import type { AtsProvider, NormalizedJob, SourceFetchStatus } from "../types.js";

export interface CuratedBoard {
  ats: AtsProvider;
  slug: string;
  companyName: string;
  allRemoteHint?: boolean;
}

/**
 * Verified live HTTP 200 public ATS boards of prominent EU-hiring remote tech companies.
 */
export const CURATED_EU_BOARDS: CuratedBoard[] = [
  { ats: "greenhouse", slug: "gitlab", companyName: "GitLab", allRemoteHint: true },
  { ats: "greenhouse", slug: "grafanalabs", companyName: "Grafana Labs", allRemoteHint: true },
  { ats: "ashby", slug: "linear", companyName: "Linear", allRemoteHint: true },
  { ats: "ashby", slug: "posthog", companyName: "PostHog", allRemoteHint: true },
  { ats: "ashby", slug: "supabase", companyName: "Supabase", allRemoteHint: true },
  { ats: "ashby", slug: "n8n", companyName: "n8n", allRemoteHint: true },
];

// --- Greenhouse ---
interface GreenhouseJob {
  id: number;
  title: string;
  absolute_url: string;
  updated_at?: string;
  location?: { name?: string };
  departments?: { name?: string }[];
  content?: string;
}
interface GreenhouseResponse {
  jobs?: GreenhouseJob[];
}

// --- Lever ---
interface LeverPosting {
  id: string;
  text: string;
  hostedUrl: string;
  createdAt?: number;
  categories?: {
    location?: string;
    team?: string;
    department?: string;
    commitment?: string;
  };
  workplaceType?: string;
  descriptionPlain?: string;
  salaryRange?: { min?: number; max?: number; currency?: string };
}

// --- Ashby ---
interface AshbyJob {
  id: string;
  title: string;
  jobUrl?: string;
  applyUrl?: string;
  location?: string;
  secondaryLocations?: { location?: string }[];
  department?: string;
  team?: string;
  employmentType?: string;
  isRemote?: boolean;
  publishedAt?: string;
  descriptionPlain?: string;
  descriptionHtml?: string;
  compensation?: {
    compensationTierSummary?: string;
  };
}
interface AshbyResponse {
  jobs?: AshbyJob[];
}

function prettifySlug(slug: string): string {
  return slug
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export async function fetchAtsBoard(
  ats: AtsProvider,
  boardSlug: string,
  companyNameOverride?: string,
  allRemoteHint = false
): Promise<{ jobs: NormalizedJob[]; cached: boolean; latencyMs: number; totalOpenRoles: number }> {
  const slug = boardSlug.trim().toLowerCase();
  const cacheKey = `ats:${ats}:${slug}:v1`;
  const started = performance.now();

  const cached = sharedCache.get(cacheKey) as { jobs: NormalizedJob[]; totalOpenRoles: number } | undefined;
  if (cached) {
    return {
      jobs: cached.jobs,
      totalOpenRoles: cached.totalOpenRoles,
      cached: true,
      latencyMs: Math.round(performance.now() - started),
    };
  }

  const companyName = companyNameOverride ?? prettifySlug(slug);
  let normalized: NormalizedJob[] = [];
  let totalOpenRoles = 0;

  if (ats === "greenhouse") {
    const data = await fetchJson<GreenhouseResponse>(
      `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs`,
      { timeoutMs: 8500 }
    );
    const raw = data.jobs ?? [];
    totalOpenRoles = raw.length;
    normalized = raw.map((j) => {
      const loc = j.location?.name ?? "";
      const dept = j.departments?.map((d) => d.name).filter(Boolean).join(", ") ?? "";
      const snippet = stripHtmlToSnippet(j.content ?? dept, 320);
      const { isEuEligible, remoteScope } = classifyEuRemote(loc, dept, allRemoteHint && /remote/i.test(loc));
      const roleCategory = classifyRoleCategory(j.title, dept);
      const skills = extractSkills(`${j.title} ${dept} ${snippet}`);
      return {
        id: `greenhouse:${slug}:${j.id}`,
        title: j.title.trim(),
        company: companyName,
        source: "greenhouse",
        sourceBoard: slug,
        url: j.absolute_url,
        locationRaw: loc || "Not specified",
        remoteScope,
        isEuEligible,
        roleCategory,
        skills,
        salaryRaw: null,
        salaryCurrency: null,
        minSalaryEur: null,
        maxSalaryEur: null,
        visaSponsorship: detectVisaSponsorship(snippet),
        employmentType: null,
        postedAt: j.updated_at ? new Date(j.updated_at).toISOString() : null,
        snippet: snippet || (dept ? `Department: ${dept}` : ""),
      };
    });
  } else if (ats === "lever") {
    let raw: LeverPosting[] = [];
    try {
      raw = await fetchJson<LeverPosting[]>(
        `https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`,
        { timeoutMs: 8500 }
      );
    } catch {
      // Fallback to EU Lever API for EU-hosted Lever boards
      raw = await fetchJson<LeverPosting[]>(
        `https://api.eu.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`,
        { timeoutMs: 8500 }
      );
    }
    totalOpenRoles = raw.length;
    normalized = raw.map((j) => {
      const loc = j.categories?.location ?? "";
      const extra = `${j.categories?.department ?? ""} ${j.categories?.team ?? ""} ${j.workplaceType ?? ""}`;
      const desc = stripHtmlToSnippet(j.descriptionPlain ?? extra, 360);
      const isRemote = /remote/i.test(j.workplaceType ?? "") || /remote/i.test(loc);
      const { isEuEligible, remoteScope } = classifyEuRemote(loc, extra, isRemote);
      const roleCategory = classifyRoleCategory(j.text, extra);
      const skills = extractSkills(`${j.text} ${extra} ${desc}`);
      const salaryRawStr =
        j.salaryRange && (j.salaryRange.min || j.salaryRange.max)
          ? `${j.salaryRange.currency ?? "EUR"} ${j.salaryRange.min ?? ""} - ${j.salaryRange.max ?? ""}`
          : null;
      const salary = parseSalaryEur(salaryRawStr);
      return {
        id: `lever:${slug}:${j.id}`,
        title: j.text.trim(),
        company: companyName,
        source: "lever",
        sourceBoard: slug,
        url: j.hostedUrl,
        locationRaw: loc || "Not specified",
        remoteScope,
        isEuEligible,
        roleCategory,
        skills,
        ...salary,
        visaSponsorship: detectVisaSponsorship(desc),
        employmentType: j.categories?.commitment ?? null,
        postedAt: j.createdAt ? new Date(j.createdAt).toISOString() : null,
        snippet: desc.slice(0, 320),
      };
    });
  } else {
    // Ashby
    const data = await fetchJson<AshbyResponse>(
      `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}`,
      { timeoutMs: 8500 }
    );
    const raw = data.jobs ?? [];
    totalOpenRoles = raw.length;
    normalized = raw.map((j) => {
      const secLocs = (j.secondaryLocations ?? []).map((s) => s.location).filter(Boolean).join("; ");
      const loc = [j.location, secLocs].filter(Boolean).join(" | ");
      const dept = [j.department, j.team].filter(Boolean).join(" / ");
      const desc = stripHtmlToSnippet(j.descriptionPlain ?? j.descriptionHtml ?? dept, 420);
      const isRemote = j.isRemote === true || allRemoteHint || /remote/i.test(loc);
      const { isEuEligible, remoteScope } = classifyEuRemote(loc, dept, isRemote);
      const roleCategory = classifyRoleCategory(j.title, dept);
      const skills = extractSkills(`${j.title} ${dept} ${desc}`);
      const salary = parseSalaryEur(j.compensation?.compensationTierSummary ?? null);
      return {
        id: `ashby:${slug}:${j.id}`,
        title: j.title.trim(),
        company: companyName,
        source: "ashby",
        sourceBoard: slug,
        url: j.jobUrl ?? j.applyUrl ?? `https://jobs.ashbyhq.com/${slug}/${j.id}`,
        locationRaw: loc || (isRemote ? "Remote" : "Not specified"),
        remoteScope,
        isEuEligible,
        roleCategory,
        skills,
        ...salary,
        visaSponsorship: detectVisaSponsorship(desc),
        employmentType: j.employmentType ?? null,
        postedAt: j.publishedAt ? new Date(j.publishedAt).toISOString() : null,
        snippet: desc.slice(0, 320),
      };
    });
  }

  sharedCache.set(cacheKey, { jobs: normalized, totalOpenRoles });
  return {
    jobs: normalized,
    totalOpenRoles,
    cached: false,
    latencyMs: Math.round(performance.now() - started),
  };
}

export async function fetchCuratedAtsJobs(
  allowedProviders?: Set<AtsProvider>
): Promise<{ jobs: NormalizedJob[]; statuses: SourceFetchStatus[] }> {
  const boards = CURATED_EU_BOARDS.filter((b) => !allowedProviders || allowedProviders.has(b.ats));

  const results = await Promise.all(
    boards.map(async (b) => {
      const started = performance.now();
      try {
        const res = await fetchAtsBoard(b.ats, b.slug, b.companyName, Boolean(b.allRemoteHint));
        const euTech = res.jobs.filter(
          (j) => j.isEuEligible && isTechRole(j.title, j.roleCategory, j.skills)
        );
        return {
          jobs: euTech,
          status: {
            source: `${b.ats}:${b.slug}`,
            ok: true,
            fetchedCount: res.totalOpenRoles,
            euRemoteCount: euTech.length,
            cached: res.cached,
            latencyMs: res.latencyMs,
          } satisfies SourceFetchStatus,
        };
      } catch (err) {
        return {
          jobs: [] as NormalizedJob[],
          status: {
            source: `${b.ats}:${b.slug}`,
            ok: false,
            fetchedCount: 0,
            euRemoteCount: 0,
            cached: false,
            latencyMs: Math.round(performance.now() - started),
            error: err instanceof Error ? err.message : String(err),
          } satisfies SourceFetchStatus,
        };
      }
    })
  );

  return {
    jobs: results.flatMap((r) => r.jobs),
    statuses: results.map((r) => r.status),
  };
}
