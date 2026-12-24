#!/usr/bin/env npx tsx
/**
 * 检查增强指标分析项的数据
 *
 * 用于排查 busiest_day, total_commit_output, weekly_commit_trend, monthly_commit_stats
 * 等新增分析项未显示的问题
 */

import { execSync } from "child_process";

const DB_NAME = "github-card-db";
// 需要检查的用户ID（从环境变量或命令行参数获取）
const USER_ID = process.env.USER_ID || "";

if (!USER_ID) {
  console.error("请设置 USER_ID 环境变量");
  console.log("用法: USER_ID=xxx yarn tsx scripts/check-enhanced-metrics-analysis.ts");
  process.exit(1);
}

function execD1(command: string): any {
  try {
    const output = execSync(
      `npx wrangler d1 execute ${DB_NAME} --local --command "${command}" --json`,
      { encoding: "utf-8", stdio: ["pipe", "pipe", "pipe"] }
    );
    const parsed = JSON.parse(output);
    return parsed[0]?.results || [];
  } catch (error: any) {
    console.error("执行 SQL 失败:", error.message);
    return [];
  }
}

function log(message: string, type: "info" | "success" | "warn" | "error" = "info") {
  const icons = {
    info: "ℹ️",
    success: "✅",
    warn: "⚠️",
    error: "❌",
  };
  console.log(`${icons[type]} ${message}`);
}

