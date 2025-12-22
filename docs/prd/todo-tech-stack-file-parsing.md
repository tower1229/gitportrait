# 技术栈文件解析优化方案

## 概述

本文档描述了对 GitHub 扩展数据中技术栈文件进行结构化解析的改造方案，旨在从 `package.json`、`Cargo.toml` 等依赖配置文件中提取精确的技术栈信息，提升 AI 分析的输入数据质量。

**当前状态**: 仅存储原始 Base64 编码内容，未进行解析
**目标状态**: 解析并提取结构化依赖信息，增强技术栈分析精度

---

## 背景分析

### 当前实现

```typescript
// extended-fetch.ts:590-600
techStackFiles.push({
  repository: repo.full_name,
  name: item.name,
  fileType: TECH_STACK_FILES[item.name],
  path: item.path,
  content: fileData.content, // Base64 原始内容
  size: fileData.size,
  encoding: fileData.encoding,
  sha: fileData.sha,
  downloadUrl: fileData.download_url,
});
```

类型定义中的注释明确指出：

```typescript
// github.ts:246-247
/** 备注：解析功能暂未实现，仅存储原始文件内容 */
```

### 问题分析

1. **依赖 LLM 分析**：当前 `techStackAnalysis` 主要依赖 LLM 对 README 的分析
2. **精度不足**：无法获取准确的依赖版本信息
3. **数据冗余**：存储大量 Base64 编码原始内容，但未充分利用

---

## 设计方案

### 1. 新增类型定义

```typescript
// src/shared/types/core/github.ts

/**
 * 解析后的依赖项信息
 */
export interface ParsedDependency {
  /** 包名 */
  name: string;
  /** 版本要求 */
  version: string;
  /** 依赖类型 */
  type: "runtime" | "dev" | "peer" | "optional";
  /** 是否为知名框架/库 */
  isFramework?: boolean;
}

/**
 * 解析后的技术栈文件数据
 */
export interface ParsedTechStackFile {
  /** 仓库名称 */
  repository: string;
  /** 文件类型 */
  fileType: TechStackFileType;
  /** 项目名称 (如 package.json 中的 name) */
  projectName?: string;
  /** 项目版本 */
  projectVersion?: string;
  /** 运行时依赖 */
  dependencies: ParsedDependency[];
  /** 开发依赖 */
  devDependencies: ParsedDependency[];
  /** 脚本命令 (仅 package.json) */
  scripts?: Record<string, string>;
  /** 检测到的框架 */
  detectedFrameworks: string[];
  /** 解析时间戳 */
  parsedAt: number;
  /** 解析是否成功 */
  parseSuccess: boolean;
  /** 解析错误信息 */
  parseError?: string;
}

/**
 * 扩展的技术栈文件数据（向后兼容）
 */
export interface TechStackFileDataV2 extends TechStackFileData {
  /** 解析后的结构化数据 */
  parsed?: ParsedTechStackFile;
}
```

### 2. 解析器模块设计

创建新的解析器模块：`src/services/github/parsers/`

```
src/services/github/parsers/
├── index.ts              # 统一导出
├── types.ts              # 解析器类型定义
├── base-parser.ts        # 解析器基类
├── package-json.ts       # Node.js package.json 解析
├── cargo-toml.ts         # Rust Cargo.toml 解析
├── pyproject-toml.ts     # Python pyproject.toml 解析
├── requirements-txt.ts   # Python requirements.txt 解析
├── go-mod.ts             # Go go.mod 解析
├── composer-json.ts      # PHP composer.json 解析
├── gemfile.ts            # Ruby Gemfile 解析
└── framework-detector.ts # 框架检测工具
```

### 3. 解析器接口

```typescript
// src/services/github/parsers/types.ts

export interface ITechStackParser {
  /** 支持的文件类型 */
  readonly supportedTypes: TechStackFileType[];

  /**
   * 解析技术栈文件
   * @param content Base64 编码的文件内容
   * @param fileType 文件类型
   * @param repository 仓库名称
   */
  parse(
    content: string,
    fileType: TechStackFileType,
    repository: string
  ): ParsedTechStackFile;
}

export interface ParserResult<T> {
  success: boolean;
  data?: T;
  error?: string;
}
```

### 4. 核心解析器实现

#### 4.1 package.json 解析器

