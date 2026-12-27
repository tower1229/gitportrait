import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import build from "@hono/vite-build/cloudflare-workers";
import path from "node:path";
import { readFileSync } from "node:fs";
import { localWallpaperPlugin, releaseWallpaperPlugin } from "./scripts/wallpapers/vite.ts";
import { annualPagePlugin } from "./scripts/brand/annual-covers.ts";

const rootDir = import.meta.dirname;
const localApi = "http://127.0.0.1:8797";

const sharedAlias = [
  { find: "@/lib", replacement: path.resolve(rootDir, "./src/client/lib") },
  { find: "@/components", replacement: path.resolve(rootDir, "./src/client/components") },
  { find: "@/hooks", replacement: path.resolve(rootDir, "./src/client/hooks") },
  { find: "@/constants", replacement: path.resolve(rootDir, "./src/shared/constants") },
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
        copyPublicDir: false,
      },
      resolve: {
        alias: sharedAlias,
      },
    };
  }

  return {
    plugins: [
      react(),
      annualPagePlugin(localApi),
      localWallpaperPlugin(),
      releaseWallpaperPlugin(),
      {
        name: "portrait-landmarks",
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            if (req.url?.split("?")[0] === "/src/client/lib/portrait/face.worker.ts") {
              res.setHeader("Content-Security-Policy",
                "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; frame-ancestors 'none'");
            }
            next();
          });
        },
        generateBundle() {
          this.emitFile({
            type: "asset",
            fileName: "mediapipe/NOTICE.txt",
            source: readFileSync(path.join(rootDir, "node_modules/@mediapipe/tasks-vision/NOTICE")),
          });
        },
      },
    ],
    worker: { format: "es" },
    resolve: {
      alias: sharedAlias,
    },
    build: {
      outDir: "dist/client",
      rollupOptions: {
        input: {
          main: path.resolve(rootDir, "index.html"),
          year: path.resolve(rootDir, "year.html"),
        },
      },
    },
    server: {
      port: 3000,
      // Avoid silently moving the OAuth callback host to an untrusted port.
      strictPort: true,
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
          target: localApi,
          changeOrigin: true,
        },
      },
    },
  };
});
