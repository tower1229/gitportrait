#!/usr/bin/env npx tsx
/**
 * Check User Data Script
 *
 * 检查指定用户的数据库数据，排查数据分析问题
 *
 * Usage:
 *   npx tsx scripts/check-user-data.ts <userId>
 */

import { execSync } from "child_process";
import { readFileSync } from "fs";
import { resolve } from "path";

// 从 wrangler.jsonc 读取数据库名称
function getDbName(): string {
  try {
    const wranglerPath = resolve(process.cwd(), "wrangler.jsonc");
    const wranglerContent = readFileSync(wranglerPath, "utf-8");
    const match = wranglerContent.match(/"database_name":\s*"([^"]+)"/);
    if (match) {
      return match[1];
    }
  } catch (error) {
    console.warn("Failed to read wrangler.jsonc, using default DB name");
  }
  return "github-card-db"; // 默认值
}

const DB_NAME = getDbName();
const USER_ID = process.argv[2] || "ZqDSuOFGpHi9KO4WKHVfpC7YQZew92EL";

function execD1(command: string): string {
  try {
    return execSync(
      `npx wrangler d1 execute ${DB_NAME} --local --command "${command}"`,
      { encoding: "utf-8", stdio: ["pipe", "pipe", "pipe"] }
    );
  } catch (error: any) {
    return error.stdout || error.stderr || "";
  }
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
  console.log(`${icons[type]} ${message}`);
}

async function main() {
  console.log("\n🔍 GitPortrait - 用户数据检查工具\n");
  console.log(`用户 ID: ${USER_ID}\n`);

  // 1. 检查用户基本信息
  log("1. 检查用户基本信息...", "info");
  const userResult = execD1(
    `SELECT id, username, github_id, email, created_at FROM users WHERE id = '${USER_ID}'`
  );
  console.log(userResult);
  console.log("");

  // 2. 检查贡献数据
  log("2. 检查贡献数据 (contribute_datas)...", "info");
  const contributeResult = execD1(
    `SELECT user_id, login, commits, pull_requests, issues, reviews, data_version, update_status FROM contribute_datas WHERE user_id = '${USER_ID}'`
  );
  console.log(contributeResult);
  console.log("");

  // 3. 检查扩展数据
  log("3. 检查扩展数据 (github_extended_datas)...", "info");
  const extendedResult = execD1(
    `SELECT
      user_id,
      repositories_count,
      commits_count,
      time_stats_count,
      update_status,
      fetched_at,
      expires_at
    FROM github_extended_datas
    WHERE user_id = '${USER_ID}'`
  );
  console.log(extendedResult);
  console.log("");

  // 4. 检查 timeStats 数据（JSON）
  log("4. 检查 timeStats 数据内容...", "info");
  const timeStatsResult = execD1(
    `SELECT
      user_id,
      time_stats_data,
      time_stats_count,
      time_stats_sync_state
    FROM github_extended_datas
    WHERE user_id = '${USER_ID}'`
  );
  console.log(timeStatsResult);
  console.log("");

  // 5. 检查 commits 数据
  log("5. 检查 commits 数据...", "info");
  const commitsDataResult = execD1(
    `SELECT
      user_id,
      commits_data,
      commits_count
    FROM github_extended_datas
    WHERE user_id = '${USER_ID}'`
  );
  console.log(commitsDataResult);
  console.log("");

  // 6. 检查用户设置（语言偏好）
  log("6. 检查用户设置（语言偏好）...", "info");
  const settingsResult = execD1(
    `SELECT user_id, locale FROM user_settings WHERE user_id = '${USER_ID}'`
  );
  console.log(settingsResult);
  console.log("");

  // 7. 检查 AI 分析结果
  log("7. 检查 AI 分析结果...", "info");
  const aiAnalysisResult = execD1(
    `SELECT
      id,
      user_id,
      status,
      stage,
      analyzer_output,
      insight_text,
      portrait_text,
      writer_text,
      final_text,
      analysis_data_version,
      created_at,
      updated_at
    FROM ai_analyses
    WHERE user_id = '${USER_ID}'
    ORDER BY created_at DESC
    LIMIT 1`
  );
  console.log(aiAnalysisResult);
  console.log("");

  // 8. 解析并显示 timeStats 数据详情
  log("8. 解析 timeStats 数据详情...", "info");
  try {
    const timeStatsJson = execD1(
      `SELECT time_stats_data FROM github_extended_datas WHERE user_id = '${USER_ID}'`
    );

    // 尝试从输出中提取 JSON
    const jsonMatch = timeStatsJson.match(/\{.*\}|\[.*\]/s);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      console.log(
        `timeStats 数组长度: ${Array.isArray(parsed) ? parsed.length : "N/A"}`
      );
      if (Array.isArray(parsed) && parsed.length > 0) {
        console.log("\n第一个仓库的 timeStats 结构:");
        console.log(JSON.stringify(parsed[0], null, 2));

        // 检查是否有 commitActivity 数据
        if (parsed[0]?.commitActivity) {
          console.log("\ncommitActivity 数据:");
          console.log(JSON.stringify(parsed[0].commitActivity, null, 2));
        }

        // 检查是否有 punchCard 数据
        if (parsed[0]?.punchCard) {
          console.log("\npunchCard 数据:");
          console.log(JSON.stringify(parsed[0].punchCard, null, 2));
        }
      }
    } else {
      log("无法从输出中提取 JSON 数据", "warn");
    }
  } catch (error) {
    log(`解析 timeStats 数据失败: ${error}`, "error");
  }
  console.log("");

  // 9. 解析并显示 commits 数据详情
  log("9. 解析 commits 数据详情...", "info");
  try {
    const commitsJson = execD1(
      `SELECT commits_data FROM github_extended_datas WHERE user_id = '${USER_ID}'`
    );

    const jsonMatch = commitsJson.match(/\{.*\}|\[.*\]/s);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      console.log(
        `commits 数组长度: ${Array.isArray(parsed) ? parsed.length : "N/A"}`
      );
      if (Array.isArray(parsed) && parsed.length > 0) {
        console.log("\n第一个 commit 的结构:");
        console.log(JSON.stringify(parsed[0], null, 2));

        // 检查是否有 stats 数据（代码总量）
        if (parsed[0]?.stats) {
          console.log("\n第一个 commit 的 stats (代码总量):");
          console.log(JSON.stringify(parsed[0].stats, null, 2));
        }
      }
    } else {
      log("无法从输出中提取 JSON 数据", "warn");
    }
  } catch (error) {
    log(`解析 commits 数据失败: ${error}`, "error");
  }
  console.log("");

  console.log("\n✅ 数据检查完成！\n");
}

main().catch(console.error);
