#!/usr/bin/env npx tsx
/**
 * Check Vue Repos Tech Stack
 *
 * 检查 Vue 仓库的技术栈文件数据
 */

import { execSync } from "child_process";

const DB_NAME = "github-card-db";
const TARGET_REPOS = [
  "tower1229/Vue-Access-Control",
  "tower1229/Vue-Giant-Tree",
  "tower1229/Vue-Tree-Chart",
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
  console.log(`\n🔍 检查 Vue 仓库的技术栈文件\n`);

  const userId = "LLAigTAlP6Y5N3slLD1GU6jM1WL3oW8b";

  // 查询用户扩展数据
  log(`查询用户扩展数据...`);
  const result = execD1(
    `SELECT tech_stack_files_data FROM github_extended_datas WHERE user_id = '${userId}';`
  );

  try {
    const jsonResult = JSON.parse(result);
    if (!jsonResult || jsonResult.length === 0 || !jsonResult[0]?.results) {
      log("没有找到扩展数据记录", "warn");
      return;
    }

    const records = jsonResult[0].results;
    if (records.length === 0) {
      log("没有找到扩展数据记录", "warn");
      return;
    }

    const record = records[0];
    if (!record.tech_stack_files_data || record.tech_stack_files_data === "null") {
      log("技术栈文件数据为空", "warn");
      return;
    }

    const techStackFiles: TechStackFileData[] = JSON.parse(record.tech_stack_files_data);
    log(`找到 ${techStackFiles.length} 个技术栈文件`, "success");

    // 检查每个目标仓库
    for (const repoName of TARGET_REPOS) {
      console.log(`\n${"=".repeat(80)}`);
      console.log(`📦 ${repoName}`);
      console.log(`${"=".repeat(80)}`);

      const repoFiles = techStackFiles.filter((f) => f.repository === repoName);

      if (repoFiles.length === 0) {
        log(`未找到该仓库的技术栈文件`, "warn");
        continue;
      }

      log(`找到 ${repoFiles.length} 个技术栈文件`, "success");
      repoFiles.forEach((file) => {
        console.log(`  - ${file.name} (${file.fileType})`);
      });

      // 查找 package.json
      const packageJson = repoFiles.find((f) => f.name === "package.json");
      if (packageJson) {
        const content = decodeBase64(packageJson.content);
        if (content) {
          try {
            const pkg = JSON.parse(content);
            const deps = Object.keys(pkg.dependencies || {});
            const devDeps = Object.keys(pkg.devDependencies || {});

            console.log(`\n📋 package.json 分析:`);
            console.log(`  依赖数量: ${deps.length} (dependencies), ${devDeps.length} (devDependencies)`);

            // 检查 Vue 相关
            const vueRelated = [...deps, ...devDeps].filter((d) =>
              d.toLowerCase().includes("vue")
            );
            if (vueRelated.length > 0) {
              console.log(`\n  Vue 相关依赖:`);
              vueRelated.forEach((dep) => {
                const version =
                  pkg.dependencies?.[dep] || pkg.devDependencies?.[dep] || "";
                console.log(`    ✅ ${dep}: ${version}`);
              });
            } else {
              log(`  未找到 Vue 相关依赖`, "warn");
            }

            // 检查是否符合 Vue 规则
            console.log(`\n  规则匹配检查 (rules.json):`);
            const hasVueInDeps = deps.includes("vue");
            const hasVueInDevDeps = devDeps.includes("vue");
            console.log(`    Vue (dependencies_any: ["vue"]): ${hasVueInDeps ? "✅" : "❌"}`);
            console.log(`    Vue (devDependencies_any: ["vue"]): ${hasVueInDevDeps ? "✅" : "❌"}`);

            if (!hasVueInDeps && !hasVueInDevDeps) {
              log(`  不匹配 Vue 规则！需要 dependencies 或 devDependencies 中包含 "vue"`, "error");

              // 显示所有依赖，看看是否有其他 Vue 相关的
              const allDeps = [...deps, ...devDeps];
              const vueLike = allDeps.filter((d) =>
                d.toLowerCase().includes("vue")
              );
              if (vueLike.length > 0) {
                console.log(`\n  但找到相似的包名:`);
                vueLike.forEach((d) => console.log(`    - ${d}`));
              }
            }

            // 检查 Vue Router
            const hasVueRouter = deps.includes("vue-router") || devDeps.includes("vue-router");
            console.log(`\n    Vue Router (dependencies_any: ["vue-router"]): ${hasVueRouter ? "✅" : "❌"}`);

          } catch (error) {
            log(`解析 package.json 失败: ${error}`, "error");
          }
        } else {
          log("无法解码 package.json 内容", "error");
        }
      } else {
        log("未找到 package.json 文件", "warn");
      }
    }

  } catch (error) {
    log(`查询失败: ${error}`, "error");
    console.error(error);
  }
}

main().catch(console.error);

