#!/usr/bin/env npx tsx
/**
 * Test Tech Stack Post-Process
 *
 * 测试技术栈后处理验证逻辑
 */

function loadSignalAliasMap() {
  return {
    "react": "React",
    "react.js": "React",
    "React.js": "React",
    "node": "Node.js",
    "node.js": "Node.js",
    "Node.js": "Node.js",
    "typescript": "TypeScript",
    "ts": "TypeScript",
    "vue": "Vue",
    "vue.js": "Vue",
    "Vue.js": "Vue",
    "nuxt": "Nuxt",
    "Nuxt": "Nuxt",
    "vue-router": "Vue Router",
    "Vue Router": "Vue Router",
    "pinia": "Pinia",
    "Pinia": "Pinia",
    "angular": "Angular",
    "next": "Next.js",
    "next.js": "Next.js",
    "Next.js": "Next.js",
    "express": "Express",
    "nestjs": "NestJS",
    "NestJS": "NestJS",
    "python": "Python",
    "py": "Python",
    "django": "Django",
    "flask": "Flask",
    "fastapi": "FastAPI",
    "rust": "Rust",
    "rs": "Rust",
    "go": "Go",
    "golang": "Go",
    "java": "Java",
    "kotlin": "Kotlin",
    "swift": "Swift",
    "docker": "Docker",
    "kubernetes": "Kubernetes",
    "k8s": "Kubernetes",
    "postgresql": "PostgreSQL",
    "postgres": "PostgreSQL",
    "mysql": "MySQL",
    "mongodb": "MongoDB",
    "redis": "Redis",
    "vite": "Vite",
    "webpack": "Webpack",
    "esbuild": "esbuild",
    "tailwind": "Tailwind CSS",
    "tailwindcss": "Tailwind CSS",
    "react-router": "React Router",
    "react-router-dom": "React Router",
    "koa": "Koa",
    "fastify": "Fastify",
    "hono": "Hono",
    "redux": "Redux",
    "zustand": "Zustand",
    "mobx": "MobX",
    "MobX": "MobX",
    "vuex": "Vuex",
    "rollup": "Rollup",
    "svelte": "Svelte",
    "sveltekit": "SvelteKit",
    "react-native": "React Native",
    "flutter": "Flutter",
    "ionic": "Ionic",
  };
}

function postProcessTechStack(
  llmResponse: string,
  originalSignals: string[]
): string[] {
  try {
    // 尝试解析 JSON
    const cleaned = llmResponse.trim();
    const match = cleaned.match(/\[[\s\S]*\]/);
    if (match) {
      const parsed = JSON.parse(match[0]);
      if (Array.isArray(parsed)) {
        // 应用别名映射
        const aliasMap = loadSignalAliasMap();
        const mapped = parsed
          .filter((item): item is string => typeof item === "string")
          .map(item => {
            const normalized = item.toLowerCase().trim();
            const mapped = aliasMap[normalized] || item;
            console.log(`  映射: "${item}" -> "${mapped}"`);
            return mapped;
          })
          .filter(item => {
            // 验证：确保映射后的名称在原始信号中
            const found = originalSignals.some(
              signal => signal.toLowerCase() === item.toLowerCase()
            );
            if (!found) {
              console.log(`  ❌ 验证失败: "${item}" 不在原始信号列表中`);
            }
            return found;
          })
          .slice(0, 8);

        return mapped;
      }
    }
  } catch (error) {
    console.error("Failed to parse LLM response:", error);
  }

  // 降级：直接使用原始信号名称（Top 5）
  const aliasMap = loadSignalAliasMap();
  return originalSignals
    .slice(0, 5)
    .map(signal => {
      const normalized = signal.toLowerCase();
      return aliasMap[normalized] || signal;
    });
}

async function main() {
  console.log("\n🔍 测试技术栈后处理逻辑\n");

  // 模拟实际的信号列表
  const originalSignals = [
    "TypeScript",
    "Node.js",
    "Tailwind CSS",
    "Vue",
    "React",
    "Vite",
    "MobX",
    "Redis",
    "Next.js",
    "Zustand",
  ];

  console.log("原始信号列表:");
  originalSignals.forEach((s, i) => console.log(`  ${i + 1}. ${s}`));

  // 测试场景 1: LLM 返回正确的技术名称
  console.log("\n" + "=".repeat(80));
  console.log("测试场景 1: LLM 返回正确的技术名称");
  console.log("=".repeat(80));
  const llmResponse1 = '["React", "TypeScript", "Node.js", "Vue", "Tailwind CSS"]';
  console.log(`LLM 响应: ${llmResponse1}`);
  const result1 = postProcessTechStack(llmResponse1, originalSignals);
  console.log(`\n结果: ${JSON.stringify(result1)}`);

  // 测试场景 2: LLM 返回别名
  console.log("\n" + "=".repeat(80));
  console.log("测试场景 2: LLM 返回别名");
  console.log("=".repeat(80));
  const llmResponse2 = '["react", "typescript", "node.js", "vue", "tailwind"]';
  console.log(`LLM 响应: ${llmResponse2}`);
  const result2 = postProcessTechStack(llmResponse2, originalSignals);
  console.log(`\n结果: ${JSON.stringify(result2)}`);

  // 测试场景 3: LLM 返回不在信号列表中的技术
  console.log("\n" + "=".repeat(80));
  console.log("测试场景 3: LLM 返回不在信号列表中的技术");
  console.log("=".repeat(80));
  const llmResponse3 = '["React", "TypeScript", "Angular", "Python"]';
  console.log(`LLM 响应: ${llmResponse3}`);
  const result3 = postProcessTechStack(llmResponse3, originalSignals);
  console.log(`\n结果: ${JSON.stringify(result3)}`);

  // 测试场景 4: LLM 返回混大小写的技术名称
  console.log("\n" + "=".repeat(80));
  console.log("测试场景 4: LLM 返回混大小写的技术名称");
  console.log("=".repeat(80));
  const llmResponse4 = '["react", "TypeScript", "NODE.JS", "VUE", "tailwind css"]';
  console.log(`LLM 响应: ${llmResponse4}`);
  const result4 = postProcessTechStack(llmResponse4, originalSignals);
  console.log(`\n结果: ${JSON.stringify(result4)}`);

  // 测试场景 5: 模拟实际可能的问题 - LLM 只返回 Node.js
  console.log("\n" + "=".repeat(80));
  console.log("测试场景 5: LLM 只返回 Node.js (可能的问题场景)");
  console.log("=".repeat(80));
  const llmResponse5 = '["Node.js"]';
  console.log(`LLM 响应: ${llmResponse5}`);
  const result5 = postProcessTechStack(llmResponse5, originalSignals);
  console.log(`\n结果: ${JSON.stringify(result5)}`);
}

main().catch(console.error);

