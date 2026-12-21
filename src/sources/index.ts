import { deduplicateJobs } from "../normalize.js";
import type {
  AtsProvider,
  CompanyRolesParams,
  CompanyRolesResult,
  MarketSummaryParams,
  MarketSummaryResult,
  NormalizedJob,
  RoleCategory,
  SearchJobsParams,
  SearchJobsResult,
  SourceFetchStatus,
  SourceId,
} from "../types.js";
import { fetchArbeitnowJobs } from "./arbeitnow.js";
import { fetchAtsBoard, fetchCuratedAtsJobs } from "./ats.js";
import { fetchRemotiveJobs, REMOTIVE_ATTRIBUTION } from "./remotive.js";

const ALL_SOURCES: SourceId[] = ["remotive", "arbeitnow", "greenhouse", "ashby", "lever"];

async function gatherEuRemoteFeed(
  requestedSources?: SourceId[]
): Promise<{ jobs: NormalizedJob[]; statuses: SourceFetchStatus[] }> {
  const sourceSet = new Set<SourceId>(
    requestedSources && requestedSources.length > 0 ? requestedSources : ALL_SOURCES
  );

  const tasks: Promise<{ jobs: NormalizedJob[]; statuses: SourceFetchStatus[] }>[] = [];

  if (sourceSet.has("remotive")) {
    tasks.push(
      fetchRemotiveJobs().then((r) => ({ jobs: r.jobs, statuses: [r.status] }))
    );
  }
  if (sourceSet.has("arbeitnow")) {
    tasks.push(
      fetchArbeitnowJobs().then((r) => ({ jobs: r.jobs, statuses: [r.status] }))
    );
  }

  const atsProviders = new Set<AtsProvider>();
  if (sourceSet.has("greenhouse")) atsProviders.add("greenhouse");
  if (sourceSet.has("ashby")) atsProviders.add("ashby");
  if (sourceSet.has("lever")) atsProviders.add("lever");

  if (atsProviders.size > 0) {
    tasks.push(fetchCuratedAtsJobs(atsProviders));
  }

  const settled = await Promise.all(tasks);
  const allJobs = settled.flatMap((s) => s.jobs);
  const statuses = settled.flatMap((s) => s.statuses);
  const deduped = deduplicateJobs(allJobs);

  // Sort newest first, with salary-bearing roles prioritized on tie
  deduped.sort((a, b) => {
    const ta = a.postedAt ? Date.parse(a.postedAt) : 0;
    const tb = b.postedAt ? Date.parse(b.postedAt) : 0;
    if (tb !== ta) return tb - ta;
    return (b.minSalaryEur ?? 0) - (a.minSalaryEur ?? 0);
  });

  return { jobs: deduped, statuses };
}

export async function searchEuRemoteJobs(params: SearchJobsParams = {}): Promise<SearchJobsResult> {
  const { jobs: feed, statuses } = await gatherEuRemoteFeed(params.sources);

  const queryTerms = (params.query ?? "")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  const requiredSkills = (params.skills ?? []).map((s) => s.trim().toLowerCase()).filter(Boolean);
  const limit = Math.min(Math.max(params.limit ?? 25, 1), 100);

  const matched = feed.filter((job) => {
    if (params.roleCategory && params.roleCategory !== "all" && job.roleCategory !== params.roleCategory) {
      return false;
    }

    if (typeof params.minSalaryEur === "number" && params.minSalaryEur > 0) {
      const effectiveSalary = job.maxSalaryEur ?? job.minSalaryEur;
      if (effectiveSalary === null || effectiveSalary < params.minSalaryEur) {
        return false;
      }
    }

    if (params.visaSponsorship === true && job.visaSponsorship !== "yes") {
      return false;
    }

    if (requiredSkills.length > 0) {
      const jobSkillsLower = job.skills.map((s) => s.toLowerCase());
      const haystack = `${job.title} ${job.snippet} ${jobSkillsLower.join(" ")}`.toLowerCase();
      const hasAll = requiredSkills.every(
        (sk) => jobSkillsLower.some((js) => js.includes(sk)) || haystack.includes(sk)
      );
      if (!hasAll) return false;
    }

    if (queryTerms.length > 0) {
      const haystack = `${job.title} ${job.company} ${job.locationRaw} ${job.skills.join(" ")} ${job.snippet}`.toLowerCase();
      if (!queryTerms.every((term) => haystack.includes(term))) {
        return false;
      }
    }

    return true;
  });

  const returned = matched.slice(0, limit);
  const hasRemotive = returned.some((j) => j.source === "remotive");

  return {
    totalMatched: matched.length,
    returnedCount: returned.length,
    jobs: returned,
    sources: statuses,
    attributionNotice: hasRemotive
      ? REMOTIVE_ATTRIBUTION
      : "Aggregated from public EU remote job boards and company ATS JSON APIs.",
    generatedAt: new Date().toISOString(),
  };
}

