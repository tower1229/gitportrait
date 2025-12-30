#!/usr/bin/env npx tsx
/**
 * Cleanup Orphaned Portrait Images Script
 *
 * 清理 R2 中孤立的 AI 肖像图片文件（数据库中不存在对应记录的文件）
 *
 * Usage (Local):
 *   npx tsx scripts/cleanup-portrait-images.ts
 *
 * Usage (Production):
 *   npx tsx scripts/cleanup-portrait-images.ts --remote
 *
 * Environment Variables:
 *   APP_URL - 应用 URL（默认从 wrangler.jsonc 读取）
 *   REFRESH_CACHE_TOKEN - 管理令牌（用于认证）
 */

import { execSync } from "child_process";
import { readFileSync } from "fs";
import { join } from "path";

interface CleanupResult {
  scanned: number;
  orphaned: number;
  deleted: number;
  failed: number;
  freedSpace: number;
  duration: number;
  processedAt: string;
  errors: string[];
  hasMore: boolean;
  nextCursor?: string;
}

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
  const colors = {
    info: "\x1b[36m", // cyan
    success: "\x1b[32m", // green
    warn: "\x1b[33m", // yellow
    error: "\x1b[31m", // red
    reset: "\x1b[0m",
  };
  console.log(
    `${colors[type]}${icons[type]} ${message}${colors.reset}`
  );
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(2)} ${sizes[i]}`;
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

function getAppUrl(remote: boolean): string {
  // 优先使用环境变量
  if (process.env.APP_URL) {
    return process.env.APP_URL;
  }

  // 尝试从 wrangler.jsonc 读取
  try {
    const wranglerPath = join(process.cwd(), "wrangler.jsonc");
    const wranglerContent = readFileSync(wranglerPath, "utf-8");
    const urlMatch = wranglerContent.match(/"APP_URL":\s*"([^"]+)"/);
    if (urlMatch) {
      return urlMatch[1];
    }
  } catch (error) {
    // Ignore file read errors
  }

  // 默认值
  if (remote) {
    return "https://gitportrait.refined-x.workers.dev";
  } else {
    return "http://localhost:8787";
  }
}

function getRefreshToken(): string | null {
  // 优先使用环境变量
  if (process.env.REFRESH_CACHE_TOKEN) {
    return process.env.REFRESH_CACHE_TOKEN;
  }

  // 尝试从 .dev.vars 读取
  try {
    const devVarsPath = join(process.cwd(), ".dev.vars");
    const devVarsContent = readFileSync(devVarsPath, "utf-8");
    const tokenMatch = devVarsContent.match(/REFRESH_CACHE_TOKEN\s*=\s*([^\s]+)/);
    if (tokenMatch) {
      return tokenMatch[1].replace(/['"]/g, "");
    }
  } catch (error) {
    // Ignore file read errors
  }

  return null;
}

async function callCleanupAPI(
  appUrl: string,
  refreshToken: string | null,
  cursor?: string,
  maxScanPerRun?: number,
  batchDeleteSize?: number
): Promise<CleanupResult> {
  const url = `${appUrl}/api/ai/portrait/admin`;
  const body: any = {
    action: "cleanup",
  };

  if (refreshToken) {
    body.refreshToken = refreshToken;
  }

  if (cursor) {
    body.cursor = cursor;
  }

  if (maxScanPerRun) {
    body.maxScanPerRun = maxScanPerRun;
  }

  if (batchDeleteSize) {
    body.batchDeleteSize = batchDeleteSize;
  }

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `API request failed: ${response.status} ${response.statusText}\n${errorText}`
    );
  }

  const data = await response.json();

  if (!data.success) {
    throw new Error(data.error || "Cleanup failed");
  }

  return data.result;
}

async function cleanupWithPagination(
  appUrl: string,
  refreshToken: string | null,
  maxScanPerRun?: number,
  batchDeleteSize?: number
): Promise<{
  totalScanned: number;
  totalOrphaned: number;
  totalDeleted: number;
  totalFailed: number;
  totalFreedSpace: number;
  totalDuration: number;
  rounds: number;
}> {
  let cursor: string | undefined;
  let round = 0;
  const totals = {
    totalScanned: 0,
    totalOrphaned: 0,
    totalDeleted: 0,
    totalFailed: 0,
    totalFreedSpace: 0,
    totalDuration: 0,
    rounds: 0,
  };

  do {
    round++;
    log(`\n执行第 ${round} 轮清理${cursor ? ` (继续上次扫描)` : ""}...`, "info");

    const result = await callCleanupAPI(
      appUrl,
      refreshToken,
      cursor,
      maxScanPerRun,
      batchDeleteSize
    );

    totals.totalScanned += result.scanned;
    totals.totalOrphaned += result.orphaned;
    totals.totalDeleted += result.deleted;
    totals.totalFailed += result.failed;
    totals.totalFreedSpace += result.freedSpace;
    totals.totalDuration += result.duration;
    totals.rounds = round;

    // 显示本轮结果
    console.log("\n📊 本轮结果:");
    console.log(`   扫描文件: ${result.scanned}`);
    console.log(`   孤立文件: ${result.orphaned}`);
    console.log(`   成功删除: ${result.deleted}`);
    console.log(`   删除失败: ${result.failed}`);
    console.log(`   释放空间: ${formatBytes(result.freedSpace)}`);
    console.log(`   处理时间: ${formatDuration(result.duration)}`);

    if (result.errors.length > 0) {
      log(`   错误: ${result.errors.length} 个`, "warn");
      result.errors.forEach((error) => {
        console.log(`     - ${error}`);
      });
    }

    // 检查是否还有更多文件
    if (result.hasMore && result.nextCursor) {
      cursor = result.nextCursor;
      log(`还有更多文件需要处理，继续下一轮...`, "info");
      // 短暂延迟，避免过快请求
      await new Promise((resolve) => setTimeout(resolve, 1000));
    } else {
      cursor = undefined;
    }
  } while (cursor);

  return totals;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const remote = args.includes("--remote");
  const maxScanPerRunIndex = args.indexOf("--max-scan");
  const maxScanPerRun =
    maxScanPerRunIndex >= 0 && args[maxScanPerRunIndex + 1]
      ? parseInt(args[maxScanPerRunIndex + 1], 10)
      : undefined;
  const batchDeleteSizeIndex = args.indexOf("--batch-size");
  const batchDeleteSize =
    batchDeleteSizeIndex >= 0 && args[batchDeleteSizeIndex + 1]
      ? parseInt(args[batchDeleteSizeIndex + 1], 10)
      : undefined;

  if (remote) {
    console.log("\n🧹 GitPortrait R2 图片清理 (生产环境)\n");
    log("⚠️  WARNING: Operating on PRODUCTION environment!", "warn");
  } else {
    console.log("\n🧹 GitPortrait R2 图片清理 (本地环境)\n");
  }

  const appUrl = getAppUrl(remote);
  const refreshToken = getRefreshToken();

  console.log(`\n📋 配置信息:`);
  console.log(`   环境: ${remote ? "生产环境" : "本地环境"}`);
  console.log(`   API URL: ${appUrl}`);
  console.log(`   认证令牌: ${refreshToken ? "已配置 ✅" : "未配置 ⚠️"}`);

  if (maxScanPerRun) {
    console.log(`   每次扫描: ${maxScanPerRun} 个文件`);
  }
  if (batchDeleteSize) {
    console.log(`   批量删除: ${batchDeleteSize} 个文件`);
  }

  if (remote && !refreshToken) {
    log(
      "⚠️  生产环境操作需要 REFRESH_CACHE_TOKEN，请设置环境变量或添加到 .dev.vars",
      "warn"
    );
    console.log("\n设置方法:");
    console.log("  1. 环境变量: export REFRESH_CACHE_TOKEN=your-token");
    console.log("  2. .dev.vars 文件: REFRESH_CACHE_TOKEN=your-token");
    console.log("  3. 命令行参数: 暂不支持，请使用环境变量\n");
    process.exit(1);
  }

  if (remote) {
    log("⚠️  这将在生产环境中删除孤立的 R2 文件。3 秒后继续...", "warn");
    // Give user time to cancel (Ctrl+C)
    try {
      await new Promise((resolve) => setTimeout(resolve, 3000));
    } catch {
      // Ignore
    }
  }

  try {
    // 先检查 API 是否可用
    log("检查 API 可用性...", "info");
    const statsUrl = `${appUrl}/api/ai/portrait/admin`;
    const statsResponse = await fetch(statsUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ action: "stats" }),
    });

    if (!statsResponse.ok) {
      throw new Error(`API 不可用: ${statsResponse.status}`);
    }

    const statsData = await statsResponse.json();
    if (!statsData.success || !statsData.stats.r2Available) {
      throw new Error("R2 存储不可用");
    }

    log("API 可用，R2 存储已配置", "success");

    // 执行清理
    const totals = await cleanupWithPagination(
      appUrl,
      refreshToken,
      maxScanPerRun,
      batchDeleteSize
    );

    // 显示总结
    console.log("\n" + "=".repeat(60));
    console.log("📊 清理总结");
    console.log("=".repeat(60));
    console.log(`   执行轮数: ${totals.rounds}`);
    console.log(`   总扫描数: ${totals.totalScanned}`);
    console.log(`   总孤立数: ${totals.totalOrphaned}`);
    console.log(`   总删除数: ${totals.totalDeleted}`);
    console.log(`   总失败数: ${totals.totalFailed}`);
    console.log(`   总释放空间: ${formatBytes(totals.totalFreedSpace)}`);
    console.log(`   总处理时间: ${formatDuration(totals.totalDuration)}`);
    console.log("=".repeat(60));

    if (totals.totalDeleted > 0) {
      log(
        `成功清理 ${totals.totalDeleted} 个孤立文件，释放 ${formatBytes(totals.totalFreedSpace)} 存储空间`,
        "success"
      );
    } else if (totals.totalOrphaned === 0) {
      log("未发现孤立文件，R2 存储状态良好", "success");
    } else {
      log(
        `发现 ${totals.totalOrphaned} 个孤立文件，但删除失败 ${totals.totalFailed} 个`,
        "warn"
      );
    }

    console.log();
  } catch (error) {
    log(`清理失败: ${error instanceof Error ? error.message : String(error)}`, "error");
    console.log("\n故障排查:");
    console.log("  1. 检查网络连接");
    console.log("  2. 检查 API URL 是否正确");
    console.log("  3. 检查 REFRESH_CACHE_TOKEN 是否正确");
    console.log("  4. 检查 Worker 是否正常运行");
    console.log("  5. 查看 Worker 日志获取详细错误信息\n");
    process.exit(1);
  }
}

main().catch((error) => {
  log(`意外错误: ${error}`, "error");
  process.exit(1);
});

