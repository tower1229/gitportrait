import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const aiDailyUsage = sqliteTable("ai_daily_usage", {
  bucket: text("bucket").primaryKey().notNull(),
  used: integer("used").notNull().default(0),
  // An operator reset invalidates refunds from previously started requests.
  epoch: integer("epoch").notNull().default(0),
});

export const aiGenerationLocks = sqliteTable("ai_generation_locks", {
  resource: text("resource").primaryKey().notNull(),
  token: text("token").notNull(),
  expiresAt: integer("expires_at").notNull(),
});
