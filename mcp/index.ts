import http from "node:http";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { McpAuditEntry, McpBackendClient, McpConfig, QueryBuilderSurface } from "../src/lib/mcp/types";
import { handleFlowsyncHttpRequest } from "./httpHandler";
import { createFlowsyncMcpServer } from "./server";
import { NodeFlowsyncStore, type StoreChangeEvent } from "./store";

function parseArgs(argv: string[]) {
  const args = new Set(argv);
  const portIdx = argv.indexOf("--port");
  const port = portIdx >= 0 && argv[portIdx + 1] ? Number(argv[portIdx + 1]) : 3100;
  return {
    httpMode: args.has("--http"),
    port: Number.isFinite(port) && port > 0 ? port : 3100,
  };
}

/**
 * Wraps NodeFlowsyncStore so that when a live Flow-sync dev server is running
 * (FLOWSYNC_BRIDGE_URL, default http://localhost:8080), stdio MCP tool calls
 * sync bidirectionally with the live bridge and push real-time SSE updates to
 * the browser. If the dev server is offline, it uses the local JSON file store.
 */
function createBridgeAwareStore(rootDir: string, bridgeUrl: string): McpBackendClient & {
  getConfig: () => McpConfig;
  appendLog: (entry: McpAuditEntry) => void;
} {
  const localStore = new NodeFlowsyncStore(rootDir);
  const base = bridgeUrl.replace(/\/$/, "");
  let pendingEvents: StoreChangeEvent[] = [];

  localStore.subscribeChanges(({ events }) => {
    pendingEvents.push(...events);
  });

  const fetchWithTimeout = async (url: string, init?: RequestInit) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 600);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  };

  const pullFromBridge = async () => {
    try {
      const res = await fetchWithTimeout(`${base}/__mcp_bridge/state`);
      if (!res.ok) return;
      const body: any = await res.json();
      if (body?.tables && typeof body.tables === "object") {
        localStore.replaceTablesFromClient(body.tables);
      }
      if (body?.config && typeof body.config === "object") {
        localStore.updateConfig(body.config);
      }
    } catch {
      // Bridge offline — use local JSON store directly
    }
  };

  const pushToBridge = async (audit?: McpAuditEntry) => {
    const events = pendingEvents;
    pendingEvents = [];
    try {
      await fetchWithTimeout(`${base}/__mcp_bridge/sync`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tables: localStore.readTables(),
          events,
          ...(audit ? { audit } : {}),
        }),
      });
    } catch {
      // Bridge offline
    }
  };

  return {
    auth: localStore.auth,
    getConfig: () => {
      const cfg = localStore.getConfig();
      if (process.env.FLOWSYNC_MCP_TOKEN) {
        return { ...cfg, token: process.env.FLOWSYNC_MCP_TOKEN };
      }
      return cfg;
    },
    appendLog: (entry) => {
      localStore.appendLog(entry);
      void pushToBridge(entry);
    },
    from(table: string): QueryBuilderSurface {
      const ops: Array<(qb: QueryBuilderSurface) => void> = [];
      let isWrite = false;

      const run = async () => {
        await pullFromBridge();
        const qb = localStore.from(table);
        for (const op of ops) op(qb);
        const result = await qb;
        if (isWrite) await pushToBridge();
        return result;
      };

      const builder: QueryBuilderSurface = {
        select: (c) => { ops.push((q) => q.select(c)); return builder; },
        insert: (r) => { isWrite = true; ops.push((q) => q.insert(r)); return builder; },
        update: (v) => { isWrite = true; ops.push((q) => q.update(v)); return builder; },
        delete: () => { isWrite = true; ops.push((q) => q.delete()); return builder; },
        upsert: (r, o) => { isWrite = true; ops.push((q) => q.upsert(r, o)); return builder; },
        eq: (c, v) => { ops.push((q) => q.eq(c, v)); return builder; },
        neq: (c, v) => { ops.push((q) => q.neq(c, v)); return builder; },
        in: (c, v) => { ops.push((q) => q.in(c, v)); return builder; },
        is: (c, v) => { ops.push((q) => q.is(c, v)); return builder; },
        filter: (c, op, v) => { ops.push((q) => q.filter(c, op, v)); return builder; },
        order: (c, o) => { ops.push((q) => q.order(c, o)); return builder; },
        limit: (n) => { ops.push((q) => q.limit(n)); return builder; },
        range: (f, t) => { ops.push((q) => q.range(f, t)); return builder; },
        single: () => { ops.push((q) => q.single()); return builder; },
        maybeSingle: () => { ops.push((q) => q.maybeSingle()); return builder; },
        then: (onfulfilled, onrejected) => run().then(onfulfilled, onrejected),
      };
      return builder;
    },
  };
}

async function main() {
  const { httpMode, port } = parseArgs(process.argv.slice(2));
  const rootDir = process.env.FLOWSYNC_ROOT_DIR || process.cwd();

  if (httpMode) {
    const store = new NodeFlowsyncStore(rootDir);
    const httpServer = http.createServer((req, res) => {
      handleFlowsyncHttpRequest(req, res, store)
        .then((handled) => {
          if (!handled) {
            res.statusCode = 404;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ error: "Not found. Use /mcp or /__mcp_bridge/*" }));
          }
        })
        .catch((err) => {
          res.statusCode = 500;
          res.end(JSON.stringify({ error: err?.message || "Internal error" }));
        });
    });

    httpServer.listen(port, () => {
      console.error(`[flowsync-mcp] Streamable HTTP server listening at http://localhost:${port}/mcp`);
    });
    return;
  }

  const bridgeUrl = process.env.FLOWSYNC_BRIDGE_URL || "http://localhost:8080";
  const store = createBridgeAwareStore(rootDir, bridgeUrl);
  const server = createFlowsyncMcpServer({
    client: store,
    getConfig: () => store.getConfig(),
    onAudit: (entry) => store.appendLog(entry),
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("[flowsync-mcp] Connected over stdio transport.");
}

main().catch((err) => {
  console.error("[flowsync-mcp] Fatal startup error:", err);
  process.exit(1);
});
