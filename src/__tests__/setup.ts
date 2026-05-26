/**
 * Vitest Setup File
 *
 * Global test configuration and mocks.
 */

import { vi, afterEach } from "vitest";

// Mock crypto.randomUUID for Node.js < 19
if (!global.crypto) {
  global.crypto = {
    randomUUID: () => {
      return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        const v = c === "x" ? r : (r & 0x3) | 0x8;
        return v.toString(16);
      });
    },
  } as Crypto;
}

// Mock console.log/error for cleaner test output (optional)
// Uncomment if you want to suppress console output during tests
// vi.spyOn(console, "log").mockImplementation(() => {});
// vi.spyOn(console, "error").mockImplementation(() => {});

// Global test utilities
export const createMockContext = () => ({
  env: {
    DB: {} as D1Database,
    KV: {} as KVNamespace,
    R2: {} as R2Bucket,
    OPENROUTER_API_KEY: "test-key",
    DEEPSEEK_API_KEY: "test-deepseek-key",
    AI_BRIEF_PROVIDER: "deepseek",
    AI_MODEL_PRO: "deepseek-v4-pro",
    AI_MODEL_FLASH: "deepseek-v4-flash",
    APP_URL: "https://test.example.com",
    STRIPE_SECRET_KEY: "sk_test_xxx",
    STRIPE_WEBHOOK_SECRET: "whsec_xxx",
  },
});

// Reset all mocks after each test
afterEach(() => {
  vi.clearAllMocks();
});
