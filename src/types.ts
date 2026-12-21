export type SourceId = "remotive" | "arbeitnow" | "greenhouse" | "lever" | "ashby";

export type AtsProvider = "greenhouse" | "lever" | "ashby";

export type RoleCategory =
  | "backend"
  | "frontend"
  | "fullstack"
  | "devops-infra"
  | "data-ai"
  | "mobile"
  | "security"
  | "product-design"
  | "qa-testing"
  | "engineering-management"
  | "other";

export type RemoteScope = "eu" | "emea" | "worldwide" | "country_eu" | "other";

export interface NormalizedJob {
  id: string;
  title: string;
  company: string;
  source: SourceId;
  sourceBoard?: string;
  url: string;
  attribution?: string;
  locationRaw: string;
  remoteScope: RemoteScope;
  isEuEligible: boolean;
  roleCategory: RoleCategory;
  skills: string[];
  salaryRaw: string | null;
  salaryCurrency: string | null;
  minSalaryEur: number | null;
  maxSalaryEur: number | null;
  visaSponsorship: "yes" | "no" | "unknown";
  employmentType: string | null;
  postedAt: string | null;
  snippet: string;
}

export interface SourceFetchStatus {
  source: string;
  ok: boolean;
  fetchedCount: number;
  euRemoteCount: number;
  cached: boolean;
  latencyMs: number;
  error?: string;
}

export interface SearchJobsParams {
  query?: string;
  skills?: string[];
  roleCategory?: RoleCategory | "all";
  minSalaryEur?: number;
  visaSponsorship?: boolean;
  sources?: SourceId[];
  limit?: number;
}

export interface SearchJobsResult {
  totalMatched: number;
  returnedCount: number;
  jobs: NormalizedJob[];
  sources: SourceFetchStatus[];
  attributionNotice: string;
  generatedAt: string;
}

export interface CompanyRolesParams {
  ats: AtsProvider;
  boardSlug: string;
  query?: string;
  euRemoteOnly?: boolean;
  limit?: number;
}

export interface CompanyRolesResult {
  ats: AtsProvider;
  boardSlug: string;
  totalOpenRoles: number;
  matchedCount: number;
  returnedCount: number;
  jobs: NormalizedJob[];
  cached: boolean;
  latencyMs: number;
  generatedAt: string;
}

export interface MarketSummaryParams {
  roleCategory?: RoleCategory | "all";
  sources?: SourceId[];
  daysWindow?: number;
}

export interface MarketSummaryResult {
  totalEuRemoteJobs: number;
  newInWindowCount: number;
  daysWindow: number;
  jobsWithSalaryCount: number;
  salaryEurStats: {
    min: number | null;
    median: number | null;
    p75: number | null;
    max: number | null;
  };
  topSkills: { skill: string; count: number; sharePct: number }[];
  byRoleCategory: { category: RoleCategory; count: number }[];
  bySource: { source: SourceId; count: number }[];
  topHiringCompanies: { company: string; count: number }[];
  newestRoles: Pick<NormalizedJob, "title" | "company" | "source" | "roleCategory" | "minSalaryEur" | "maxSalaryEur" | "postedAt" | "url">[];
  sources: SourceFetchStatus[];
  attributionNotice: string;
  generatedAt: string;
}
