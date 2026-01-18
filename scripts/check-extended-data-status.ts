#!/usr/bin/env npx tsx
/**
 * Check Extended Data Status in Database
 *
 * Query and display extended data status for debugging
 */

import { execSync } from "child_process";

const DB_NAME = "github-card-db";

function execD1(command: string): string {
  try {
    return execSync(
      `npx wrangler d1 execute ${DB_NAME} --local --command "${command}" --json`,
      { encoding: "utf-8", stdio: ["pipe", "pipe", "pipe"] }
    );
  } catch (error: any) {
    return error.stdout || "";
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
  console.log("\n🔍 检查扩展数据状态\n");

  // 查询所有记录
  log("查询所有扩展数据记录...");
  const result = execD1(
    `SELECT user_id, update_status,
     recent_repositories_data IS NULL as recent_null,
     popular_repositories_data IS NULL as popular_null,
     commits_data IS NULL as commits_null,
     readme_data IS NULL as readme_null,
     tech_stack_files_data IS NULL as tech_null,
     time_stats_data IS NULL as time_null,
     CASE WHEN recent_repositories_data = '[]' THEN 1 ELSE 0 END as recent_empty,
     CASE WHEN popular_repositories_data = '[]' THEN 1 ELSE 0 END as popular_empty,
     CASE WHEN commits_data = '[]' THEN 1 ELSE 0 END as commits_empty,
     CASE WHEN readme_data = '[]' THEN 1 ELSE 0 END as readme_empty,
     CASE WHEN tech_stack_files_data = '[]' THEN 1 ELSE 0 END as tech_empty,
     CASE WHEN time_stats_data = '[]' THEN 1 ELSE 0 END as time_empty
     FROM github_extended_datas LIMIT 10;`
  );

  try {
    const jsonResult = JSON.parse(result);
    if (!jsonResult || jsonResult.length === 0 || !jsonResult[0]?.results) {
      log("没有找到扩展数据记录", "warn");
      return;
    }

    const records = jsonResult[0].results;
    log(`找到 ${records.length} 条记录`, "success");

    records.forEach((record: any, index: number) => {
      console.log(`\n📋 记录 #${index + 1}:`);
      console.log(`  user_id: ${record.user_id}`);
      console.log(`  update_status: ${record.update_status}`);
      console.log(`  字段状态:`);
      console.log(`    recent_repositories_data: ${record.recent_null ? "NULL" : record.recent_empty ? "空数组 []" : "有数据"}`);
      console.log(`    popular_repositories_data: ${record.popular_null ? "NULL" : record.popular_empty ? "空数组 []" : "有数据"}`);
      console.log(`    commits_data: ${record.commits_null ? "NULL" : record.commits_empty ? "空数组 []" : "有数据"}`);
      console.log(`    readme_data: ${record.readme_null ? "NULL" : record.readme_empty ? "空数组 []" : "有数据"}`);
      console.log(`    tech_stack_files_data: ${record.tech_null ? "NULL" : record.tech_empty ? "空数组 []" : "有数据"}`);
      console.log(`    time_stats_data: ${record.time_null ? "NULL" : record.time_empty ? "空数组 []" : "有数据"}`);
    });

    // 查询记录数
    const countResult = execD1(`SELECT COUNT(*) as count FROM github_extended_datas;`);
    const countJson = JSON.parse(countResult);
    if (countJson && countJson[0]?.results) {
      const count = countJson[0].results[0]?.count || 0;
      console.log(`\n📊 总记录数: ${count}`);
    }

  } catch (error) {
    log(`查询失败: ${error}`, "error");
    console.error(error);
  }
}

main().catch(console.error);

