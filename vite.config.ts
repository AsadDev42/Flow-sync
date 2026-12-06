import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { flowsyncMcpVitePlugin } from "./mcp/viteBridgePlugin";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  base: "./",
  server: {
    host: "::",
    port: 8080,
    allowedHosts: [".modal.host"],
    hmr: {
      overlay: false,
    },
  },
  plugins: [react(), flowsyncMcpVitePlugin()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
