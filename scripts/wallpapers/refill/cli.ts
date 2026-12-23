import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs, parseEnv } from "node:util";
import { freeze, refill, status } from "./scheduler";
import { createSources } from "./sources";
import { batchId, lock, save } from "./store";
import type { Batch, History } from "./types";

const root = resolve(".wallpaper-refill");
const json = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const usage = `npm run wallpapers:refill -- <command>
  status                             离线查看库存和待复核批次
  fill [--samples] [--limit N]       按水位补货，不消费库存
  cycle [--samples] [--limit N]      自动补货并冻结一批，最多积压两批
  watch                              前台每 6 小时检查一次，仅 Bing 和 Commons
  freeze                             离线冻结一批 32 张
  screen <id>                        启动一次本地构图，生成匿名图板
  rank <id> [--decision FILE]        本地排序或复用同批 Decision 回执
  review <id> FILE [--decision FILE] 对照独立盲评，记录本地候选
  reserve                            按已复核的批次生成本地储备索引
默认仅 Bing、Commons。--samples 仅供手动小样检查，附带少量 Pexels、Pixabay 请求。
不会调用模型、安装定时任务、替换展示池或发布。`;

function readBatch(id?: string): Batch {
  if (!id || !/^[a-f0-9]{64}$/.test(id)) throw Error("请指定完整批次 ID");
  const batch: Batch = json(join(root, "batches", id + ".json"));
  if (batch.id !== id || batch.photos.length !== 32 || batchId(batch.photos) !== id)
    throw Error("批次摘要不符");
  return batch;
}

function inventory() {
  const current = status(root);
  const pending: string[] = [];
  const reviewed: string[] = [];
  let preliminary = 0;
  for (const id of current.batches) {
    const path = join(root, "screen", id, "review.json");
    if (!existsSync(path)) { pending.push(id); continue; }
    const report = json(path);
    if (report.batch !== id || !Array.isArray(report.selected)) throw Error("复核记录不匹配");
    reviewed.push(id);
    preliminary += report.selected.length;
  }
  return { ...current, pending, reviewed, preliminary };
}

function history(): History {
  const path = join(root, "history.json");
  if (!existsSync(path)) return { ids: [], hashes: [], visuals: [] };
  const data: History = json(path);
  if (!Array.isArray(data.ids) || !Array.isArray(data.hashes) || !Array.isArray(data.visuals) ||
      !data.ids.every(id => typeof id === "string") ||
      !data.hashes.every(hash => /^[a-f0-9]{64}$/.test(hash)) ||
      !data.visuals.every(hash => /^[a-f0-9]{16}$/.test(hash))) throw Error("历史去重索引无效");
  return data;
}

function sampleKeys() {
  const text = existsSync(".dev.vars") ? readFileSync(".dev.vars", "utf8") : "";
  const vars = parseEnv(text.split(/\r?\n/).filter(l => /^(PEXELS|PIXABAY)_API_KEY\s*=/.test(l)).join("\n"));
  return {
    PEXELS_API_KEY: process.env.PEXELS_API_KEY || vars.PEXELS_API_KEY,
    PIXABAY_API_KEY: process.env.PIXABAY_API_KEY || vars.PIXABAY_API_KEY,
  };
}

async function tick(command: string, samples?: boolean, limit?: string) {
  const maxRequests = Number(limit ?? 80);
  if (!Number.isInteger(maxRequests) || maxRequests < 1 || maxRequests > 96) throw Error("limit 必须为 1 到 96");
  const unlock = lock(join(root, "runs"));
  try {
    const current = inventory();
    if (current.pending.length >= 2) return { ...current, requests: 0, reason: "请先复核已有批次" };
    const start = Date.now();
    const run = command === "freeze" || (command === "cycle" && current.ready)
      ? { requests: 0, added: 0 }
      : await refill({
        root, history: history(), sources: createSources(samples ? sampleKeys() : {}),
        low: 32, high: 40, maxRequests, delayMs: 3500,
        maxPerProvider: { bing: 32, commons: 48, pexels: 6, pixabay: 5 },
      });
    const frozen = command === "fill" ? undefined : freeze(root)?.id;
    const output = { start, end: Date.now(), command, run, frozen, inventory: inventory() };
    save(join(root, "runs", start + ".json"), output);
    return output;
  } finally {
    unlock();
  }
}

async function main() {
  const { positionals: args, values } = parseArgs({ allowPositionals: true, options: {
    samples: { type: "boolean" }, limit: { type: "string" }, decision: { type: "string" }, help: { type: "boolean" },
  } });
  const [command, id, file] = args;
  if (values.help || !command) return console.log(usage);
  if (args.length !== (command === "review" ? 3 : ["screen", "rank"].includes(command) ? 2 : 1)
      || ((values.samples || values.limit !== undefined) && !["cycle", "fill"].includes(command))
      || (values.decision !== undefined && !["rank", "review"].includes(command))) throw Error(usage);
  if (command === "status") return inventory();
  if (command === "reserve") {
    const { reserve } = await import("./reserve");
    return reserve(root).stats;
  }
  if (command === "watch") {
    // Foreground only. Stops with this process and never loads stock API keys.
    for (;;) {
      try {
        console.log(JSON.stringify(await tick("cycle")));
      } catch (error) {
        if (!(error instanceof Error && error.message === "wallpaper-refill locked")) throw error;
        console.log(JSON.stringify({ reason: "库存正在更新，本轮跳过" }));
      }
      await sleep(6 * 60 * 60 * 1000);
    }
  }
  if (["cycle", "fill", "freeze"].includes(command)) return tick(command, values.samples, values.limit);
  if (!["screen", "rank", "review"].includes(command)) throw Error(usage);
  const batch = readBatch(id);
  if (command === "review") {
    const { review } = await import("./review");
    return review(root, batch, file, values.decision);
  }
  const { startScreen, rankBatch } = await import("./screen");
  if (command === "screen") return startScreen(root, batch);
  const { directory, filename, sheet, status, method, top4 } = await rankBatch(root, batch, values.decision);
  return { directory, filename, sha256: sheet, status, method, recommended: top4.map(row => row.index) };
}

main().then(result => {
  if (result) console.log(JSON.stringify(result, null, 2));
}).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
