import type { IncomingMessage, ServerResponse } from "node:http";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { executeFlowsyncTool } from "../src/lib/mcp/tools";
import { createFlowsyncMcpServer } from "./server";
import type { NodeFlowsyncStore } from "./store";

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, Mcp-Session-Id");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
  res.end(JSON.stringify(body));
}

async function readJsonBody(req: IncomingMessage): Promise<any> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

function extractToken(req: IncomingMessage, url: URL): string {
  const auth = req.headers.authorization || "";
  if (auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  return (url.searchParams.get("token") || "").trim();
}

export async function handleFlowsyncHttpRequest(
  req: IncomingMessage,
  res: ServerResponse,
  store: NodeFlowsyncStore,
): Promise<boolean> {
  const rawUrl = req.url || "/";
  const url = new URL(rawUrl, "http://localhost");
  const pathname = url.pathname;

  if (!pathname.startsWith("/__mcp_bridge") && pathname !== "/mcp") {
    return false;
  }

  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, Mcp-Session-Id");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    res.end();
    return true;
  }

  // ── SSE live stream to browser UI & Settings ──────────────────────────────
  if (pathname === "/__mcp_bridge/events" && req.method === "GET") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "Access-Control-Allow-Origin": "*",
    });
    res.write(`data: ${JSON.stringify({ type: "connected", timestamp: new Date().toISOString() })}\n\n`);

    const unsubChanges = store.subscribeChanges(({ tables, events }) => {
      res.write(`data: ${JSON.stringify({ type: "db_sync", tables, events })}\n\n`);
    });
    const unsubConfig = store.subscribeConfig((config) => {
      res.write(`data: ${JSON.stringify({ type: "config_updated", config })}\n\n`);
    });
    const unsubAudit = store.subscribeAudit((entry) => {
      res.write(`data: ${JSON.stringify({ type: "audit", entry })}\n\n`);
    });

    const keepAlive = setInterval(() => {
      res.write(": ping\n\n");
    }, 20000);

    req.on("close", () => {
      clearInterval(keepAlive);
      unsubChanges();
      unsubConfig();
      unsubAudit();
    });
    return true;
  }

  // ── State snapshot & browser write sync ───────────────────────────────────
  if (pathname === "/__mcp_bridge/state" && req.method === "GET") {
    const hasPersisted = store.hasPersistedDb();
    sendJson(res, 200, {
      hasPersisted,
      tables: store.readTables(),
      config: store.getConfig(),
      logs: store.getLogs(),
    });
    return true;
  }

  if (pathname === "/__mcp_bridge/sync" && req.method === "POST") {
    try {
      const body = await readJsonBody(req);
      if (body?.tables && typeof body.tables === "object") {
        const events = Array.isArray(body.events) ? body.events : [];
        store.replaceTablesFromClient(body.tables, events);
      }
      if (body?.audit && typeof body.audit === "object") {
        store.appendLog(body.audit);
      }
      sendJson(res, 200, { ok: true });
    } catch (err: any) {
      sendJson(res, 400, { ok: false, error: err?.message || "Invalid sync payload" });
    }
    return true;
  }

  // ── MCP config & audit logs ───────────────────────────────────────────────
  if (pathname === "/__mcp_bridge/config" && req.method === "GET") {
    sendJson(res, 200, store.getConfig());
    return true;
  }

  if (pathname === "/__mcp_bridge/config" && req.method === "POST") {
    try {
      const patch = await readJsonBody(req);
      const next = store.updateConfig(patch || {});
      sendJson(res, 200, next);
    } catch (err: any) {
      sendJson(res, 400, { error: err?.message || "Invalid config payload" });
    }
    return true;
  }

  if (pathname === "/__mcp_bridge/logs" && req.method === "GET") {
    sendJson(res, 200, store.getLogs());
    return true;
  }

  if (pathname === "/__mcp_bridge/logs" && req.method === "DELETE") {
    store.clearLogs();
    sendJson(res, 200, { ok: true });
    return true;
  }

  // ── Direct tool invocation (Settings Playground & stdio live bridge) ──────
  if (pathname === "/__mcp_bridge/invoke" && req.method === "POST") {
    try {
      const body = await readJsonBody(req);
      const config = store.getConfig();
      // If a bearer token is supplied (e.g. from external script), validate it.
      const suppliedToken = extractToken(req, url);
      if (suppliedToken && config.token && suppliedToken !== config.token) {
        sendJson(res, 401, { ok: false, error: "Invalid MCP Bearer token" });
        return true;
      }

      const result = await executeFlowsyncTool(String(body.tool || ""), body.args || {}, {
        client: store,
        config,
        workspaceId: body.workspaceId,
        onAudit: (entry) => store.appendLog(entry),
      });
      sendJson(res, result.ok ? 200 : 400, result);
    } catch (err: any) {
      sendJson(res, 400, { ok: false, error: err?.message || "Failed to execute tool" });
    }
    return true;
  }

  // ── Standard Streamable HTTP MCP endpoint (/mcp) ──────────────────────────
  if (pathname === "/mcp") {
    const config = store.getConfig();
    if (!config.enabled) {
      sendJson(res, 503, { error: "Flow-sync MCP Server is currently disabled in Settings." });
      return true;
    }

    const token = extractToken(req, url);
    if (config.token && token !== config.token) {
      sendJson(res, 401, { error: "Unauthorized: pass Authorization: Bearer <FLOWSYNC_MCP_TOKEN>" });
      return true;
    }

    try {
      const parsedBody = req.method === "POST" ? await readJsonBody(req) : undefined;
      const server = createFlowsyncMcpServer({
        client: store,
        getConfig: () => store.getConfig(),
        onAudit: (entry) => store.appendLog(entry),
      });
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
      });
      res.on("close", () => {
        transport.close().catch(() => undefined);
        server.close().catch(() => undefined);
      });
      await server.connect(transport);
      await transport.handleRequest(req, res, parsedBody);
    } catch (err: any) {
      if (!res.headersSent) {
        sendJson(res, 500, { error: err?.message || "MCP HTTP transport error" });
      }
    }
    return true;
  }

  return false;
}
