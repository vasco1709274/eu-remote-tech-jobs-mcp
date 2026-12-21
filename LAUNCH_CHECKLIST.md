# 2-Minute Deploy & Free MCP Directory Launch Checklist

## Step 1: Deploy to Apify Store (2 minutes)

1. Create a free Apify account at https://console.apify.com (Creator accounts keep 80% of Pay-Per-Event revenue; EU B2B payouts in EUR).
2. Install the Apify CLI and log in:
   ```bash
   npm install -g apify-cli
   apify login
   ```
3. Push & build the Actor from this directory:
   ```bash
   cd /workspace/projects/eu-remote-tech-jobs-mcp
   apify push
   ```
4. In **Apify Console → Actor → Settings**:
   - **Permissions**: Enable **Limited permissions** (required for top Actor Quality Score).
   - **Server (Standby)**: Confirm **Server interface (Standby)** is ON, **Memory = 256 MB**, **MCP Path = `/mcp`**, and switch **Server tenancy** to **Multi-tenant** (once Pay-Per-Event is enabled).
5. In **Apify Console → Actor → Publication → Monetization**:
   - Select **Pay per event (PPE)**.
   - Add the events from `.actor/pay_per_event.json`:
     - `job-search-query` (**Primary Event**, recommended `$0.01`)
     - `company-roles-lookup` (recommended `$0.005`)
     - `market-summary` (recommended `$0.015`)
     - Keep `apify-actor-start` (recommended `$0.005`) for cold starts.
   - Set **Categories**: `AI`, `Jobs`, `Developer tools`, `MCP servers`.
   - Click **Publish to Apify Store**.

---

## Step 2: Free MCP Directory Syndication (Zero Budget)

Once your Apify Standby URL is live (`https://<YOUR_APIFY_USERNAME>--eu-remote-tech-jobs-mcp.apify.actor/mcp`):

1. **GitHub Public Repo**:
   - Push this folder to `https://github.com/vasco1709274/eu-remote-tech-jobs-mcp`.
   - Replace `<YOUR_APIFY_USERNAME>` in `server.json` and `README.md`.
2. **Official MCP Registry (`registry.modelcontextprotocol.io`)**:
   ```bash
   # Install mcp-publisher CLI (see https://modelcontextprotocol.io/registry/quickstart)
   mcp-publisher login github
   mcp-publisher publish
   ```
   (Uses the included `server.json` with schema `2025-12-11`.)
3. **Glama.ai**:
   - Submit `https://github.com/vasco1709274/eu-remote-tech-jobs-mcp` at https://glama.ai/mcp/servers.
   - Copy your live Glama badge URL into `README.md`.
4. **`punkpeye/awesome-mcp-servers`**:
   - Open a PR adding `eu-remote-tech-jobs-mcp` under **Job Boards / Search** (requires the live Glama badge in `README.md`).
5. **`mcp.so`**:
   - Submit the GitHub repo + live Apify Standby `/mcp` endpoint at https://mcp.so.