async function main() {
  log(`检查用户 ${USER_ID} 的增强指标分析项数据...`, "info");
  console.log("");

  // 1. 检查最新的分析记录
  log("1. 检查最新的分析记录", "info");
  const analyses = execD1(
    `SELECT id, status, stage, analysis_data_version, created_at, updated_at
     FROM ai_analyses
     WHERE user_id = '${USER_ID}'
     ORDER BY created_at DESC
     LIMIT 1;`
  );

  if (analyses.length === 0) {
    log("未找到分析记录", "error");
    return;
  }

  const analysis = analyses[0];
  log(`找到分析记录 (ID: ${analysis.id})`, "success");
  console.log(`  状态: ${analysis.status}`);
  console.log(`  阶段: ${analysis.stage}`);
  console.log(`  数据版本: ${analysis.analysis_data_version || "N/A"}`);
  console.log(`  创建时间: ${new Date(analysis.created_at).toLocaleString()}`);
  console.log("");

  // 2. 检查 analyzer_output 中的增强指标分析项
  log("2. 检查 analyzer_output 中的增强指标分析项", "info");
  const analyzerOutputResult = execD1(
    `SELECT analyzer_output FROM ai_analyses WHERE id = '${analysis.id}';`
  );

  if (analyzerOutputResult.length === 0 || !analyzerOutputResult[0].analyzer_output) {
    log("analyzer_output 为空", "error");
    return;
  }

  let analyzerOutput: any[];
  try {
    analyzerOutput = JSON.parse(analyzerOutputResult[0].analyzer_output);
  } catch (error) {
    log(`解析 analyzer_output 失败: ${error}`, "error");
    return;
  }

  console.log(`  总分析项数量: ${analyzerOutput.length}`);
  console.log("");

  // 检查每个增强指标分析项
  const enhancedMetrics = [
    "busiest_day",
    "total_commit_output",
    "weekly_commit_trend",
    "monthly_commit_stats",
    "max_consecutive_days",
    "top_repositories",
    "longest_break",
  ];

  log("3. 检查增强指标分析项", "info");
  for (const metricName of enhancedMetrics) {
    const item = analyzerOutput.find((item) => item.name === metricName);
    if (!item) {
      log(`  ❌ ${metricName}: 未找到`, "error");
    } else {
      const value = item.value;
      if (value === "requires_time_stats") {
        log(`  ⚠️  ${metricName}: requires_time_stats (需要 timeStats 数据)`, "warn");
      } else if (value === "insufficient_data") {
        log(`  ⚠️  ${metricName}: insufficient_data (数据不足)`, "warn");
      } else {
        try {
          // 尝试解析 JSON 值
          const parsed = JSON.parse(value);
          if (typeof parsed === "object") {
            log(`  ✅ ${metricName}: 有数据`, "success");
            console.log(`     值: ${JSON.stringify(parsed).substring(0, 100)}...`);
          } else {
            log(`  ✅ ${metricName}: ${value}`, "success");
          }
        } catch {
          log(`  ✅ ${metricName}: ${value}`, "success");
        }
      }
    }
  }
  console.log("");

  // 4. 检查 extendedData 中的 timeStats 数据
  log("4. 检查 extendedData 中的 timeStats 数据", "info");
  const dataVersion = analysis.analysis_data_version;

  if (dataVersion) {
    console.log(`  数据版本: ${dataVersion}`);

    // 查询对应的 github_extended_datas 记录
    const extendedDataRecords = execD1(
      `SELECT time_stats_data
       FROM github_extended_datas
       WHERE user_id = '${USER_ID}'
       ORDER BY updated_at DESC
       LIMIT 1;`
    );

    if (extendedDataRecords.length > 0) {
      const record = extendedDataRecords[0];
      const timeStatsData = record.time_stats_data;

      if (!timeStatsData) {
        log("  timeStats_data 为 NULL", "warn");
      } else if (timeStatsData === "[]") {
        log("  timeStats_data 为空数组", "warn");
      } else {
        try {
          const timeStats = JSON.parse(timeStatsData);
          if (Array.isArray(timeStats)) {
            console.log(`  timeStats 仓库数量: ${timeStats.length}`);
            if (timeStats.length > 0) {
              const firstRepo = timeStats[0];
              console.log(`  第一个仓库字段: ${Object.keys(firstRepo).join(", ")}`);
              if (firstRepo.contributors) {
                console.log(`  contributors 数量: ${Array.isArray(firstRepo.contributors) ? firstRepo.contributors.length : "N/A"}`);
                if (Array.isArray(firstRepo.contributors) && firstRepo.contributors.length > 0) {
                  const firstContributor = firstRepo.contributors[0];
                  console.log(`  contributors[0] 字段: ${Object.keys(firstContributor).join(", ")}`);
                  if (firstContributor.weeks) {
                    console.log(`  weeks 数量: ${Array.isArray(firstContributor.weeks) ? firstContributor.weeks.length : "N/A"}`);
                  }
                }
              }
              if (firstRepo.commitActivity) {
                console.log(`  commitActivity 数量: ${Array.isArray(firstRepo.commitActivity) ? firstRepo.commitActivity.length : "N/A"}`);
              }
            }
          } else {
            log(`  timeStats 不是数组: ${typeof timeStats}`, "warn");
          }
        } catch (error: any) {
          log(`  解析 timeStats_data 失败: ${error.message}`, "error");
        }
      }
    } else {
      log("  未找到 github_extended_datas 记录", "warn");
    }
  } else {
    log("  数据版本标签为空", "warn");
  }
  console.log("");

  // 5. 检查是否需要重新生成分析
  const missingMetrics = enhancedMetrics.filter((metric) => {
    const item = analyzerOutput.find((item) => item.name === metric);
    return !item || item.value === "requires_time_stats" || item.value === "insufficient_data";
  });

  if (missingMetrics.length > 0) {
    log("5. 建议", "info");
    console.log(`  以下分析项缺失或需要 timeStats 数据: ${missingMetrics.join(", ")}`);
    console.log("  建议:");
    console.log("  1. 如果 timeStats 数据已获取，请重新生成 AI 分析");
    console.log("  2. 如果 timeStats 数据未获取，请在设置页面手动刷新 timeStats 数据");
  } else {
    log("5. 所有增强指标分析项都有数据", "success");
  }
}

main().catch((error) => {
  console.error("执行失败:", error);
  process.exit(1);
});

