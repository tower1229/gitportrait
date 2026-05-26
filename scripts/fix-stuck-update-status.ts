#!/usr/bin/env npx tsx
/**
 * Fix Stuck Update Status (Local Dev)
 *
 * 诊断并修复本地 D1 中卡在 "updating" / "pending" 的 update_status。
 * 设置页「数据管理」一直显示「数据更新中」且按钮为「修复数据」时，
 * 通常是上次拉取/修复被中断（如 dev 重启、超时），DB 未写入 completed/failed。
 *
 * 用法:
 *   yarn db:fix-stuck-status          # 仅诊断，打印当前状态
 *   yarn db:fix-stuck-status --fix   # 诊断并将卡住的状态改为 failed，便于再次点击「修复数据」
 */

import { execSync } from "child_process";

const DB_NAME = "github-card-db";

function log(
  message: string,
  type: "info" | "success" | "warn" | "error" = "info"
) {
  const icons = {
    info: "ℹ️",
    success: "✅",
    warn: "⚠️",
    error: "❌",
  };
  console.log(`${icons[type]} ${message}`);
}

function execD1(command: string): string {
  try {
    return execSync(
      `npx wrangler d1 execute ${DB_NAME} --local --command "${command.replace(/"/g, '\\"')}"`,
      { encoding: "utf-8", stdio: ["pipe", "pipe", "pipe"] }
    );
  } catch (error: unknown) {
    const err = error as { stdout?: string; stderr?: string };
    return err.stdout ?? err.stderr ?? "";
  }
}

function main() {
  const doFix = process.argv.includes("--fix");

  console.log("\n🔍 数据更新状态诊断（本地 D1）\n");

  // contribute_datas
  const cdOut = execD1(
    "SELECT user_id, update_status, last_updated FROM contribute_datas;"
  );
  const cdMatch = cdOut.match(/\[[\s\S]*\]/);
  let cdRows: { user_id: string; update_status: string; last_updated?: number }[] = [];
  if (cdMatch) {
    try {
      const parsed = JSON.parse(cdMatch[0]);
      cdRows = parsed[0]?.results ?? parsed ?? [];
    } catch {
      // ignore
    }
  }

  log("表 contribute_datas（基础数据 / 最后更新）:", "info");
  if (cdRows.length === 0) {
    console.log("  (无记录)\n");
  } else {
    cdRows.forEach((r: { user_id: string; update_status: string; last_updated?: number }) => {
      const stuck = r.update_status === "updating" || r.update_status === "pending";
      console.log(
        `  user_id=${r.user_id} update_status=${r.update_status}${stuck ? " ⚠️ 卡住" : ""}`
      );
    });
    console.log("");
  }

  // github_extended_datas
  const geOut = execD1(
    "SELECT user_id, update_status FROM github_extended_datas;"
  );
  const geMatch = geOut.match(/\[[\s\S]*\]/);
  let geRows: { user_id: string; update_status: string }[] = [];
  if (geMatch) {
    try {
      const parsed = JSON.parse(geMatch[0]);
      geRows = parsed[0]?.results ?? parsed ?? [];
    } catch {
      // ignore
    }
  }

  log("表 github_extended_datas（扩展数据）:", "info");
  if (geRows.length === 0) {
    console.log("  (无记录)\n");
  } else {
    geRows.forEach((r: { user_id: string; update_status: string }) => {
      const stuck = r.update_status === "updating" || r.update_status === "pending";
      console.log(
        `  user_id=${r.user_id} update_status=${r.update_status}${stuck ? " ⚠️ 卡住" : ""}`
      );
    });
    console.log("");
  }

  const cdStuck = cdRows.filter(
    (r: { update_status: string }) =>
      r.update_status === "updating" || r.update_status === "pending"
  );
  const geStuck = geRows.filter(
    (r: { update_status: string }) =>
      r.update_status === "updating" || r.update_status === "pending"
  );

  if (cdStuck.length === 0 && geStuck.length === 0) {
    log("未发现卡在 updating/pending 的记录。若界面仍显示「数据更新中」，请硬刷新或检查 /api/settings 与 /api/github/data/validity 的返回。", "info");
    return;
  }

  log(
    `发现 contribute_datas: ${cdStuck.length} 条、github_extended_datas: ${geStuck.length} 条为 updating/pending。`,
    "warn"
  );
  console.log(
    "原因：上次拉取或「修复数据」在执行过程中被中断（如 dev 重启、超时），未写入 completed/failed。\n"
  );

  if (!doFix) {
    console.log("如需修复：运行 yarn db:fix-stuck-status --fix 将上述状态改为 failed，然后到设置页再次点击「修复数据」。\n");
    return;
  }

  // 修复：将卡住的记录设为 failed（不依赖解析结果，直接按条件 UPDATE）
  execD1(
    "UPDATE contribute_datas SET update_status = 'failed' WHERE update_status = 'updating' OR update_status = 'pending';"
  );
  execD1(
    "UPDATE github_extended_datas SET update_status = 'failed' WHERE update_status = 'updating' OR update_status = 'pending';"
  );

  log("已将卡在 updating/pending 的记录全部设为 failed。请刷新设置页后点击「修复数据」重新拉取。", "success");
  console.log("");
}

main();
