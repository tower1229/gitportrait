#!/usr/bin/env npx tsx
/**
 * Debug Extended Data Validation
 *
 * Directly query database to see what data exists and test validation logic
 */

import { drizzle } from "drizzle-orm/d1";
import { githubExtendedDatas } from "../src/services/db/schema";
import { eq } from "drizzle-orm";
import { execSync } from "child_process";

const DB_NAME = "github-card-db";

// Simulate the validation logic from checkExtendedDataStatus
function checkFieldValue(fieldName: string, fieldValue: string | null): {
  isValid: boolean;
  issue?: string;
} {
  if (fieldValue === null) {
    return { isValid: false, issue: `${fieldName} 字段为 null` };
  }
  if (fieldValue.trim() === "") {
    return { isValid: false, issue: `${fieldName} 字段为空字符串` };
  }
  try {
    const parsed = JSON.parse(fieldValue);
    // 检查是否为空数组或空对象
    if (Array.isArray(parsed) && parsed.length === 0) {
      return { isValid: false, issue: `${fieldName} 字段为空数组` };
    }
    if (typeof parsed === "object" && parsed !== null && Object.keys(parsed).length === 0) {
      return { isValid: false, issue: `${fieldName} 字段为空对象` };
    }
    return { isValid: true };
  } catch (error) {
    return {
      isValid: false,
      issue: `${fieldName} 字段 JSON 格式错误: ${error instanceof Error ? error.message : String(error)}`
    };
  }
}

async function main() {
  console.log("\n🔍 调试扩展数据校验逻辑\n");

  // Get user ID from command line argument or use first user
  const userId = process.argv[2];
  if (!userId) {
    console.log("⚠️  请提供用户 ID 作为参数");
    console.log("用法: npx tsx scripts/debug-extended-data-validation.ts <userId>");
    console.log("\n或者查询所有用户的数据...\n");
  }

  try {
    // Query database using wrangler
    let query: string;
    if (userId) {
      query = `SELECT * FROM github_extended_datas WHERE user_id = '${userId}' LIMIT 1;`;
    } else {
      query = `SELECT user_id, update_status,
               recent_repositories_data IS NULL as recent_null,
               recent_repositories_data = '[]' as recent_empty_array,
               popular_repositories_data IS NULL as popular_null,
               popular_repositories_data = '[]' as popular_empty_array,
               commits_data IS NULL as commits_null,
               commits_data = '[]' as commits_empty_array,
               readme_data IS NULL as readme_null,
               readme_data = '[]' as readme_empty_array,
               tech_stack_files_data IS NULL as tech_null,
               tech_stack_files_data = '[]' as tech_empty_array,
               time_stats_data IS NULL as time_null,
               time_stats_data = '[]' as time_empty_array
               FROM github_extended_datas LIMIT 10;`;
    }

    const result = execSync(
      `npx wrangler d1 execute ${DB_NAME} --local --command "${query}" --json`,
      { encoding: "utf-8", stdio: ["pipe", "pipe", "pipe"] }
    );

    const jsonResult = JSON.parse(result);

    if (!jsonResult || jsonResult.length === 0 || !jsonResult[0]?.results) {
      console.log("✅ 数据库中没有扩展数据记录");
      return;
    }

    const records = jsonResult[0].results;
    console.log(`📊 找到 ${records.length} 条记录\n`);

    records.forEach((record: any, index: number) => {
      console.log(`\n${"=".repeat(60)}`);
      console.log(`记录 #${index + 1}`);
      console.log(`${"=".repeat(60)}`);

      if (userId) {
        // Full record details
        console.log(`用户 ID: ${record.user_id}`);
        console.log(`更新状态: ${record.update_status}`);
        console.log(`\n字段详情:`);

        const fields = [
          { name: "recentRepositoriesData", value: record.recent_repositories_data },
          { name: "popularRepositoriesData", value: record.popular_repositories_data },
          { name: "commitsData", value: record.commits_data },
          { name: "readmeData", value: record.readme_data },
          { name: "techStackFilesData", value: record.tech_stack_files_data },
          { name: "timeStatsData", value: record.time_stats_data },
        ];

        const issues: string[] = [];
        fields.forEach(({ name, value }) => {
          const check = checkFieldValue(name, value);
          const status = check.isValid ? "✅ 有效" : "❌ 无效";
          const preview = value ? (value.length > 50 ? value.substring(0, 50) + "..." : value) : "null";
          console.log(`  ${name}: ${status}`);
          console.log(`    值: ${preview}`);
          if (!check.isValid && check.issue) {
            issues.push(check.issue);
            console.log(`    问题: ${check.issue}`);
          }
        });

        console.log(`\n校验结果:`);
        console.log(`  问题数量: ${issues.length}`);
        console.log(`  有效: ${record.update_status === "completed" && issues.length === 0 ? "✅ 是" : "❌ 否"}`);
        if (issues.length > 0) {
          console.log(`  问题列表:`);
          issues.forEach(issue => console.log(`    - ${issue}`));
        }
      } else {
        // Summary view
        console.log(`用户 ID: ${record.user_id}`);
        console.log(`更新状态: ${record.update_status}`);
        console.log(`字段状态:`);
        console.log(`  recent_repositories_data: ${record.recent_null ? "NULL" : record.recent_empty_array ? "空数组 []" : "有数据"}`);
        console.log(`  popular_repositories_data: ${record.popular_null ? "NULL" : record.popular_empty_array ? "空数组 []" : "有数据"}`);
        console.log(`  commits_data: ${record.commits_null ? "NULL" : record.commits_empty_array ? "空数组 []" : "有数据"}`);
        console.log(`  readme_data: ${record.readme_null ? "NULL" : record.readme_empty_array ? "空数组 []" : "有数据"}`);
        console.log(`  tech_stack_files_data: ${record.tech_null ? "NULL" : record.tech_empty_array ? "空数组 []" : "有数据"}`);
        console.log(`  time_stats_data: ${record.time_null ? "NULL" : record.time_empty_array ? "空数组 []" : "有数据"}`);
      }
    });

  } catch (error) {
    console.error("❌ 查询失败:", error);
    if (error instanceof Error) {
      console.error("错误信息:", error.message);
      console.error("错误堆栈:", error.stack);
    }
  }
}

main().catch(console.error);

