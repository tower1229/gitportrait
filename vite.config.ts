import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import build from "@hono/vite-build/cloudflare-workers";
import path from "path";
import { local98Server, localWallpaperPlugin, releaseWallpaperPlugin } from "./scripts/wallpapers/vite";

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
        alias: [
          {
            find: "@/lib",
            replacement: path.resolve(__dirname, "./src/client/lib"),
          },
          {
            find: "@/components",
            replacement: path.resolve(__dirname, "./src/client/components"),
          },
          {
            find: "@/hooks",
            replacement: path.resolve(__dirname, "./src/client/hooks"),
          },
          {
            find: "@/contexts",
            replacement: path.resolve(__dirname, "./src/client/contexts"),
          },
          {
            find: "@/constants",
            replacement: path.resolve(__dirname, "./src/shared/constants"),
          },
          {
            find: "@/types",
            replacement: path.resolve(__dirname, "./src/shared/types"),
          },
          {
            find: "@/client",
            replacement: path.resolve(__dirname, "./src/client"),
          },
          { find: "@/api", replacement: path.resolve(__dirname, "./src/api") },
          {
            find: "@/services",
            replacement: path.resolve(__dirname, "./src/services"),
          },
          {
            find: "@/shared",
            replacement: path.resolve(__dirname, "./src/shared"),
          },
          { find: "@", replacement: path.resolve(__dirname, "./src") },
        ],
      },
    };
  }

  return {
    plugins: [react(), localWallpaperPlugin(), releaseWallpaperPlugin()],
    resolve: {
      alias: [
        // More specific paths must come first
        {
          find: "@/lib",
          replacement: path.resolve(__dirname, "./src/client/lib"),
        },
        {
          find: "@/components",
          replacement: path.resolve(__dirname, "./src/client/components"),
        },
        {
          find: "@/hooks",
          replacement: path.resolve(__dirname, "./src/client/hooks"),
        },
        {
          find: "@/contexts",
          replacement: path.resolve(__dirname, "./src/client/contexts"),
        },
        {
          find: "@/stores",
          replacement: path.resolve(__dirname, "./src/client/stores"),
        },
        {
          find: "@/constants",
          replacement: path.resolve(__dirname, "./src/shared/constants"),
        },
        {
          find: "@/types",
          replacement: path.resolve(__dirname, "./src/shared/types"),
        },
        {
          find: "@/client",
          replacement: path.resolve(__dirname, "./src/client"),
        },
        { find: "@/api", replacement: path.resolve(__dirname, "./src/api") },
        {
          find: "@/services",
          replacement: path.resolve(__dirname, "./src/services"),
        },
        {
          find: "@/shared",
          replacement: path.resolve(__dirname, "./src/shared"),
        },
        // Generic @ alias must come last
        { find: "@", replacement: path.resolve(__dirname, "./src") },
      ],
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
      ...(mode === "local98" || mode === "local-public" ? local98Server : { port: 3000, open: true }),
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
          "**/prototypes/**",
          "**/scripts/local98/**",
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
