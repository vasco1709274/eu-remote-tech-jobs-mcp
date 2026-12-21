import http from "node:http";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createMcpServer } from "./mcp.js";

export interface StandbyServerHandle {
  server: http.Server;
  port: number;
  close: () => Promise<void>;
}

async function readJsonBody(req: http.IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let total = 0;
  const MAX_BYTES = 1024 * 1024; // 1 MB safety limit

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_BYTES) {
      throw new Error("Request body exceeds 1 MB limit");
    }
    chunks.push(buf);
  }

  if (chunks.length === 0) return undefined;
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return undefined;
  return JSON.parse(raw);
}

export async function startStandbyServer(port: number): Promise<StandbyServerHandle> {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);

    // 1. Apify Standby readiness probe — must return 200 quickly
    if (req.headers["x-apify-container-server-readiness-probe"]) {
      res.writeHead(200, { "Content-Type": "text/plain" });
      res.end("ok");
      return;
    }

    // 2. CORS headers for browser/inspector MCP clients
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept, Mcp-Session-Id, Authorization");

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    // 3. Health & info endpoints
    if ((url.pathname === "/" || url.pathname === "/health") && req.method === "GET") {
      const mem = process.memoryUsage();
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          name: "eu-remote-tech-jobs-mcp",
          version: "1.0.0",
          status: "ok",
          mcpEndpoint: "/mcp",
          transport: "streamable-http",
          tools: [
            "search_eu_remote_jobs",
            "get_company_open_roles",
            "summarize_eu_remote_market",
          ],
          memoryMb: {
            rss: Math.round((mem.rss / 1024 / 1024) * 10) / 10,
            heapUsed: Math.round((mem.heapUsed / 1024 / 1024) * 10) / 10,
          },
        })
      );
      return;
    }

    // 4. MCP Streamable HTTP endpoint (stateless per-request transport for horizontal scaling)
    if (url.pathname === "/mcp") {
      if (req.method === "POST") {
        const mcpServer = createMcpServer();
        const transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: undefined,
        });

        res.on("close", () => {
          void transport.close();
          void mcpServer.close();
        });

        try {
          const parsedBody = await readJsonBody(req);
          await mcpServer.connect(transport);
          await transport.handleRequest(req, res, parsedBody);
        } catch (err) {
          if (!res.headersSent) {
            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(
              JSON.stringify({
                jsonrpc: "2.0",
                error: {
                  code: -32603,
                  message: err instanceof Error ? err.message : "Internal MCP server error",
                },
                id: null,
              })
            );
          }
        }
        return;
      }

      if (req.method === "GET" || req.method === "DELETE") {
        // Stateless mode does not maintain persistent SSE streams or sessions
        res.writeHead(405, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            jsonrpc: "2.0",
            error: {
              code: -32000,
              message: "Method not allowed in stateless Streamable HTTP mode. Use POST /mcp.",
            },
            id: null,
          })
        );
        return;
      }
    }

    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Not found", mcpEndpoint: "/mcp", healthEndpoint: "/health" }));
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "0.0.0.0", () => {
      server.off("error", reject);
      resolve();
    });
  });

  const address = server.address();
  const actualPort = typeof address === "object" && address ? address.port : port;

  return {
    server,
    port: actualPort,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}