```typescript
// src/services/github/parsers/package-json.ts

import type { ParsedTechStackFile, ParsedDependency } from "@shared/types";
import { KNOWN_FRAMEWORKS } from "./framework-detector";

export class PackageJsonParser implements ITechStackParser {
  readonly supportedTypes: TechStackFileType[] = ["package.json"];

  parse(
    content: string,
    fileType: TechStackFileType,
    repository: string
  ): ParsedTechStackFile {
    const result: ParsedTechStackFile = {
      repository,
      fileType,
      dependencies: [],
      devDependencies: [],
      detectedFrameworks: [],
      parsedAt: Date.now(),
      parseSuccess: false,
    };

    try {
      // 解码 Base64 内容
      const decoded = Buffer.from(content, "base64").toString("utf-8");
      const pkg = JSON.parse(decoded);

      result.projectName = pkg.name;
      result.projectVersion = pkg.version;
      result.scripts = pkg.scripts;

      // 解析运行时依赖
      if (pkg.dependencies) {
        result.dependencies = this.parseDependencies(
          pkg.dependencies,
          "runtime"
        );
      }

      // 解析开发依赖
      if (pkg.devDependencies) {
        result.devDependencies = this.parseDependencies(
          pkg.devDependencies,
          "dev"
        );
      }

      // 解析 peer 依赖
      if (pkg.peerDependencies) {
        const peerDeps = this.parseDependencies(pkg.peerDependencies, "peer");
        result.dependencies.push(...peerDeps);
      }

      // 检测框架
      result.detectedFrameworks = this.detectFrameworks(
        result.dependencies,
        result.devDependencies
      );
      result.parseSuccess = true;
    } catch (error) {
      result.parseError =
        error instanceof Error ? error.message : "Unknown parse error";
    }

    return result;
  }

  private parseDependencies(
    deps: Record<string, string>,
    type: ParsedDependency["type"]
  ): ParsedDependency[] {
    return Object.entries(deps).map(([name, version]) => ({
      name,
      version,
      type,
      isFramework: KNOWN_FRAMEWORKS.has(name),
    }));
  }

  private detectFrameworks(
    deps: ParsedDependency[],
    devDeps: ParsedDependency[]
  ): string[] {
    const allDeps = [...deps, ...devDeps];
    return allDeps.filter((dep) => dep.isFramework).map((dep) => dep.name);
  }
}
```

#### 4.2 框架检测配置

```typescript
// src/services/github/parsers/framework-detector.ts

/**
 * 已知框架和库的白名单
 * 用于识别核心技术栈
 */
export const KNOWN_FRAMEWORKS = new Set([
  // Frontend Frameworks
  "react",
  "vue",
  "angular",
  "svelte",
  "solid-js",
  "preact",
  "next",
  "nuxt",
  "gatsby",

  // Backend Frameworks
  "express",
  "fastify",
  "koa",
  "hono",
  "nest",
  "hapi",
  "django",
  "flask",
  "fastapi",
  "rails",
  "laravel",
  "spring-boot",
  "gin",
  "echo",
  "actix-web",
  "rocket",

  // Mobile
  "react-native",
  "expo",
  "flutter",
  "ionic",
  "capacitor",

  // State Management
  "redux",
  "zustand",
  "mobx",
  "pinia",
  "vuex",
  "recoil",
  "jotai",

  // UI Libraries
  "tailwindcss",
  "styled-components",
  "emotion",
  "chakra-ui",
  "material-ui",
  "antd",

  // Build Tools
  "vite",
  "webpack",
  "esbuild",
  "rollup",
  "parcel",
  "turbo",

  // Testing
  "jest",
  "vitest",
  "mocha",
  "cypress",
  "playwright",
  "testing-library",

  // Databases
  "prisma",
  "drizzle-orm",
  "typeorm",
  "sequelize",
  "mongoose",

  // Other Notable
  "typescript",
  "graphql",
  "trpc",
  "zod",
  "docker",
  "kubernetes",
]);

/**
 * 框架分类映射
 */
export const FRAMEWORK_CATEGORIES: Record<string, string> = {
  react: "frontend",
  vue: "frontend",
  angular: "frontend",
  next: "fullstack",
  nuxt: "fullstack",
  express: "backend",
  fastify: "backend",
  hono: "backend",
  prisma: "database",
  "drizzle-orm": "database",
  // ... more mappings
};
```

