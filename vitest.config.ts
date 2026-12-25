import { defineConfig } from "vitest/config";
import path from "node:path";

const rootDir = import.meta.dirname;

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    include: ["src/__tests__/**/*.test.ts"],
    exclude: ["node_modules", "dist"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "html"],
      include: [
        "src/worker/**/*.ts",
        "src/auth/**/*.ts",
        "src/api/**/*.ts",
        "src/services/**/*.ts",
        "src/shared/**/*.ts",
        "src/client/hooks/**/*.ts",
        "src/client/lib/*.ts",
        "src/client/lib/poster/**/*.ts",
      ],
      exclude: ["**/*.d.ts", "**/types.ts"],
    },
    setupFiles: ["src/__tests__/setup.ts"],
  },
  resolve: {
    alias: {
      "@/lib": path.resolve(rootDir, "./src/client/lib"),
      "@/components": path.resolve(rootDir, "./src/client/components"),
      "@/hooks": path.resolve(rootDir, "./src/client/hooks"),
      "@/constants": path.resolve(rootDir, "./src/shared/constants"),
      "@": path.resolve(rootDir, "./src"),
    },
  },
});
