import { defineConfig } from "vitest/config";
import path from "path";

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
        // Core business logic (pure functions, easily unit testable)
        "src/services/github/score.ts",
        "src/api/utils/response.ts",
        // AI Brief modules (pipeline architecture)
        "src/services/ai-brief/pipeline/**/*.ts",
        "src/services/ai-brief/prompts/**/*.ts",
        "src/services/ai-brief/clients/factory.ts",
      ],
      exclude: [
        "**/*.d.ts",
        "**/types.ts",
        "**/index.ts",
      ],
      thresholds: {
        // Thresholds apply only to included files
        statements: 75,
        branches: 60,
        functions: 80,
        lines: 75,
      },
    },
    setupFiles: ["src/__tests__/setup.ts"],
  },
  resolve: {
    alias: {
      "@/lib": path.resolve(__dirname, "./src/client/lib"),
      "@/components": path.resolve(__dirname, "./src/client/components"),
      "@/hooks": path.resolve(__dirname, "./src/client/hooks"),
      "@/contexts": path.resolve(__dirname, "./src/client/contexts"),
      "@/stores": path.resolve(__dirname, "./src/client/stores"),
      "@/constants": path.resolve(__dirname, "./src/shared/constants"),
      "@/types": path.resolve(__dirname, "./src/shared/types"),
      "@/client": path.resolve(__dirname, "./src/client"),
      "@/api": path.resolve(__dirname, "./src/api"),
      "@/services": path.resolve(__dirname, "./src/services"),
      "@/shared": path.resolve(__dirname, "./src/shared"),
      "@shared": path.resolve(__dirname, "./src/shared"),
      "@shared/*": path.resolve(__dirname, "./src/shared/*"),
      "@": path.resolve(__dirname, "./src"),
    },
  },
});

