import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import build from "@hono/vite-build/cloudflare-workers";
import path from "path";

export default defineConfig(({ mode }) => {
  if (mode === "worker") {
    return {
      plugins: [
        build({
          entry: "src/worker/index.ts",
          output: "worker/index.js",
        }),
      ],
      build: {
        outDir: "dist",
      },
      resolve: {
        alias: {
          "@": path.resolve(__dirname, "./src"),
        },
      },
    };
  }

  return {
    plugins: [react()],
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
    build: {
      outDir: "dist/client",
      rollupOptions: {
        input: {
          main: path.resolve(__dirname, "index.html"),
        },
      },
    },
    server: {
      proxy: {
        "/api": {
          target: "http://localhost:8787",
          changeOrigin: true,
        },
      },
    },
  };
});
