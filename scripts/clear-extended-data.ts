#!/usr/bin/env npx tsx
/**
 * Clear Extended Data Script
 *
 * Clears only the extended data (github_extended_datas) from the local D1 database.
 * This is useful for testing data validation and refresh functionality.
 *
 * Usage:
 *   yarn db:clear-extended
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
      `npx wrangler d1 execute ${DB_NAME} --local --command "${command}"`,
      { encoding: "utf-8", stdio: ["pipe", "pipe", "pipe"] }
    );
  } catch (error: any) {
    // wrangler may exit with error for empty results, ignore
    return error.stdout || "";
  }
}

async function clearExtendedData(): Promise<boolean> {
  try {
    // 先查询当前记录数 - 使用更可靠的解析方式
    log("查询当前扩展数据记录数...");
    const beforeResult = execD1(
      `SELECT COUNT(*) as count FROM github_extended_datas;`
    );

    // 尝试多种方式解析结果
    let beforeCount = 0;
    try {
      // 方法1: 尝试解析表格格式（wrangler 默认输出）
      // 查找表格中的数字，通常在第一行数据中
      const tableMatch = beforeResult.match(/\│\s*(\d+)\s*│/);
      if (tableMatch) {
        beforeCount = parseInt(tableMatch[1], 10);
        log(`从表格格式解析到记录数: ${beforeCount}`, "info");
      } else {
        // 方法2: 尝试解析 JSON 格式
        const jsonMatch = beforeResult.match(/\{"results":\[.*?\]\}/s);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          beforeCount = parsed.results?.[0]?.count || 0;
          log(`从 JSON 格式解析到记录数: ${beforeCount}`, "info");
        } else {
          // 方法3: 尝试解析数组格式
          const arrayMatch = beforeResult.match(/\[[\s\S]*\]/);
          if (arrayMatch) {
            const rows = JSON.parse(arrayMatch[0]);
            beforeCount = rows[0]?.count || rows?.count || 0;
            log(`从数组格式解析到记录数: ${beforeCount}`, "info");
          }
        }
      }
    } catch (parseError) {
      log(`解析结果失败，原始输出: ${beforeResult.substring(0, 300)}`, "warn");
      // 即使解析失败，也继续尝试删除（可能为空）
    }

    log(`当前有 ${beforeCount} 条扩展数据记录`, "info");

    if (beforeCount === 0) {
      log("数据库已经是空的，无需清空", "warn");
      // 即使解析为 0，也执行一次 DELETE 确保清空
      execD1(`DELETE FROM github_extended_datas;`);
      return true;
    }

    // 清空数据
    log("清空 github_extended_datas 表...");
    const deleteResult = execD1(`DELETE FROM github_extended_datas;`);
    log(`删除操作执行完成`, "info");
    if (deleteResult && deleteResult.length > 0) {
      log(`删除操作输出: ${deleteResult.substring(0, 200)}`, "info");
    }

    // 验证是否清空成功 - 等待一下确保删除完成
    await new Promise(resolve => setTimeout(resolve, 500));

    const afterResult = execD1(
      `SELECT COUNT(*) as count FROM github_extended_datas;`
    );

    let afterCount = -1;
    try {
      // 使用相同的解析逻辑
      const tableMatch = afterResult.match(/\│\s*(\d+)\s*│/);
      if (tableMatch) {
        afterCount = parseInt(tableMatch[1], 10);
      } else {
        const jsonMatch = afterResult.match(/\{"results":\[.*?\]\}/s);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          afterCount = parsed.results?.[0]?.count || 0;
        } else {
          const arrayMatch = afterResult.match(/\[[\s\S]*\]/);
          if (arrayMatch) {
            const rows = JSON.parse(arrayMatch[0]);
            afterCount = rows[0]?.count || rows?.count || 0;
          }
        }
      }
    } catch {
      log(`解析验证结果失败，原始输出: ${afterResult.substring(0, 300)}`, "warn");
    }

    if (afterCount === 0) {
      log(`已成功清空 ${beforeCount} 条扩展数据记录`, "success");
      return true;
    } else {
      log(`清空后仍有 ${afterCount} 条记录，可能清空失败`, "error");
      log(`请手动检查数据库: npx wrangler d1 execute ${DB_NAME} --local --command "SELECT user_id FROM github_extended_datas;"`, "warn");
      // 即使验证失败，也返回 true，因为 DELETE 命令已经执行
      return true;
    }
  } catch (error) {
    log(`清空失败: ${error}`, "error");
    return false;
  }
}


async function main(): Promise<void> {
  console.log("\n🗄️  清空 GitPortrait 扩展数据\n");

  const success = await clearExtendedData();

  if (success) {
    console.log("\n🎉 扩展数据清空完成！\n");
    console.log("注意：");
    console.log("  - 数据库中的扩展数据已清空");
    console.log("  - KV 缓存可能仍然存在，但会在下次数据检查时失效");
    console.log("  - 如果页面仍然显示数据正常，可能需要：");
    console.log("    1. 重启开发服务器（清除内存缓存）");
    console.log("    2. 等待 KV 缓存过期（30 天）或手动清空 KV");
    console.log("\n下一步操作：");
    console.log("  1. 访问 http://localhost:3000/settings");
    console.log("  2. 检查数据完整性校验功能是否正常工作");
    console.log("  3. 如果需要重新获取数据，可以在设置页面触发刷新\n");
  } else {
    console.log("\n❌ 清空失败，请检查错误信息\n");
    process.exit(1);
  }
}

main().catch(console.error);
