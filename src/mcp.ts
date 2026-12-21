import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { safeCharge } from "./billing.js";
import {
  getCompanyOpenRoles,
  searchEuRemoteJobs,
  summarizeEuRemoteMarket,
} from "./sources/index.js";

const ROLE_CATEGORIES = [
  "all",
  "backend",
  "frontend",
  "fullstack",
  "devops-infra",
  "data-ai",
  "mobile",
  "security",
  "product-design",
  "qa-testing",
  "engineering-management",
  "other",
] as const;

const SOURCE_IDS = ["remotive", "arbeitnow", "greenhouse", "lever", "ashby"] as const;

export function createMcpServer(): McpServer {
  const server = new McpServer({
    name: "eu-remote-tech-jobs-mcp",
    version: "1.0.0",
  });

  server.tool(
    "search_eu_remote_jobs",
    "Search live EU-eligible remote tech jobs across Remotive, Arbeitnow, and curated EU-hiring Greenhouse/Ashby boards. Deduplicates roles, normalizes salaries to EUR, extracts skills, and preserves Remotive attribution linkbacks.",
    {
      query: z
        .string()
        .optional()
        .describe("Free-text search query (e.g. 'senior typescript', 'kubernetes', 'ai engineer')."),
      skills: z
        .array(z.string())
        .optional()
        .describe("Required skills/stack tags (e.g. ['TypeScript', 'PostgreSQL'])."),
      role_category: z
        .enum(ROLE_CATEGORIES)
        .optional()
        .default("all")
        .describe("Filter by normalized engineering/tech role category."),
      min_salary_eur: z
        .number()
        .min(0)
        .optional()
        .describe("Minimum annual salary in EUR (normalized from EUR/USD/GBP/CHF when salary is listed)."),
      visa_sponsorship: z
        .boolean()
        .optional()
        .describe("If true, only return roles explicitly mentioning visa sponsorship."),
      sources: z
        .array(z.enum(SOURCE_IDS))
        .optional()
        .describe("Limit search to specific sources: remotive, arbeitnow, greenhouse, ashby, lever."),
      limit: z
        .number()
        .int()
        .min(1)
        .max(100)
        .optional()
        .default(25)
        .describe("Maximum number of jobs to return (1-100, default 25)."),
    },
    async (args) => {
      await safeCharge("job-search-query", 1);

      const result = await searchEuRemoteJobs({
        query: args.query,
        skills: args.skills,
        roleCategory: args.role_category,
        minSalaryEur: args.min_salary_eur,
        visaSponsorship: args.visa_sponsorship,
        sources: args.sources,
        limit: args.limit,
      });

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(result, null, 2),
          },
        ],
      };
    }
  );

  server.tool(
    "get_company_open_roles",
    "Fetch live open roles directly from any company's public Greenhouse, Lever (US or EU), or Ashby job board slug. Zero proxies, normalized skills/locations/EUR salaries.",
    {
      ats: z
        .enum(["greenhouse", "lever", "ashby"])
        .describe("ATS provider hosting the company's public job board."),
      board_slug: z
        .string()
        .min(1)
        .describe("Company board slug (e.g. 'gitlab', 'grafanalabs', 'linear', 'posthog', 'supabase', 'n8n', 'stripe')."),
      query: z
        .string()
        .optional()
        .describe("Optional keyword filter across job title, location, skills, and snippet."),
      eu_remote_only: z
        .boolean()
        .optional()
        .default(false)
        .describe("If true, only return roles classified as EU/EMEA/Worldwide remote-eligible."),
      limit: z
        .number()
        .int()
        .min(1)
        .max(100)
        .optional()
        .default(30)
        .describe("Maximum number of open roles to return (1-100, default 30)."),
    },
    async (args) => {
      await safeCharge("company-roles-lookup", 1);

      const result = await getCompanyOpenRoles({
        ats: args.ats,
        boardSlug: args.board_slug,
        query: args.query,
        euRemoteOnly: args.eu_remote_only,
        limit: args.limit,
      });

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(result, null, 2),
          },
        ],
      };
    }
  );

  server.tool(
    "summarize_eu_remote_market",
    "Compute live EU remote tech hiring market statistics: top in-demand skills, EUR salary distribution (min/median/p75/max), role category breakdown, top hiring companies, and newest roles posted in the last N days.",
    {
      role_category: z
        .enum(ROLE_CATEGORIES)
        .optional()
        .default("all")
        .describe("Optional role category to scope market analytics."),
      sources: z
        .array(z.enum(SOURCE_IDS))
        .optional()
        .describe("Optional subset of sources to include."),
      days_window: z
        .number()
        .int()
        .min(1)
        .max(90)
        .optional()
        .default(7)
        .describe("Recency window in days for counting newly posted roles (default 7)."),
    },
    async (args) => {
      await safeCharge("market-summary", 1);

      const result = await summarizeEuRemoteMarket({
        roleCategory: args.role_category,
        sources: args.sources,
        daysWindow: args.days_window,
      });

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(result, null, 2),
          },
        ],
      };
    }
  );

  return server;
}
