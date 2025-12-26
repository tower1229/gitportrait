#!/usr/bin/env npx tsx
/**
 * Test Vue Rule Matching
 *
 * 测试 Vue 规则匹配逻辑
 */

import { ArchitectureRuleEngine } from "../src/services/github/architecture/rule-engine";
import type { ParsedTechStackFile } from "../src/services/github/architecture/tech-stack-parser";

const ruleEngine = new ArchitectureRuleEngine();

function testCase(name: string, parsedFiles: ParsedTechStackFile[]) {
  console.log(`\n${"=".repeat(80)}`);
  console.log(`测试: ${name}`);
  console.log(`${"=".repeat(80)}`);

  const repo = parsedFiles[0]?.repository || "test/repo";
  const result = ruleEngine.analyzeRepository(repo, parsedFiles);

  console.log(`\n识别到的信号:`);
  if (result.signals.length === 0) {
    console.log("  ❌ 没有识别到任何信号");
  } else {
    result.signals.forEach((signal) => {
      console.log(`  ✅ ${signal.name} (${signal.category}) - score: ${signal.score}`);
    });
  }

  const vueSignal = result.signals.find(s => s.name === "Vue");
  console.log(`\nVue 信号: ${vueSignal ? "✅ 已识别" : "❌ 未识别"}`);

  if (vueSignal) {
    const evidence = result.evidence.find(e => e.ruleId === "vue");
    if (evidence) {
      console.log(`  匹配的条件: ${evidence.matchedConditions.join(", ")}`);
    }
  }
}

async function main() {
  console.log("\n🔍 测试 Vue 规则匹配逻辑\n");

  // 测试 1: Vue 在 dependencies 中
  testCase("Vue 在 dependencies 中", [
    {
      fileType: "package.json",
      repository: "test/vue-deps",
      dependencies: ["vue", "vue-router"],
      devDependencies: [],
      scripts: [],
      filePaths: ["package.json"],
    },
  ]);

  // 测试 2: Vue 在 devDependencies 中
  testCase("Vue 在 devDependencies 中", [
    {
      fileType: "package.json",
      repository: "test/vue-devdeps",
      dependencies: [],
      devDependencies: ["vue"],
      scripts: [],
      filePaths: ["package.json"],
    },
  ]);

  // 测试 3: Vue 在 dependencies 和 devDependencies 中都有
  testCase("Vue 在 dependencies 和 devDependencies 中都有", [
    {
      fileType: "package.json",
      repository: "test/vue-both",
      dependencies: ["vue"],
      devDependencies: ["vue"],
      scripts: [],
      filePaths: ["package.json"],
    },
  ]);

  // 测试 4: 实际仓库数据 - Vue-Access-Control
  testCase("Vue-Access-Control (vue 在 dependencies)", [
    {
      fileType: "package.json",
      repository: "tower1229/Vue-Access-Control",
      dependencies: ["vue", "vue-router"],
      devDependencies: ["@vue/cli-plugin-babel", "@vue/cli-service"],
      scripts: [],
      filePaths: ["package.json"],
    },
  ]);

  // 测试 5: 实际仓库数据 - Vue-Giant-Tree
  testCase("Vue-Giant-Tree (vue 在 devDependencies)", [
    {
      fileType: "package.json",
      repository: "tower1229/Vue-Giant-Tree",
      dependencies: [],
      devDependencies: ["vue", "vue-template-compiler"],
      scripts: [],
      filePaths: ["package.json"],
    },
  ]);

  // 测试 6: 实际仓库数据 - Vue-Tree-Chart
  testCase("Vue-Tree-Chart (vue 在 dependencies)", [
    {
      fileType: "package.json",
      repository: "tower1229/Vue-Tree-Chart",
      dependencies: ["vue"],
      devDependencies: ["@vue/cli-plugin-babel"],
      scripts: [],
      filePaths: ["package.json"],
    },
  ]);
}

main().catch(console.error);

