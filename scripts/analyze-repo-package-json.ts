#!/usr/bin/env npx tsx
/**
 * Analyze Repository package.json from GitHub API
 *
 * Fetch package.json files from GitHub repositories and analyze why rules don't match
 */

const REPOSITORIES = [
  "tower1229/WEChart-nuxt",
  "tower1229/comunion-front",
  "tower1229/frontend-weekly",
];

async function fetchPackageJson(repo: string): Promise<{ content: string; deps: string[]; devDeps: string[] } | null> {
  try {
    const url = `https://api.github.com/repos/${repo}/contents/package.json`;
    const response = await fetch(url, {
      headers: {
        'Accept': 'application/vnd.github.v3+json',
        // 如果需要认证，可以添加 Authorization header
        // 'Authorization': `token ${process.env.GITHUB_TOKEN}`,
      },
    });

    if (!response.ok) {
      console.error(`  ❌ 获取失败: ${response.status} ${response.statusText}`);
      return null;
    }

    const data = await response.json();
    if (data.encoding === "base64" && data.content) {
      const content = Buffer.from(data.content, "base64").toString("utf-8");
      const pkg = JSON.parse(content);

      const deps = Object.keys(pkg.dependencies || {});
      const devDeps = Object.keys(pkg.devDependencies || {});

      return { content, deps, devDeps };
    }

    return null;
  } catch (error) {
    console.error(`  ❌ 错误: ${error}`);
    return null;
  }
}

function analyzePackageJson(
  repo: string,
  deps: string[],
  devDeps: string[]
) {
  console.log(`\n📦 ${repo} - package.json 分析:`);
  console.log(`  依赖数量: ${deps.length} (dependencies), ${devDeps.length} (devDependencies)`);

  const allDeps = [...deps, ...devDeps];

  // 检查 Vue 相关
  const vueRelated = allDeps.filter(d =>
    d.toLowerCase().includes("vue") ||
    d.toLowerCase().includes("nuxt")
  );

  if (vueRelated.length > 0) {
    console.log(`\n  Vue/Nuxt 相关依赖:`);
    vueRelated.forEach(dep => console.log(`    - ${dep}`));
  } else {
    console.log(`\n  ⚠️  未找到 Vue/Nuxt 相关依赖`);
  }

  // 检查是否符合规则
  console.log(`\n  规则匹配检查:`);

  // Vue 规则: dependencies_any: ["vue"]
  const hasVue = deps.includes("vue");
  const hasVueInDev = devDeps.includes("vue");
  console.log(`    Vue 规则 (dependencies_any: ["vue"]):`);
  console.log(`      - dependencies 中有 vue: ${hasVue ? "✅" : "❌"}`);
  console.log(`      - devDependencies 中有 vue: ${hasVueInDev ? "✅" : "❌"}`);
  console.log(`      - 匹配结果: ${hasVue ? "✅ 匹配" : "❌ 不匹配"}`);

  // Nuxt 规则: dependencies_any: ["nuxt", "@nuxt/core", "@nuxt/cli"]
  const hasNuxt = deps.includes("nuxt");
  const hasNuxtCore = deps.some(d => d === "@nuxt/core" || d === "@nuxt/cli");
  const nuxtPackages = allDeps.filter(d =>
    d === "nuxt" ||
    d.startsWith("@nuxt/")
  );

  console.log(`    Nuxt 规则 (dependencies_any: ["nuxt", "@nuxt/core", "@nuxt/cli"]):`);
  console.log(`      - dependencies 中有 nuxt: ${hasNuxt ? "✅" : "❌"}`);
  console.log(`      - dependencies 中有 @nuxt/core 或 @nuxt/cli: ${hasNuxtCore ? "✅" : "❌"}`);
  if (nuxtPackages.length > 0) {
    console.log(`      - 找到的 Nuxt 相关包: ${nuxtPackages.join(", ")}`);
  }
  console.log(`      - 匹配结果: ${hasNuxt || hasNuxtCore ? "✅ 匹配" : "❌ 不匹配"}`);

  // Pinia 规则: dependencies_any: ["pinia"]
  const hasPinia = deps.includes("pinia");
  const hasPiniaInDev = devDeps.includes("pinia");
  console.log(`    Pinia 规则 (dependencies_any: ["pinia"]):`);
  console.log(`      - dependencies 中有 pinia: ${hasPinia ? "✅" : "❌"}`);
  console.log(`      - devDependencies 中有 pinia: ${hasPiniaInDev ? "✅" : "❌"}`);
  console.log(`      - 匹配结果: ${hasPinia ? "✅ 匹配" : "❌ 不匹配"}`);

  // 检查 Vue 规则的问题
  if (!hasVue && vueRelated.length > 0) {
    console.log(`\n  ⚠️  问题分析:`);
    console.log(`      Vue 规则要求 dependencies 中包含 "vue"`);
    console.log(`      但实际包名可能是: ${vueRelated.join(", ")}`);
    console.log(`      建议: 检查包名是否完全匹配（大小写敏感）`);
  }

  // 检查 Nuxt 规则的问题
  if (!hasNuxt && !hasNuxtCore && nuxtPackages.length > 0) {
    console.log(`\n  ⚠️  问题分析:`);
    console.log(`      Nuxt 规则要求 dependencies 中包含 "nuxt" 或 "@nuxt/core" 或 "@nuxt/cli"`);
    console.log(`      但实际包名可能是: ${nuxtPackages.join(", ")}`);
  }

  return { hasVue, hasNuxt: hasNuxt || hasNuxtCore, hasPinia };
}

async function main() {
  console.log("\n🔍 从 GitHub API 分析仓库 package.json\n");

  for (const repo of REPOSITORIES) {
    console.log(`\n${"=".repeat(70)}`);
    console.log(`📁 ${repo}`);
    console.log(`${"=".repeat(70)}`);

    const result = await fetchPackageJson(repo);
    if (!result) {
      console.log(`  ❌ 无法获取 package.json`);
      continue;
    }

    const { deps, devDeps } = result;
    analyzePackageJson(repo, deps, devDeps);
  }

  console.log(`\n${"=".repeat(70)}\n`);
}

main().catch(console.error);

