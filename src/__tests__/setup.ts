/**
 * Vitest Setup File
 *
 * Global test configuration and mocks.
 */

import { vi, beforeEach, afterEach } from "vitest";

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

// Suppress routine info/debug logs during tests without hiding unexpected warnings or errors.
beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
});

// Global test utilities
export const createMockContext = () => ({
  env: {
    DB: {} as D1Database,
    KV: {} as KVNamespace,
    R2: {} as R2Bucket,
    OPENROUTER_API_KEY: "test-key",
    DEEPSEEK_API_KEY: "test-deepseek-key",
    AI_MODEL_SOUL: "deepseek-flash",
    AI_MODEL_FLASH: "deepseek-v4-flash",
    APP_URL: "https://test.example.com",
  },
});

// Reset all mocks after each test
afterEach(() => {
  vi.clearAllMocks();
});