#### 4.3 Cargo.toml 解析器 (Rust)

```typescript
// src/services/github/parsers/cargo-toml.ts

import type { ParsedTechStackFile, ParsedDependency } from "@shared/types";

// 简易 TOML 解析（仅解析 dependencies 部分）
export class CargoTomlParser implements ITechStackParser {
  readonly supportedTypes: TechStackFileType[] = ["Cargo.toml"];

  parse(
    content: string,
    fileType: TechStackFileType,
    repository: string
  ): ParsedTechStackFile {
    const result: ParsedTechStackFile = {
      repository,
      fileType,
      dependencies: [],
      devDependencies: [],
      detectedFrameworks: [],
      parsedAt: Date.now(),
      parseSuccess: false,
    };

    try {
      const decoded = Buffer.from(content, "base64").toString("utf-8");

      // 提取 [package] 信息
      const packageMatch = decoded.match(
        /\[package\][\s\S]*?name\s*=\s*"([^"]+)"/
      );
      if (packageMatch) {
        result.projectName = packageMatch[1];
      }

      const versionMatch = decoded.match(
        /\[package\][\s\S]*?version\s*=\s*"([^"]+)"/
      );
      if (versionMatch) {
        result.projectVersion = versionMatch[1];
      }

      // 提取 [dependencies]
      result.dependencies = this.extractDependencies(
        decoded,
        "[dependencies]",
        "runtime"
      );

      // 提取 [dev-dependencies]
      result.devDependencies = this.extractDependencies(
        decoded,
        "[dev-dependencies]",
        "dev"
      );

      // 检测 Rust 框架
      result.detectedFrameworks = this.detectRustFrameworks(
        result.dependencies
      );
      result.parseSuccess = true;
    } catch (error) {
      result.parseError =
        error instanceof Error ? error.message : "Unknown parse error";
    }

    return result;
  }

  private extractDependencies(
    content: string,
    sectionHeader: string,
    type: ParsedDependency["type"]
  ): ParsedDependency[] {
    const deps: ParsedDependency[] = [];
    const sectionIndex = content.indexOf(sectionHeader);

    if (sectionIndex === -1) return deps;

    // 查找到下一个 section 或文件结束
    const nextSectionMatch = content
      .slice(sectionIndex + sectionHeader.length)
      .match(/\n\[/);
    const sectionEnd = nextSectionMatch
      ? sectionIndex + sectionHeader.length + nextSectionMatch.index!
      : content.length;

    const sectionContent = content.slice(
      sectionIndex + sectionHeader.length,
      sectionEnd
    );

    // 解析依赖行
    const depRegex =
      /^(\w[\w-]*)\s*=\s*(?:"([^"]+)"|{[^}]*version\s*=\s*"([^"]+)"[^}]*})/gm;
    let match;
    while ((match = depRegex.exec(sectionContent)) !== null) {
      deps.push({
        name: match[1],
        version: match[2] || match[3] || "*",
        type,
        isFramework: RUST_FRAMEWORKS.has(match[1]),
      });
    }

    return deps;
  }

  private detectRustFrameworks(deps: ParsedDependency[]): string[] {
    return deps.filter((d) => RUST_FRAMEWORKS.has(d.name)).map((d) => d.name);
  }
}

const RUST_FRAMEWORKS = new Set([
  "actix-web",
  "actix-rt",
  "rocket",
  "axum",
  "warp",
  "hyper",
  "tokio",
  "async-std",
  "serde",
  "diesel",
  "sqlx",
  "sea-orm",
  "tauri",
  "dioxus",
  "yew",
  "leptos",
  "egui",
]);
```

### 5. 解析器工厂

