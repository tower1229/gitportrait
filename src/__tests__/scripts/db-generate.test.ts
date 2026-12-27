import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { generateSQLiteDrizzleJson, generateSQLiteMigration } from "drizzle-kit/api";
import { integer, sqliteTable } from "drizzle-orm/sqlite-core";
import * as schema from "@/services/db/schema";
import { createTestD1 } from "@/__tests__/helpers/sqlite-d1";
import { checkBaseline } from "../../../scripts/db/generate";
import config from "../../../drizzle.config";

const meta = config.out + "/meta";
const journal = JSON.parse(readFileSync(meta + "/_journal.json", "utf8"));
const entry = journal.entries.at(-1);
const snapshot = JSON.parse(readFileSync(meta + "/" + entry.tag.slice(0, 4) + "_snapshot.json", "utf8"));

it("tracks the latest numbered Wrangler migration independently of historical metadata", () => {
  expect(config.out).toBe("./drizzle/generation");
  const files = readdirSync("drizzle/migrations");
  checkBaseline(entry, files);
  expect(() => checkBaseline(entry, files.filter(file => file !== entry.tag + ".sql"))).toThrow();
  expect(() => checkBaseline(entry, [...files, entry.tag + "_parallel.sql"])).toThrow();
  expect(() => checkBaseline(entry, [...files, "9999_untracked.sql"])).toThrow();
});

it("emits no SQL on unchanged schema and only one new table for an additive change", async () => {
  const unchanged = await generateSQLiteDrizzleJson(schema, snapshot.id);
  expect(await generateSQLiteMigration(snapshot, unchanged)).toEqual([]);
  const probe = sqliteTable("test_probe", { id: integer("id").primaryKey() });
  const changed = await generateSQLiteDrizzleJson({ ...schema, probe }, snapshot.id);
  expect(await generateSQLiteMigration(snapshot, changed)).toEqual([expect.stringContaining("CREATE TABLE `test_probe`")]);
});

it("matches every bootstrap column, index and foreign key in the generation baseline", () => {
  const { db } = createTestD1();
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all();
  expect(tables.map(t => t.name)).toEqual(Object.keys(snapshot.tables).sort());
  for (const { name } of tables) {
    const table = snapshot.tables[String(name)];
    const columns = db.prepare(`PRAGMA table_info("${name}")`).all();
    expect(columns.map(c => c.name)).toEqual(Object.keys(table.columns));
    for (const c of columns) {
      const column = table.columns[String(c.name)];
      const value = column.default;
      const expected = typeof value === "boolean" ? Number(value) : value;
      expect(c.dflt_value).toBe(expected == null ? null : String(expected).replace(/^\((.*)\)$/, "$1"));
      expect(column).toMatchObject({
        type: c.type?.toString().toLowerCase(), notNull: !!c.notnull, primaryKey: !!c.pk,
      });
    }
    const indexes = db.prepare(`PRAGMA index_list("${name}")`).all().filter(i => i.origin !== "pk");
    expect(indexes.map(i => i.name).sort()).toEqual(Object.keys(table.indexes).sort());
    for (const idx of indexes) {
      expect(table.indexes[String(idx.name)]).toMatchObject({
        isUnique: !!idx.unique,
        columns: db.prepare(`PRAGMA index_info("${idx.name}")`).all().map(col => col.name),
      });
    }
    const keys = db.prepare(`PRAGMA foreign_key_list("${name}")`).all();
    expect(keys.length).toBe(Object.keys(table.foreignKeys).length);
    for (const key of keys) {
      expect(Object.values(table.foreignKeys)).toContainEqual(expect.objectContaining({
        tableTo: key.table, columnsFrom: [key.from], columnsTo: [key.to], onDelete: String(key.on_delete).toLowerCase(),
      }));
    }
  }
});
