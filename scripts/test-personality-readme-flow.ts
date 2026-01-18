#!/usr/bin/env npx tsx
/**
 * Test Personality Analysis README Data Flow
 *
 * 模拟从数据库加载到分析的数据流，检查 README 数据在哪里丢失
 */

import { execSync } from "child_process";
import { Buffer } from "buffer";

const DB_NAME = "github-card-db";

function execD1(command: string): any {
  try {
    const output = execSync(
      `npx wrangler d1 execute ${DB_NAME} --local --command "${command}" --json`,
      { encoding: "utf-8", stdio: ["pipe", "pipe", "pipe"] }
    );
    try {
      return JSON.parse(output);
    } catch {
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

function decodeBase64(base64: string): string | null {
  try {
    return Buffer.from(base64, "base64").toString("utf-8");
  } catch (error) {
    return null;
  }
}

// 模拟 deserializeExtendedData 函数
function deserializeExtendedData(record: any): any {
  try {
    return {
      version: record.data_version,
      fetchedAt: record.fetched_at,
      username: "",
      recentRepositories: JSON.parse(record.recent_repositories_data || "[]"),
      popularRepositories: JSON.parse(record.popular_repositories_data || "[]"),
      commits: JSON.parse(record.commits_data || "[]"),
      readmes: JSON.parse(record.readme_data || "[]"),
      techStackFiles: JSON.parse(record.tech_stack_files_data || "[]"),
      timeStats: JSON.parse(record.time_stats_data || "[]"),
    };
  } catch (error) {
    console.error("Failed to deserialize extended data:", error);
    return null;
  }
}

// 模拟 extractTopReadmes 函数
function extractTopReadmes(extendedData: any): string[] {
  const { readmes, popularRepositories } = extendedData;

  if (!readmes || readmes.length === 0) {
    console.log("  ❌ readmes 数组为空或不存在");
    return [];
  }

  console.log(`  ✅ readmes 数组长度: ${readmes.length}`);

  // 创建仓库映射
  const repoMap = new Map<string, number>();
  for (const repo of popularRepositories || []) {
    repoMap.set(repo.fullName, repo.stargazersCount);
    if (repo.fullName !== repo.name) {
      repoMap.set(repo.name, repo.stargazersCount);
    }
  }

  // 处理每个 README
  const readmesWithStars: Array<{ content: string; stars: number }> = [];

  for (const readme of readmes) {
    try {
      // Base64 解码
      const decodedContent = decodeBase64(readme.content);
      if (!decodedContent) {
        console.log(`    ⚠️ README ${readme.repository}: Base64 解码失败`);
        continue;
      }

      // 过滤条件：内容长度 >= 100 字符
      if (decodedContent.length < 100) {
        console.log(`    ⚠️ README ${readme.repository}: 内容长度不足 (${decodedContent.length} < 100)`);
        continue;
      }

      // 获取匹配仓库的 star 数
      const stars =
        repoMap.get(readme.repository) ??
        repoMap.get(readme.repository.split("/").pop() || "") ??
        0;

      readmesWithStars.push({ content: decodedContent, stars });
      console.log(`    ✅ README ${readme.repository}: 长度 ${decodedContent.length}, stars ${stars}`);
    } catch (error) {
      console.log(`    ❌ README ${readme.repository}: 处理失败`, error);
      continue;
    }
  }

  // 按 star 数降序排序
  readmesWithStars.sort((a, b) => b.stars - a.stars);

  // 选择前 3 份
  const result = readmesWithStars.slice(0, 3).map((item) => item.content);
  console.log(`  ✅ 提取了 ${result.length} 个有效的 README`);
  return result;
}

async function main() {
  console.log("\n🔍 测试人格分析 README 数据流\n");

  // 1. 从数据库加载数据
  console.log("步骤 1: 从数据库加载扩展数据...");
  const result = execD1(
    `SELECT * FROM github_extended_datas WHERE readme_data IS NOT NULL LIMIT 1;`
  );

  if (!result || !result[0]?.results || result[0].results.length === 0) {
    console.log("❌ 没有找到扩展数据记录");
    return;
  }

  const record = result[0].results[0];
  console.log(`✅ 找到记录: user_id=${record.user_id}, update_status=${record.update_status}`);

  // 2. 反序列化数据
  console.log("\n步骤 2: 反序列化扩展数据...");
  const extendedData = deserializeExtendedData(record);
  if (!extendedData) {
    console.log("❌ 反序列化失败");
    return;
  }

  console.log(`✅ 反序列化成功:`);
  console.log(`  - readmes 数组长度: ${extendedData.readmes?.length || 0}`);
  console.log(`  - popularRepositories 数组长度: ${extendedData.popularRepositories?.length || 0}`);

  // 3. 检查 readmes 数据结构
  console.log("\n步骤 3: 检查 readmes 数据结构...");
  if (!extendedData.readmes || extendedData.readmes.length === 0) {
    console.log("❌ readmes 数组为空");
    return;
  }

  const firstReadme = extendedData.readmes[0];
  console.log(`✅ 第一个 README 结构:`);
  console.log(`  - repository: ${firstReadme.repository}`);
  console.log(`  - content 类型: ${typeof firstReadme.content}`);
  console.log(`  - content 长度: ${firstReadme.content?.length || 0}`);

  // 4. 提取 README
  console.log("\n步骤 4: 提取有效的 README...");
  const extractedReadmes = extractTopReadmes(extendedData);

  // 5. 结果
  console.log("\n步骤 5: 最终结果...");
  if (extractedReadmes.length === 0) {
    console.log("❌ 没有提取到有效的 README，人格分析将返回'数据不足'");
  } else {
    console.log(`✅ 成功提取 ${extractedReadmes.length} 个 README，可以进行人格分析`);
  }
}

main().catch(console.error);

