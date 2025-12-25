#!/usr/bin/env npx tsx
/**
 * Analyze Repository Tech Stack Files
 *
 * Query database for tech stack files of specific repositories and analyze why rules don't match
 */

import { execSync } from "child_process";
import { Buffer } from "buffer";

const DB_NAME = "gitportrait-dev";

const REPOSITORIES = [
  "tower1229/WEChart-nuxt",
  "tower1229/comunion-front",
  "tower1229/frontend-weekly",
];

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

interface TechStackFileData {
  repository: string;
  name: string;
  fileType: string;
  path: string;
  content: string; // Base64 encoded
  size: number;
  encoding: string;
  sha: string;
  downloadUrl: string;
}

function decodeBase64(base64: string): string {
  try {
    return Buffer.from(base64, "base64").toString("utf-8");
  } catch (error) {
    return "";
  }
}

function analyzePackageJson(content: string, repoName: string) {
  try {
    const pkg = JSON.parse(content);
    const deps = Object.keys(pkg.dependencies || {});
    const devDeps = Object.keys(pkg.devDependencies || {});

    console.log(`\n📦 ${repoName} - package.json 分析:`);
    console.log(`  依赖数量: ${deps.length} (dependencies), ${devDeps.length} (devDependencies)`);

    // 检查 Vue 相关
    const vueRelated = [...deps, ...devDeps].filter(
      d => d.includes("vue") || d.includes("nuxt")
    );
    if (vueRelated.length > 0) {
      console.log(`  Vue/Nuxt 相关依赖:`);
      vueRelated.forEach(dep => {
        const version = pkg.dependencies?.[dep] || pkg.devDependencies?.[dep] || "";
        console.log(`    - ${dep}: ${version}`);
      });
    } else {
      console.log(`  ⚠️  未找到 Vue/Nuxt 相关依赖`);
    }

    // 检查是否符合规则
    console.log(`\n  规则匹配检查:`);

    // Vue 规则: dependencies_any: ["vue"]
    const hasVue = deps.includes("vue") || devDeps.includes("vue");
    console.log(`    Vue: ${hasVue ? "✅" : "❌"} (需要: vue)`);
    if (!hasVue) {
      const vueLike = [...deps, ...devDeps].filter(d => d.toLowerCase().includes("vue"));
      if (vueLike.length > 0) {
        console.log(`      但找到相似包: ${vueLike.join(", ")}`);
      }
    }

    // Nuxt 规则: dependencies_any: ["nuxt", "@nuxt/core", "@nuxt/cli"]
    const hasNuxt = deps.includes("nuxt") || devDeps.includes("nuxt");
    const hasNuxtCore = deps.some(d => d.startsWith("@nuxt/")) || devDeps.some(d => d.startsWith("@nuxt/"));
    const nuxtPackages = [...deps, ...devDeps].filter(d => d.startsWith("nuxt") || d.startsWith("@nuxt/"));
    console.log(`    Nuxt: ${hasNuxt || hasNuxtCore ? "✅" : "❌"} (需要: nuxt, @nuxt/core, @nuxt/cli)`);
    if (nuxtPackages.length > 0) {
      console.log(`      找到 Nuxt 相关包: ${nuxtPackages.join(", ")}`);
    }

    // Pinia 规则: dependencies_any: ["pinia"]
    const hasPinia = deps.includes("pinia") || devDeps.includes("pinia");
    console.log(`    Pinia: ${hasPinia ? "✅" : "❌"} (需要: pinia)`);

    // Node.js 规则: files_exist: ["package.json"]
    console.log(`    Node.js: ✅ (package.json 存在)`);

    return { deps, devDeps, pkg };
  } catch (error) {
    console.error(`  解析 package.json 失败:`, error);
    return null;
  }
}

async function main() {
  console.log("\n🔍 分析仓库技术栈文件\n");

  // 查询所有 techStackFilesData
  log("查询数据库中的技术栈文件数据...");

  const result = execD1(
    `SELECT tech_stack_files_data FROM github_extended_datas WHERE tech_stack_files_data IS NOT NULL LIMIT 1;`
  );

  try {
    const jsonResult = JSON.parse(result);
    if (!jsonResult || jsonResult.length === 0 || !jsonResult[0]?.results || jsonResult[0].results.length === 0) {
      log("数据库中没有找到技术栈文件数据", "warn");
      return;
    }

    const techStackFilesDataStr = jsonResult[0].results[0].tech_stack_files_data;
    if (!techStackFilesDataStr) {
      log("tech_stack_files_data 为空", "warn");
      return;
    }

    const techStackFiles: TechStackFileData[] = JSON.parse(techStackFilesDataStr);
    log(`找到 ${techStackFiles.length} 个技术栈文件`, "success");

    // 过滤目标仓库
    for (const repo of REPOSITORIES) {
      const repoFiles = techStackFiles.filter(f => f.repository === repo);

      console.log(`\n${"=".repeat(60)}`);
      console.log(`📁 ${repo}`);
      console.log(`${"=".repeat(60)}`);

      if (repoFiles.length === 0) {
        log(`未找到该仓库的技术栈文件`, "warn");
        continue;
      }

      console.log(`\n找到 ${repoFiles.length} 个技术栈文件:`);
      repoFiles.forEach(file => {
        console.log(`  - ${file.name} (${file.fileType})`);
      });

      // 查找 package.json
      const packageJson = repoFiles.find(f => f.name === "package.json");
      if (packageJson) {
        const content = decodeBase64(packageJson.content);
        if (content) {
          analyzePackageJson(content, repo);
        } else {
          log("无法解码 package.json 内容", "error");
        }
      } else {
        log("未找到 package.json 文件", "warn");
      }
    }

    console.log(`\n${"=".repeat(60)}\n`);

  } catch (error) {
    log(`查询失败: ${error}`, "error");
    console.error(error);
  }
}

main().catch(console.error);

