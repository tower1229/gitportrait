#!/usr/bin/env npx tsx
/**
 * Debug Project Type Analysis
 *
 * 调试 project type 分析问题
 */

import { execSync } from "child_process";

const DB_NAME = "github-card-db";
const USER_ID = "QBwrlQdT51SvdsF38DqqY9Vu3EHOEaIQ";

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
  log(`调试用户 ${USER_ID} 的 project type 分析问题...`, "info");
  console.log("");

  // 1. 检查最新的分析记录
  log("1. 检查最新的分析记录", "info");
  const analyses = execD1(`SELECT id, status, stage, analysis_data_version, created_at, updated_at, insight_text, portrait_text FROM ai_analyses WHERE user_id = '${USER_ID}' ORDER BY created_at DESC LIMIT 1;`);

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

  // 2. 检查 analyzer_output 中的 project_type
  log("2. 检查 analyzer_output 中的 project_type", "info");
  const analyzerOutput = execD1(`SELECT analyzer_output FROM ai_analyses WHERE id = '${analysis.id}';`);

  if (analyzerOutput.length > 0 && analyzerOutput[0].analyzer_output) {
    try {
      const analyzerData = JSON.parse(analyzerOutput[0].analyzer_output);
      const projectTypeItem = analyzerData.find((item: any) => item.name === "project_type");

      if (projectTypeItem) {
        log(`找到 project_type 项`, "success");
        console.log(`  值: ${projectTypeItem.value}`);
        console.log(`  使用 LLM: ${projectTypeItem.usedLLM || false}`);
        console.log(`  元数据:`, JSON.stringify(projectTypeItem.metadata || {}, null, 2));

        // 尝试解析值
        try {
          const parsed = JSON.parse(projectTypeItem.value);
          if (Array.isArray(parsed)) {
            if (parsed.length === 0) {
              log("⚠️ project_type 值为空数组", "warn");
            } else {
              log(`✅ project_type 包含 ${parsed.length} 个类型: ${parsed.join(", ")}`, "success");
            }
          } else {
            log(`⚠️ project_type 值不是数组: ${typeof parsed}`, "warn");
          }
        } catch {
          log(`⚠️ project_type 值无法解析为 JSON: ${projectTypeItem.value}`, "warn");
        }
      } else {
        log("❌ 未找到 project_type 项", "error");
        console.log("  可用的项:", analyzerData.map((item: any) => item.name).join(", "));
      }
    } catch (error: any) {
      log(`解析 analyzer_output 失败: ${error.message}`, "error");
    }
  } else {
    log("analyzer_output 为空", "warn");
    console.log("  这可能是问题的根源！analyzer_output 没有被正确保存到数据库。");
  }
  console.log("");

  // 3. 检查 extended 数据中的 techStackFiles
  log("3. 检查 extended 数据中的 techStackFiles", "info");
  const extendedData = execD1(`SELECT tech_stack_files_count, tech_stack_files_data FROM github_extended_datas WHERE user_id = '${USER_ID}';`);

  if (extendedData.length > 0) {
    const data = extendedData[0];
    log(`techStackFiles 数量: ${data.tech_stack_files_count}`, "success");

    if (data.tech_stack_files_data) {
      try {
        const files = JSON.parse(data.tech_stack_files_data);
        if (Array.isArray(files) && files.length > 0) {
          log(`✅ techStackFiles 数据正常，包含 ${files.length} 个文件`, "success");

          // 统计仓库
          const repos = new Set(files.map((f: any) => f.repository));
          console.log(`  涉及仓库数: ${repos.size}`);
        } else {
          log("⚠️ techStackFiles 数据为空或格式错误", "warn");
        }
      } catch (error: any) {
        log(`解析 techStackFiles 失败: ${error.message}`, "error");
      }
    } else {
      log("⚠️ techStackFiles 数据为空", "warn");
    }
  } else {
    log("未找到 extended 数据", "error");
  }
  console.log("");

  // 4. 总结
  log("4. 问题诊断", "info");
  console.log("可能的原因：");
  console.log("  1. repositoryResults 计算失败（检查日志）");
  console.log("  2. getProjectType 返回空数组（信号不足或映射配置问题）");
  console.log("  3. computationService 未正确注入");
  console.log("  4. extendedData.techStackFiles 为空或格式错误");
  console.log("");
}

main().catch(console.error);

