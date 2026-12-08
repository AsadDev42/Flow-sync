import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { flowsyncMcpVitePlugin } from "./mcp/viteBridgePlugin";

// https://vitejs.dev/config/
export default defineConfig(({ command, mode }) => {
  const pagesBuild = command === "build" && loadEnv(mode, process.cwd(), "VITE_").VITE_PAGES_DEMO === "true";
  return {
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
        ...(pagesBuild ? { "@/lib/backend/hostedAdapter": path.resolve(__dirname, "src/lib/backend/hostedAdapter.pages.ts") } : {}),
        "@": path.resolve(__dirname, "./src"),
      },
    },
  };
});
