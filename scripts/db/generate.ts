import { spawnSync } from "node:child_process";
import { constants, copyFileSync, readdirSync, readFileSync, unlinkSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import config from "../../drizzle.config";

const output = config.out;
const migrations = "drizzle/migrations";

interface Entry {
  tag: string;
  idx: number;
}

function currentEntry(): Entry {
  const journal = JSON.parse(readFileSync(join(output, "meta/_journal.json"), "utf8"));
  const entry = journal.entries.at(-1);
  if (!entry || !Number.isInteger(entry.idx) || !/^\d{4}_[a-zA-Z0-9_-]+$/.test(entry.tag) ||
      Number(entry.tag.slice(0, 4)) !== entry.idx) {
    throw new Error("生成基线的迁移编号无效");
  }
  return entry;
}

export function checkBaseline(entry: Entry, files: string[]) {
  const sql = files.filter(file => file.endsWith(".sql"));
  if (!sql.includes(entry.tag + ".sql") || sql.some(file => !/^\d{4}_/.test(file) ||
      (Number(file.slice(0, 4)) >= entry.idx && file !== entry.tag + ".sql"))) {
    throw new Error("生成基线和迁移目录不一致，请检查未同步的 SQL 或并行生成的迁移");
  }
}

function generate() {
  const { values } = parseArgs({ options: {
    name: { type: "string" }, custom: { type: "boolean" },
  } });
  const args = [resolve(import.meta.dirname, "../../node_modules/drizzle-kit/bin.cjs"), "generate"];
  if (values.name !== undefined) {
    if (!/^[a-zA-Z0-9_-]+$/.test(values.name)) throw new Error("迁移名只能包含字母、数字、短横线和下划线");
    args.push("--name", values.name);
  }
  if (values.custom) args.push("--custom");

  const before = currentEntry();
  checkBaseline(before, readdirSync(migrations));
  const result = spawnSync(process.execPath, args, { stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error("Drizzle 生成失败");

  const after = currentEntry();
  if (after.tag === before.tag) return;
  if (after.idx !== before.idx + 1) throw new Error("迁移编号不连续");
  checkBaseline(before, readdirSync(migrations));
  const filename = after.tag + ".sql";
  const generated = join(output, filename);
  // Drizzle owns only the new metadata. Wrangler receives append-only SQL.
  copyFileSync(generated, join(migrations, filename), constants.COPYFILE_EXCL);
  unlinkSync(generated);
  console.log(`已追加 ${join(migrations, filename)}，请同步核对 drizzle/bootstrap.sql`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) generate();