export async function getCompanyOpenRoles(params: CompanyRolesParams): Promise<CompanyRolesResult> {
  const res = await fetchAtsBoard(params.ats, params.boardSlug);
  const queryTerms = (params.query ?? "")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  const limit = Math.min(Math.max(params.limit ?? 30, 1), 100);

  const matched = res.jobs.filter((job) => {
    if (params.euRemoteOnly && !job.isEuEligible) return false;
    if (queryTerms.length > 0) {
      const haystack = `${job.title} ${job.locationRaw} ${job.skills.join(" ")} ${job.snippet}`.toLowerCase();
      if (!queryTerms.every((t) => haystack.includes(t))) return false;
    }
    return true;
  });

  const returned = matched.slice(0, limit);
  return {
    ats: params.ats,
    boardSlug: params.boardSlug.trim().toLowerCase(),
    totalOpenRoles: res.totalOpenRoles,
    matchedCount: matched.length,
    returnedCount: returned.length,
    jobs: returned,
    cached: res.cached,
    latencyMs: res.latencyMs,
    generatedAt: new Date().toISOString(),
  };
}

function percentile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)));
  return sorted[idx];
}

export async function summarizeEuRemoteMarket(
  params: MarketSummaryParams = {}
): Promise<MarketSummaryResult> {
  const { jobs: feed, statuses } = await gatherEuRemoteFeed(params.sources);
  const daysWindow = Math.min(Math.max(params.daysWindow ?? 7, 1), 90);
  const cutoffMs = Date.now() - daysWindow * 24 * 60 * 60 * 1000;

  const filtered =
    params.roleCategory && params.roleCategory !== "all"
      ? feed.filter((j) => j.roleCategory === params.roleCategory)
      : feed;

  const newInWindow = filtered.filter((j) => j.postedAt && Date.parse(j.postedAt) >= cutoffMs);

  // Salary stats (using midpoint when both min & max exist)
  const salaryMidpoints: number[] = [];
  for (const j of filtered) {
    if (j.minSalaryEur !== null && j.maxSalaryEur !== null) {
      salaryMidpoints.push(Math.round((j.minSalaryEur + j.maxSalaryEur) / 2));
    } else if (j.minSalaryEur !== null) {
      salaryMidpoints.push(j.minSalaryEur);
    }
  }
  salaryMidpoints.sort((a, b) => a - b);

  // Counts
  const skillCounts = new Map<string, number>();
  const categoryCounts = new Map<RoleCategory, number>();
  const sourceCounts = new Map<SourceId, number>();
  const companyCounts = new Map<string, number>();

  for (const j of filtered) {
    for (const sk of j.skills) {
      skillCounts.set(sk, (skillCounts.get(sk) ?? 0) + 1);
    }
    categoryCounts.set(j.roleCategory, (categoryCounts.get(j.roleCategory) ?? 0) + 1);
    sourceCounts.set(j.source, (sourceCounts.get(j.source) ?? 0) + 1);
    companyCounts.set(j.company, (companyCounts.get(j.company) ?? 0) + 1);
  }

  const total = filtered.length || 1;
  const topSkills = [...skillCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .map(([skill, count]) => ({
      skill,
      count,
      sharePct: Math.round((count / total) * 1000) / 10,
    }));

  const byRoleCategory = [...categoryCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([category, count]) => ({ category, count }));

  const bySource = [...sourceCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([source, count]) => ({ source, count }));

  const topHiringCompanies = [...companyCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([company, count]) => ({ company, count }));

  const newestRoles = filtered.slice(0, 10).map((j) => ({
    title: j.title,
    company: j.company,
    source: j.source,
    roleCategory: j.roleCategory,
    minSalaryEur: j.minSalaryEur,
    maxSalaryEur: j.maxSalaryEur,
    postedAt: j.postedAt,
    url: j.url,
  }));

  return {
    totalEuRemoteJobs: filtered.length,
    newInWindowCount: newInWindow.length,
    daysWindow,
    jobsWithSalaryCount: salaryMidpoints.length,
    salaryEurStats: {
      min: salaryMidpoints[0] ?? null,
      median: percentile(salaryMidpoints, 0.5),
      p75: percentile(salaryMidpoints, 0.75),
      max: salaryMidpoints[salaryMidpoints.length - 1] ?? null,
    },
    topSkills,
    byRoleCategory,
    bySource,
    topHiringCompanies,
    newestRoles,
    sources: statuses,
    attributionNotice: REMOTIVE_ATTRIBUTION,
    generatedAt: new Date().toISOString(),
  };
}