```typescript
// src/services/github/parsers/index.ts

import type {
  TechStackFileType,
  TechStackFileData,
  ParsedTechStackFile,
} from "@shared/types";
import { PackageJsonParser } from "./package-json";
import { CargoTomlParser } from "./cargo-toml";
import { PyprojectTomlParser } from "./pyproject-toml";
import { RequirementsTxtParser } from "./requirements-txt";
import { GoModParser } from "./go-mod";
import { ComposerJsonParser } from "./composer-json";

/**
 * 技术栈文件解析器工厂
 */
export class TechStackParserFactory {
  private static parsers: Map<TechStackFileType, ITechStackParser> = new Map();

  static {
    // 注册所有解析器
    const packageJsonParser = new PackageJsonParser();
    const cargoTomlParser = new CargoTomlParser();
    const pyprojectTomlParser = new PyprojectTomlParser();
    const requirementsTxtParser = new RequirementsTxtParser();
    const goModParser = new GoModParser();
    const composerJsonParser = new ComposerJsonParser();

    this.parsers.set("package.json", packageJsonParser);
    this.parsers.set("Cargo.toml", cargoTomlParser);
    this.parsers.set("pyproject.toml", pyprojectTomlParser);
    this.parsers.set("requirements.txt", requirementsTxtParser);
    this.parsers.set("go.mod", goModParser);
    this.parsers.set("composer.json", composerJsonParser);
    // ... 更多解析器
  }

  /**
   * 获取对应文件类型的解析器
   */
  static getParser(fileType: TechStackFileType): ITechStackParser | null {
    return this.parsers.get(fileType) || null;
  }

  /**
   * 解析技术栈文件
   */
  static parse(file: TechStackFileData): ParsedTechStackFile | null {
    const parser = this.getParser(file.fileType);
    if (!parser) {
      return null;
    }

    return parser.parse(file.content, file.fileType, file.repository);
  }

  /**
   * 批量解析技术栈文件
   */
  static parseAll(files: TechStackFileData[]): ParsedTechStackFile[] {
    return files
      .map((file) => this.parse(file))
      .filter((result): result is ParsedTechStackFile => result !== null);
  }

  /**
   * 获取支持的文件类型列表
   */
  static getSupportedTypes(): TechStackFileType[] {
    return Array.from(this.parsers.keys());
  }
}
```

### 6. 集成到扩展数据服务

#### 6.1 修改 extended-fetch.ts

```typescript
// src/services/github/extended-fetch.ts

import { TechStackParserFactory } from './parsers';

// 在 fetchExtendedGitHubData 方法中添加解析步骤

async fetchExtendedGitHubData(
  username: string,
  repos: any[]
): Promise<GitHubExtendedData> {
  // ... 现有代码 ...

  // 4. Fetch tech stack files
  if (DATA_FETCH_CONSTANTS.INCLUDE_TECH_STACK_FILES) {
    console.log(`🔧 [ExtendedFetch] Fetching tech stack files`);
    const rawTechStackFiles = await this.fetchTechStackFiles(username, uniqueRepos);

    // 新增：解析技术栈文件
    console.log(`📦 [ExtendedFetch] Parsing tech stack files`);
    const parsedResults = TechStackParserFactory.parseAll(rawTechStackFiles);

    // 将解析结果附加到原始数据
    extendedData.techStackFiles = rawTechStackFiles.map(file => {
      const parsed = parsedResults.find(
        p => p.repository === file.repository && p.fileType === file.fileType
      );
      return {
        ...file,
        parsed,
      } as TechStackFileDataV2;
    });

    // 更新 techStackAnalysis 使用解析结果
    extendedData.techStackAnalysis = this.buildTechStackAnalysis(parsedResults);
  }

  // ... 现有代码 ...
}

/**
 * 基于解析结果构建技术栈分析
 */
private buildTechStackAnalysis(parsedFiles: ParsedTechStackFile[]): TechStackResult {
  const frameworkCounts = new Map<string, number>();
  const allDependencies = new Set<string>();

  for (const file of parsedFiles) {
    // 统计框架出现次数
    for (const framework of file.detectedFrameworks) {
      frameworkCounts.set(framework, (frameworkCounts.get(framework) || 0) + 1);
    }

    // 收集所有依赖
    for (const dep of file.dependencies) {
      if (dep.isFramework) {
        allDependencies.add(dep.name);
      }
    }
  }

  // 按出现频率排序
  const sortedFrameworks = Array.from(frameworkCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);

  return {
    primaryStack: sortedFrameworks.slice(0, 5).map(([name]) => ({
      name,
      category: FRAMEWORK_CATEGORIES[name] || 'other',
      importance: 'primary',
      confidence: 0.9,
    })),
    supportingTools: sortedFrameworks.slice(5).map(([name]) => ({
      name,
      category: FRAMEWORK_CATEGORIES[name] || 'other',
      importance: 'supporting',
      confidence: 0.8,
    })),
    confidence: parsedFiles.filter(f => f.parseSuccess).length / parsedFiles.length,
    sources: {
      techStackFiles: 0.85,
      readme: 0.15,
    },
  };
}
```

