import type { Plugin } from "vite";
import { handleFlowsyncHttpRequest } from "./httpHandler";
import { NodeFlowsyncStore } from "./store";

export function flowsyncMcpVitePlugin(): Plugin {
  let store: NodeFlowsyncStore | null = null;

  return {
    name: "flowsync-mcp-bridge",
    configureServer(server) {
      if (!store) store = new NodeFlowsyncStore(server.config.root || process.cwd());
      server.middlewares.use((req, res, next) => {
        handleFlowsyncHttpRequest(req, res, store!)
          .then((handled) => {
            if (!handled) next();
          })
          .catch((err) => {
            console.error("[Flow-sync MCP bridge error]", err);
            if (!res.headersSent) {
              res.statusCode = 500;
              res.end(JSON.stringify({ error: err?.message || "Bridge error" }));
            }
          });
      });
    },
  };
}
