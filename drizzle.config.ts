import type { Config } from "drizzle-kit";

export default {
  schema: "./src/services/db/schema.ts",
  out: "./drizzle/generation",
  dialect: "sqlite",
  driver: "d1-http",
} satisfies Config;