### 7. 数据库存储优化

由于解析后的数据相比原始 Base64 内容更加精简，可考虑：

**选项 A: 保留原始内容 + 新增解析字段（推荐）**

- 向后兼容
- 支持重新解析

**选项 B: 仅存储解析结果**

- 减少存储空间
- 丢失原始数据

推荐选项 A，无需数据库 Schema 变更，解析结果内嵌在 JSON 中：

```json
{
  "techStackFilesData": "[{\"repository\":\"...\",\"parsed\":{...},\"content\":\"...\"}]"
}
```

---

## 实施计划

### Phase 1: 核心解析器 (1 天)

- [ ] 创建 `src/services/github/parsers/` 目录结构
- [ ] 实现 `package.json` 解析器（覆盖 Node.js 生态）
- [ ] 实现框架检测器
- [ ] 编写单元测试

### Phase 2: 扩展解析器 (1 天)

- [ ] 实现 `Cargo.toml` 解析器 (Rust)
- [ ] 实现 `pyproject.toml` + `requirements.txt` 解析器 (Python)
- [ ] 实现 `go.mod` 解析器 (Go)
- [ ] 实现 `composer.json` 解析器 (PHP)

### Phase 3: 集成与优化 (0.5 天)

- [ ] 修改 `extended-fetch.ts` 集成解析流程
- [ ] 更新 `TechStackResult` 生成逻辑
- [ ] 验证 AI 分析模块输入数据质量

---

## 测试策略

### 单元测试

```typescript
// src/__tests__/services/github/parsers/package-json.test.ts

import { PackageJsonParser } from "@/services/github/parsers/package-json";

describe("PackageJsonParser", () => {
  const parser = new PackageJsonParser();

  it("should parse valid package.json", () => {
    const content = Buffer.from(
      JSON.stringify({
        name: "test-app",
        version: "1.0.0",
        dependencies: {
          react: "^18.0.0",
          "react-dom": "^18.0.0",
        },
        devDependencies: {
          typescript: "^5.0.0",
          vite: "^5.0.0",
        },
      })
    ).toString("base64");

    const result = parser.parse(content, "package.json", "user/repo");

    expect(result.parseSuccess).toBe(true);
    expect(result.projectName).toBe("test-app");
    expect(result.dependencies).toHaveLength(2);
    expect(result.devDependencies).toHaveLength(2);
    expect(result.detectedFrameworks).toContain("react");
  });

  it("should handle malformed JSON gracefully", () => {
    const content = Buffer.from("{ invalid json }").toString("base64");
    const result = parser.parse(content, "package.json", "user/repo");

    expect(result.parseSuccess).toBe(false);
    expect(result.parseError).toBeDefined();
  });
});
```

### 集成测试

使用真实的 GitHub 仓库数据进行端到端测试，验证：

1. 解析结果正确性
2. 框架检测准确率
3. 与 AI 分析模块的兼容性

---

## 预期收益

| 指标           | 改造前          | 改造后            |
| -------------- | --------------- | ----------------- |
| 技术栈识别精度 | ~70% (依赖 LLM) | ~95% (结构化解析) |
| 检测到的依赖数 | 0               | 20-100+ 每项目    |
| 版本信息可用性 | 无              | 完整              |
| LLM 调用需求   | 高              | 降低 50%          |
| 数据质量置信度 | 0.5             | 0.85+             |

---

## 风险与缓解

| 风险                  | 可能性 | 影响 | 缓解措施                      |
| --------------------- | ------ | ---- | ----------------------------- |
| 解析失败              | 中     | 低   | 保留原始内容，降级到 LLM 分析 |
| 性能影响              | 低     | 低   | 解析在内存中完成，耗时 <10ms  |
| TOML/其他格式解析复杂 | 中     | 低   | 优先实现 JSON 格式，逐步扩展  |

---

## 参考资料

- [package.json 规范](https://docs.npmjs.com/cli/v10/configuring-npm/package-json)
- [Cargo.toml 规范](https://doc.rust-lang.org/cargo/reference/manifest.html)
- [pyproject.toml 规范](https://peps.python.org/pep-0621/)
- [go.mod 规范](https://go.dev/ref/mod)

---

_文档版本: 1.0_
_创建日期: 2025-12-22_
_作者: AI Assistant_
