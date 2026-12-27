import { readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { onTestFinished } from "vitest";

const bootstrap = readFileSync("drizzle/bootstrap.sql", "utf8");

// Execute real statements, including conditional writes and RETURNING, in an
// isolated database. Support only the D1 methods exercised by these tests.
export function createTestD1() {
  const db = new DatabaseSync(":memory:");
  onTestFinished(() => db.close());
  db.exec(bootstrap);
  const binding = {
    prepare: (sql: string) => ({
      bind: (...args: SQLInputValue[]) => ({
        first: async () => db.prepare(sql).get(...args) ?? null,
        raw: async () => db.prepare(sql).all(...args).map(row => Object.values(row)),
        run: async () => ({ success: true, meta: db.prepare(sql).run(...args) }),
      }),
    }),
  } as unknown as D1Database;
  return { db, binding };
}
