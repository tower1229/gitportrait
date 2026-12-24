import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import build from "@hono/vite-build/cloudflare-workers";
import path from "node:path";
import { localWallpaperPlugin, releaseWallpaperPlugin } from "./scripts/wallpapers/vite";

const rootDir = import.meta.dirname;

const sharedAlias = [
  { find: "@/lib", replacement: path.resolve(rootDir, "./src/client/lib") },
  { find: "@/components", replacement: path.resolve(rootDir, "./src/client/components") },
  { find: "@/hooks", replacement: path.resolve(rootDir, "./src/client/hooks") },
  { find: "@/constants", replacement: path.resolve(rootDir, "./src/shared/constants") },
  { find: "@/types", replacement: path.resolve(rootDir, "./src/shared/types") },
  { find: "@", replacement: path.resolve(rootDir, "./src") },
];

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
        emptyOutDir: false,
      },
      resolve: {
        alias: sharedAlias,
      },
    };
  }

  return {
    plugins: [react(), localWallpaperPlugin(), releaseWallpaperPlugin()],
    resolve: {
      alias: sharedAlias,
    },
    build: {
      outDir: "dist/client",
      rollupOptions: {
        input: {
          main: path.resolve(rootDir, "index.html"),
        },
      },
    },
    server: {
      port: 3000,
      open: true,
      fs: {
        deny: [
          "**/.wallpaper-refill/**",
          "**/.wrangler/**",
          "**/.dev.vars",
          "**/.dev.vars.*",
          ".env",
          ".env.*",
          "*.{crt,pem}",
          "**/.git/**",
          "**/scripts/wallpapers/**",
        ],
      },
      proxy: {
        "/api": {
          target: "http://127.0.0.1:8797",
          changeOrigin: true,
        },
      },
    },
  };
});
