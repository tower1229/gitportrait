#!/usr/bin/env npx tsx
/**
 * Debug Personality Analysis README Data
 *
 * 检查数据库中 README 数据的详细情况，用于诊断人格分析"数据不足"的问题
 */

import { execSync } from "child_process";

const DB_NAME = "github-card-db";

function execD1(command: string): any {
  try {
    const output = execSync(
      `npx wrangler d1 execute ${DB_NAME} --local --command "${command}" --json`,
      { encoding: "utf-8", stdio: ["pipe", "pipe", "pipe"] }
    );
    // 尝试解析 JSON，如果失败则返回原始输出
    try {
      return JSON.parse(output);
    } catch {
      // 如果输出不是 JSON，尝试提取 JSON 部分
      const jsonMatch = output.match(/\[[\s\S]*\]/);
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]);
      }
      throw new Error("无法解析 JSON 输出");
    }
  } catch (error: any) {
    console.error("执行 D1 命令失败:", error.message);
    return null;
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

function decodeBase64(base64: string): string | null {
  try {
    return Buffer.from(base64, "base64").toString("utf-8");
  } catch (error) {
    return null;
  }
}

async function main() {
  console.log("\n🔍 检查人格分析 README 数据\n");

  // 查询所有用户的 README 数据
  log("查询扩展数据中的 README 数据...");
  const result = execD1(
    `SELECT user_id, readme_data, readmes_count, update_status, fetched_at FROM github_extended_datas WHERE readme_data IS NOT NULL LIMIT 5;`
  );

  try {
    if (!result || !Array.isArray(result) || result.length === 0 || !result[0]?.results) {
      log("没有找到扩展数据记录", "warn");
      return;
    }

    const records = result[0].results;
    log(`找到 ${records.length} 条记录`, "success");

    records.forEach((record: any, index: number) => {
      console.log(`\n📋 记录 #${index + 1}:`);
      console.log(`  user_id: ${record.user_id}`);
      console.log(`  update_status: ${record.update_status}`);
      console.log(`  readmes_count: ${record.readmes_count}`);
      console.log(`  fetched_at: ${new Date(record.fetched_at).toLocaleString()}`);

      if (!record.readme_data) {
        log("  readme_data: NULL", "error");
        return;
      }

      try {
        const readmes = JSON.parse(record.readme_data);

        if (!Array.isArray(readmes)) {
          log(`  readme_data: 不是数组 (类型: ${typeof readmes})`, "error");
          return;
        }

        console.log(`  readme_data: 数组长度 ${readmes.length}`);

        if (readmes.length === 0) {
          log("  ⚠️ README 数组为空，无法进行人格分析", "warn");
          return;
        }

        // 分析每个 README
        let validCount = 0;
        let invalidCount = 0;
        const issues: string[] = [];

        readmes.forEach((readme: any, idx: number) => {
          console.log(`\n    README #${idx + 1}:`);
          console.log(`      仓库: ${readme.repository || "未知"}`);
          console.log(`      路径: ${readme.path || "未知"}`);
          console.log(`      大小: ${readme.size || 0} bytes`);

          if (!readme.content) {
            log(`      内容: 缺失`, "error");
            invalidCount++;
            issues.push(`README #${idx + 1}: 内容缺失`);
            return;
          }

          // 尝试解码 Base64
          const decoded = decodeBase64(readme.content);
          if (!decoded) {
            log(`      内容: Base64 解码失败`, "error");
            invalidCount++;
            issues.push(`README #${idx + 1}: Base64 解码失败`);
            return;
          }

          const contentLength = decoded.length;
          console.log(`      内容长度: ${contentLength} 字符`);

          if (contentLength < 100) {
            log(`      ⚠️ 内容长度不足 100 字符，将被过滤`, "warn");
            invalidCount++;
            issues.push(`README #${idx + 1}: 内容长度不足 (${contentLength} < 100)`);
          } else {
            log(`      ✅ 内容长度符合要求`, "success");
            validCount++;
          }

          // 显示内容预览（前 100 字符）
          if (contentLength > 0) {
            const preview = decoded.substring(0, 100).replace(/\n/g, "\\n");
            console.log(`      内容预览: ${preview}...`);
          }
        });

        console.log(`\n  📊 统计:`);
        console.log(`    总 README 数: ${readmes.length}`);
        console.log(`    有效 README 数 (长度 >= 100): ${validCount}`);
        console.log(`    无效 README 数: ${invalidCount}`);

        if (validCount === 0) {
          log(`  ❌ 没有有效的 README 数据，人格分析将返回"数据不足"`, "error");
          if (issues.length > 0) {
            console.log(`\n  问题列表:`);
            issues.forEach((issue) => console.log(`    - ${issue}`));
          }
        } else {
          log(`  ✅ 有 ${validCount} 个有效的 README，可以进行人格分析`, "success");
        }

      } catch (parseError) {
        log(`  readme_data JSON 解析失败: ${parseError}`, "error");
        console.error(parseError);
      }
    });

    // 查询记录数
    const countResult = execD1(`SELECT COUNT(*) as count FROM github_extended_datas WHERE readme_data IS NOT NULL LIMIT 1;`);
    if (countResult && countResult[0]?.results) {
      const count = countResult[0].results[0]?.count || 0;
      console.log(`\n📊 总记录数 (有 README 数据): ${count}`);
    }

  } catch (error) {
    log(`查询失败: ${error}`, "error");
    console.error(error);
  }
}

main().catch(console.error);

