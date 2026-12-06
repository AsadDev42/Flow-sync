import { db as backendDb, backendMode } from "@/lib/backend";
import { executeFlowsyncTool, FLOWSYNC_MCP_TOOLS } from "./tools";
import {
  createDefaultMcpConfig,
  type McpAuditEntry,
  type McpConfig,
} from "./types";

const CONFIG_STORAGE_KEY = "flowsync_mcp_config_v1";
const LOGS_STORAGE_KEY = "flowsync_mcp_logs_v1";

function readLocalConfig(): McpConfig {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (raw) return createDefaultMcpConfig(JSON.parse(raw));
  } catch {
    // ignore
  }
  return createDefaultMcpConfig();
}

function writeLocalConfig(config: McpConfig) {
  try {
    localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore
  }
}

function readLocalLogs(): McpAuditEntry[] {
  try {
    const raw = localStorage.getItem(LOGS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

function appendLocalLog(entry: McpAuditEntry) {
  try {
    const next = [entry, ...readLocalLogs()].slice(0, 100);
    localStorage.setItem(LOGS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

export async function fetchMcpStatus(): Promise<{
  bridgeAvailable: boolean;
  backendMode: string;
  config: McpConfig;
  logs: McpAuditEntry[];
}> {
  try {
    const res = await fetch("/__mcp_bridge/state");
    if (res.ok) {
      const data = await res.json();
      const config = createDefaultMcpConfig(data.config);
      writeLocalConfig(config);
      return {
        bridgeAvailable: true,
        backendMode,
        config,
        logs: Array.isArray(data.logs) ? data.logs : [],
      };
    }
  } catch {
    // Bridge offline (e.g. static preview build)
  }

  return {
    bridgeAvailable: false,
    backendMode,
    config: readLocalConfig(),
    logs: readLocalLogs(),
  };
}

export async function saveMcpConfig(patch: Partial<McpConfig>): Promise<{ config: McpConfig; bridgeAvailable: boolean }> {
  try {
    const res = await fetch("/__mcp_bridge/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const config = createDefaultMcpConfig(await res.json());
      writeLocalConfig(config);
      return { config, bridgeAvailable: true };
    }
  } catch {
    // fallback to browser-local config
  }

  const current = readLocalConfig();
  const next = createDefaultMcpConfig({
    ...current,
    ...patch,
    allowedModules: {
      ...current.allowedModules,
      ...(patch.allowedModules || {}),
    },
    updatedAt: new Date().toISOString(),
  });
  writeLocalConfig(next);
  return { config: next, bridgeAvailable: false };
}

export async function clearMcpLogs(): Promise<void> {
  try {
    await fetch("/__mcp_bridge/logs", { method: "DELETE" });
  } catch {
    // ignore
  }
  try {
    localStorage.removeItem(LOGS_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export async function invokeMcpTool(
  tool: string,
  args: Record<string, unknown>,
  workspaceId?: string,
): Promise<{ ok: boolean; data?: any; error?: string; audit: McpAuditEntry }> {
  try {
    const res = await fetch("/__mcp_bridge/invoke", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tool, args, workspaceId }),
    });
    if (res.headers.get("content-type")?.includes("application/json")) {
      return await res.json();
    }
  } catch {
    // fall through to direct in-browser execution
  }

  const config = readLocalConfig();
  return executeFlowsyncTool(tool, args, {
    client: backendDb,
    config,
    workspaceId,
    onAudit: (entry) => appendLocalLog(entry),
  });
}

export function buildMcpClientConfigs(token: string, origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:8080") {
  const httpUrl = `${origin}/mcp`;

  const stdioEntry = {
    command: "npm",
    args: ["run", "--silent", "mcp"],
    env: {
      FLOWSYNC_BRIDGE_URL: origin,
      FLOWSYNC_MCP_TOKEN: token,
    },
  };

  return {
    antigravity: JSON.stringify(
      {
        mcpServers: {
          "flow-sync": {
            serverUrl: httpUrl,
            headers: {
              Authorization: `Bearer ${token}`,
            },
          },
        },
      },
      null,
      2,
    ),
    claudeDesktop: JSON.stringify(
      {
        mcpServers: {
          "flow-sync": stdioEntry,
        },
      },
      null,
      2,
    ),
    cursor: JSON.stringify(
      {
        mcpServers: {
          "flow-sync": {
            url: httpUrl,
            headers: {
              Authorization: `Bearer ${token}`,
            },
          },
        },
      },
      null,
      2,
    ),
    curl: `curl -X POST "${httpUrl}" \\
  -H "Content-Type: application/json" \\
  -H "Accept: application/json, text/event-stream" \\
  -H "Authorization: Bearer ${token}" \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'`,
  };
}

export { FLOWSYNC_MCP_TOOLS };
