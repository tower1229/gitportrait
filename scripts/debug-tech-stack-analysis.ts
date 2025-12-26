#!/usr/bin/env npx tsx
/**
 * Debug Tech Stack Analysis
 *
 * 调试 Tech Stack 分析流程
 */

import { execSync } from "child_process";
import { ArchitectureRuleEngine } from "../src/services/github/architecture/rule-engine";
import type { ParsedTechStackFile } from "../src/services/github/architecture/tech-stack-parser";

const DB_NAME = "github-card-db";
const userId = "LLAigTAlP6Y5N3slLD1GU6jM1WL3oW8b";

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

function decodeBase64(base64: string): string {
  try {
    return Buffer.from(base64, "base64").toString("utf-8");
  } catch (error) {
    return "";
  }
}

interface TechStackFileData {
  repository: string;
  name: string;
  fileType: string;
  content: string;
}

async function main() {
  console.log(`\n🔍 调试 Tech Stack 分析流程\n`);

  // 1. 从数据库获取 techStackFiles
  log(`步骤 1: 从数据库获取技术栈文件...`);
  const result = execD1(
    `SELECT tech_stack_files_data FROM github_extended_datas WHERE user_id = '${userId}';`
  );

  let techStackFiles: TechStackFileData[] = [];
  try {
    const jsonResult = JSON.parse(result);
    if (!jsonResult || jsonResult.length === 0 || !jsonResult[0]?.results) {
      log("没有找到扩展数据记录", "warn");
      return;
    }

    const record = jsonResult[0].results[0];
    if (!record.tech_stack_files_data || record.tech_stack_files_data === "null") {
      log("技术栈文件数据为空", "warn");
      return;
    }

    techStackFiles = JSON.parse(record.tech_stack_files_data);
    log(`找到 ${techStackFiles.length} 个技术栈文件`, "success");
  } catch (error) {
    log(`查询失败: ${error}`, "error");
    return;
  }

  // 2. 按仓库分组
  log(`\n步骤 2: 按仓库分组技术栈文件...`);
  const repoFilesMap = new Map<string, TechStackFileData[]>();
  for (const file of techStackFiles) {
    const files = repoFilesMap.get(file.repository) || [];
    files.push(file);
    repoFilesMap.set(file.repository, files);
  }
  log(`找到 ${repoFilesMap.size} 个仓库`, "success");

  // 3. 解析 package.json 并构建 parsedFiles
  log(`\n步骤 3: 解析技术栈文件...`);
  const ruleEngine = new ArchitectureRuleEngine();
  const repositoryResults = new Map<string, any>();

  for (const [repoName, files] of repoFilesMap.entries()) {
    const parsedFiles: ParsedTechStackFile[] = [];

    for (const file of files) {
      if (file.fileType === "package.json") {
        try {
          const content = decodeBase64(file.content);
          const pkg = JSON.parse(content);

          parsedFiles.push({
            fileType: "package.json",
            repository: repoName,
            dependencies: Object.keys(pkg.dependencies || {}),
            devDependencies: Object.keys(pkg.devDependencies || {}),
            scripts: Object.keys(pkg.scripts || {}),
            filePaths: ["package.json"],
          });
        } catch (error) {
          console.warn(`解析 ${repoName}/${file.name} 失败:`, error);
        }
      }
    }

    if (parsedFiles.length > 0) {
      const result = ruleEngine.analyzeRepository(repoName, parsedFiles);
      repositoryResults.set(repoName, result);
    }
  }

  log(`分析了 ${repositoryResults.size} 个仓库`, "success");

  // 4. 信号聚合
  log(`\n步骤 4: 信号聚合...`);
  const signalMap = new Map<string, { count: number; totalScore: number }>();

  for (const [repoName, result] of repositoryResults.entries()) {
    console.log(`\n  仓库: ${repoName}`);
    console.log(`    信号数量: ${result.signals.length}`);
    result.signals.forEach((signal: any) => {
      console.log(`      - ${signal.name} (${signal.category}) - score: ${signal.score}`);
    });

    const seenSignals = new Set<string>();
    for (const signal of result.signals) {
      if (!seenSignals.has(signal.name)) {
        seenSignals.add(signal.name);
        const existing = signalMap.get(signal.name) || { count: 0, totalScore: 0 };
        signalMap.set(signal.name, {
          count: existing.count + 1,
          totalScore: existing.totalScore + signal.score,
        });
      }
    }
  }

  console.log(`\n  聚合后的信号统计:`);
  const sortedSignals = Array.from(signalMap.entries())
    .map(([name, stats]) => ({
      name,
      avgScore: stats.totalScore / stats.count,
      count: stats.count,
      totalScore: stats.totalScore,
      weight: (stats.totalScore / stats.count) * stats.count,
    }))
    .sort((a, b) => b.weight - a.weight);

  sortedSignals.forEach((signal, index) => {
    console.log(
      `    ${index + 1}. ${signal.name} - 出现次数: ${signal.count}, 平均分: ${signal.avgScore.toFixed(2)}, 权重: ${signal.weight.toFixed(2)}`
    );
  });

  // 5. Top 10 信号
  log(`\n步骤 5: 提取 Top 10 信号...`);
  const top10Signals = sortedSignals.slice(0, 10);
  const signalNames = top10Signals.map(s => s.name);
  console.log(`  将发送给 LLM 的信号: ${signalNames.join(", ")}`);

  // 6. 显示 LLM Prompt（模拟）
  log(`\n步骤 6: LLM Prompt（模拟）...`);
  const prompt = `从以下技术栈信号中，筛选出最核心、最有代表性的技术栈（3-8个）。
只选择流行的、有辨识度的技术名称。

技术栈信号：
${signalNames.join(", ")}

以 JSON 数组格式输出，例如：["React", "TypeScript", "Node.js"]
只输出 JSON 数组，不要其他内容。`;

  console.log("\n" + prompt);

  // 7. 后处理验证（模拟）
  log(`\n步骤 7: 后处理验证（模拟）...`);
  console.log(`  原始信号列表: ${signalNames.join(", ")}`);
  console.log(`  别名映射: 会检查 signal-alias-map.json`);
  console.log(`  验证规则: LLM 输出的技术名称必须在原始信号列表中（忽略大小写）`);
}

main().catch(console.error);

