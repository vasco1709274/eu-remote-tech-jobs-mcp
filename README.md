# EU Remote Tech Jobs MCP Server

<!-- Glama badge (replace URL slug once listed on glama.ai for awesome-mcp-servers PR eligibility) -->
[![Glama MCP Server](https://glama.ai/mcp/servers/eu-remote-tech-jobs-mcp/badge)](https://glama.ai/mcp/servers)

[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-vasco1709274-eu-remote-tech-jobs-mcp-78388acd/badge.svg)](https://www.tensorblock.co/mcp/servers/github-vasco1709274-eu-remote-tech-jobs-mcp-78388acd)

**Zero-proxy, sub-second EU Remote Tech Jobs MCP Server & Apify Actor** built for AI agents (Claude, Cursor, Windsurf, OpenAI, n8n, LangGraph) and automated recruiting/job-search workflows.

Queries live public JSON APIs across **Remotive**, **Arbeitnow**, and curated EU-hiring **Greenhouse**, **Lever**, and **Ashby** company job boards — with automatic deduplication, **EUR salary normalization**, EU/EMEA remote eligibility filtering, skill extraction, and a 10-minute in-memory TTL cache that stays comfortably under **256 MB RAM**.

---

## Why Use This MCP Server?

- **Zero proxies & zero browser bloat** — Pure HTTP JSON APIs; runs in a 256 MB Standby container with low latency.
- **EU-focused remote filtering** — Separates true EU / EMEA / Worldwide remote roles from US-only postings.
- **Normalized EUR compensation** — Converts disclosed EUR, USD, GBP, and CHF salary ranges into comparable annual EUR figures.
- **Direct company ATS access** — Query any company's live public **Greenhouse**, **Lever** (US & EU), or **Ashby** board by slug.
- **Dual-mode** — Connect via **Streamable HTTP MCP** (`/mcp`) in Apify Standby mode OR run as a **standard Apify Actor** writing structured rows to an Apify Dataset.

---

## MCP Tools

### 1. `search_eu_remote_jobs`
Search and deduplicate live EU-eligible remote tech jobs across Remotive, Arbeitnow, and curated EU-remote Greenhouse/Ashby boards (GitLab, Grafana Labs, Linear, PostHog, Supabase, n8n).

| Parameter | Type | Description |
| --- | --- | --- |
| `query` | `string` | Free-text search (e.g. `"senior typescript"`, `"kubernetes"`, `"ai engineer"`) |
| `skills` | `string[]` | Required stack tags (e.g. `["TypeScript", "PostgreSQL"]`) |
| `role_category` | `string` | `all`, `backend`, `frontend`, `fullstack`, `devops-infra`, `data-ai`, `mobile`, `security`, `product-design`, `qa-testing`, `engineering-management` |
| `min_salary_eur` | `number` | Minimum annual salary in EUR (matches roles with disclosed salary) |
| `visa_sponsorship` | `boolean` | Only return roles explicitly mentioning visa sponsorship |
| `sources` | `string[]` | Subset of `remotive`, `arbeitnow`, `greenhouse`, `ashby`, `lever` |
| `limit` | `number` | Max jobs returned (1–100, default 25) |

### 2. `get_company_open_roles`
Fetch live open positions directly from any company's public Greenhouse, Lever (US or EU), or Ashby board.

| Parameter | Type | Description |
| --- | --- | --- |
| `ats` | `"greenhouse" \| "lever" \| "ashby"` | Public ATS provider |
| `board_slug` | `string` | Company board slug (e.g. `"gitlab"`, `"grafanalabs"`, `"linear"`, `"posthog"`, `"supabase"`, `"n8n"`, `"stripe"`) |
| `query` | `string` | Optional keyword filter |
| `eu_remote_only` | `boolean` | Filter to EU/EMEA/Worldwide remote-eligible roles |
| `limit` | `number` | Max roles returned (1–100, default 30) |

### 3. `summarize_eu_remote_market`
Compute live EU remote tech hiring statistics from the aggregated feed:
- Total active EU remote tech roles & newly posted roles in the last `days_window` days (default 7)
- Annual EUR salary distribution (`min`, `median`, `p75`, `max`)
- Top 15 in-demand skills with market share %
- Breakdown by role category, source, and top hiring companies
- 10 newest EU remote roles

---

## Connect from Any MCP Client

Once deployed on Apify Standby, connect using Streamable HTTP:

```json
{
  "mcpServers": {
    "eu-remote-tech-jobs": {
      "url": "https://<YOUR_APIFY_USERNAME>--eu-remote-tech-jobs-mcp.apify.actor/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_APIFY_API_TOKEN>"
      }
    }
  }
}
```

---

## Pay-Per-Event Pricing (Apify Store)

| Event | Description |
| --- | --- |
| `job-search-query` *(Primary)* | Multi-source EU remote job search with deduplication & EUR normalization |
| `company-roles-lookup` | Direct live company Greenhouse / Lever / Ashby board lookup |
| `market-summary` | Live EU remote tech hiring market analytics |

---

## Attribution & Data Sources

- **Remotive** ([https://remotive.com](https://remotive.com)) — All Remotive jobs preserve their clickable Remotive job URL and source attribution per Remotive's public API terms.
- **Arbeitnow** ([https://www.arbeitnow.com](https://www.arbeitnow.com)) — Public EU/remote job board JSON API.
- **Public ATS APIs** — Greenhouse, Lever, and Ashby public job board JSON endpoints.
