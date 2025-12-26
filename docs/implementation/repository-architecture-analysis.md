# 仓库架构分析技术方案

| 字段    | 值         |
| ------- | ---------- |
| Version | 1.0        |
| Date    | 2025-01-XX |
| Status  | 已实现     |

---

## 1. 概述

仓库架构分析是 AI 分析系统的重要组成部分，用于在运行时计算 `project_type` 和 `tech_stack_list` 分析项。该方案采用**运行时计算 + KV 缓存**的策略，不将分析结果存储到数据库。

### 1.1 核心特性

- **运行时计算**：分析结果在需要时从 `techStackFiles` 实时计算，不存储到数据库
- **KV 缓存**：`tech_stack_list` 缓存到 Cloudflare KV（7 天 TTL），`project_type` 不缓存
- **版本依赖检查**：缓存包含版本信息，确保与底层数据一致性
- **批量并行处理**：支持批量分析多个仓库，并行计算提升性能

### 1.2 架构图

```mermaid
flowchart TB
    subgraph Input["输入数据"]
        A1[techStackFiles] --> B1[按仓库分组]
    end

    subgraph Analysis["仓库架构分析"]
        B1 --> C1[RepositoryArchitectureService]
        C1 --> C2[文件解析器]
        C2 --> C3[规则引擎]
        C3 --> C4[RuleEngineResult<br/>架构信号]
    end

    subgraph Computation["分析计算服务"]
        C4 --> D1[AnalysisComputationService]
        D1 --> D2[getProjectType<br/>运行时计算，不缓存]
        D1 --> D3[getTechStack<br/>运行时计算 + KV缓存]
    end

    subgraph Cache["缓存层"]
        D3 --> E1[AnalysisCacheService]
        E1 --> E2[Cloudflare KV<br/>7天 TTL]
        E2 --> E3[版本检查<br/>extendedDataVersion<br/>analysisVersion<br/>taxonomyVersion]
    end

    subgraph Output["输出结果"]
        D2 --> F1[project_type: string[]]
        D3 --> F2[tech_stack_list: string[]]
    end

    Input --> Analysis
    Analysis --> Computation
    Computation --> Cache
    Computation --> Output
```

---

## 2. 核心服务

### 2.1 RepositoryArchitectureService

**文件位置**：`src/services/github/architecture/repository-analysis-service.ts`

**功能**：分析单个或多个仓库的架构信号

**方法**：

```typescript
// 分析单个仓库
async analyzeRepository(
  repository: string,
  techStackFiles: TechStackFileData[]
): Promise<RuleEngineResult>

// 批量分析多个仓库（并行）
async analyzeRepositories(
  repositories: Map<string, TechStackFileData[]>
): Promise<Map<string, RuleEngineResult>>
```

**实现流程**：

1. **文件解析**：使用 `TechStackParserFactory` 解析各种技术栈文件（`package.json`、`pyproject.toml`、`requirements.txt`、`Cargo.toml`、`go.mod` 等）
2. **规则引擎分析**：使用 `ArchitectureRuleEngine` 匹配规则，生成架构信号
3. **返回结果**：返回 `RuleEngineResult`，包含 `signals` 和 `evidence`

**性能**：单仓库分析 < 100ms，批量分析支持并行处理

---

### 2.2 AnalysisComputationService

**文件位置**：`src/services/github/architecture/analysis-computation-service.ts`

**功能**：基于仓库架构分析结果计算 `project_type` 和 `tech_stack_list`

**依赖注入**：

```typescript
constructor(
  cacheService: AnalysisCacheService,
  repositoryService: RepositoryArchitectureService,
  dataVersionService: DataVersionService
)
```

#### 2.2.1 getProjectType()

**功能**：计算项目类型（运行时计算，不缓存）

**输入**：

- `userId: string`
- `repositoryResults: Map<string, RuleEngineResult>`

**输出**：

```typescript
interface ProjectTypeResult {
  project_type: string[]; // Top 2 项目类型
  status: "success" | "insufficient_signals" | "fallback";
}
```

**计算流程**：

1. **信号聚合**：聚合所有仓库的架构信号，同一仓库中同一信号只计一次
2. **加载映射规则**：从配置文件加载信号到项目类型的映射规则
3. **权重计算**：根据信号分数、出现次数和权重倍数计算每个项目类型的权重
4. **排序输出**：按权重排序，输出 Top 2 项目类型

**性能**：< 50ms（纯算法计算，无 I/O）

#### 2.2.2 getTechStack()

**功能**：计算技术栈列表（运行时计算 + KV 缓存）

**输入**：

- `userId: string`
- `repositoryResults: Map<string, RuleEngineResult>`

**输出**：`string[]`（2-5 个技术栈）

**计算流程**：

1. **版本检查**：获取当前数据版本，检查 KV 缓存
2. **缓存命中**：如果缓存有效（版本匹配且未过期），直接返回
3. **缓存未命中**：计算技术栈：
   - 信号聚合（应用别名映射）
   - 信号统计和排序（Top 5）
   - 返回映射后的技术栈名称
4. **写入缓存**：将结果缓存到 KV，包含版本信息和过期时间

**缓存策略**：

- **缓存键格式**：`analysis_result:{userId}:{extendedDataVersion}`
- **版本检查**：`extendedDataVersion`、`analysisVersion`（2.0.0）、`taxonomyVersion`
- **TTL**：7 天

**性能**：

- 缓存命中：< 10ms
- 缓存未命中：< 100ms（纯算法计算，无 LLM 调用）

---

### 2.3 AnalysisCacheService

**文件位置**：`src/services/github/architecture/analysis-cache-service.ts`

**功能**：管理分析结果缓存（仅缓存 `tech_stack_list`）

**缓存数据结构**：

```typescript
interface AnalysisCacheData {
  techStackList: string[];
  extendedDataVersion: string;
  analysisVersion: string;
  taxonomyVersion?: string;
  expiresAt: number;
}
```

**方法**：

```typescript
// 获取缓存（包含版本检查）
async get(
  userId: string,
  extendedDataVersion: string,
  analysisVersion: string,
  taxonomyVersion: string
): Promise<string[] | null>

// 设置缓存
async set(
  userId: string,
  extendedDataVersion: string,
  analysisVersion: string,
  taxonomyVersion: string,
  techStackList: string[]
): Promise<void>

// 使缓存失效
async invalidate(userId: string, extendedDataVersion?: string): Promise<void>
```

**版本检查逻辑**：

1. 检查 `extendedDataVersion` 是否匹配
2. 检查 `analysisVersion` 是否匹配
3. 检查 `taxonomyVersion` 是否匹配
4. 检查 `expiresAt` 是否过期

如果任一检查失败，自动删除缓存并返回 `null`。

---

## 3. 在 AI 分析中的集成

### 3.1 Analyzer 阶段的使用

在 `PortraitAnalyzerModule` 中，仓库架构分析在 Analyzer 阶段执行：

```typescript
// 1. 按仓库分组技术栈文件
const repoFilesMap = new Map<string, TechStackFileData[]>();
for (const file of extendedData.techStackFiles) {
  const files = repoFilesMap.get(file.repository) || [];
  files.push(file);
  repoFilesMap.set(file.repository, files);
}

// 2. 批量分析仓库架构
const repositoryResults = await this.repositoryService.analyzeRepositories(
  repoFilesMap
);

// 3. 计算 project_type 和 tech_stack_list
const projectType = await this.computationService.getProjectType(
  userId,
  repositoryResults
);
const techStack = await this.computationService.getTechStack(
  userId,
  repositoryResults
);

// 4. 将结果添加到分析项
analysisItems.push({
  name: "project_type",
  value: projectType.project_type.join(", "),
  source: "algorithm",
  usedLLM: false,
});

analysisItems.push({
  name: "tech_stack_list",
  value: JSON.stringify(techStack),
  source: "algorithm",
  usedLLM: false,
});
```

### 3.2 服务初始化

在 `AnalysisService` 构造函数中初始化：

```typescript
constructor(d1: D1Database, bindings: AIBindings) {
  // 初始化架构分析服务
  this.repositoryService = new RepositoryArchitectureService();
  this.cacheService = new AnalysisCacheService(bindings.KV);

  // 初始化分析计算服务
  this.computationService = new AnalysisComputationService(
    this.cacheService,
    this.repositoryService,
    this.dataVersionService
  );
}
```

---

## 4. 配置与常量

### 4.1 缓存配置

**文件位置**：`src/shared/constants/analysis-cache.ts`

```typescript
export const ANALYSIS_CACHE_CONFIG = {
  KEY_PREFIX: "analysis_result:",
  TTL_SECONDS: 7 * 24 * 60 * 60, // 7 天
};
```

### 4.2 分析版本

- **analysisVersion**: `"2.0.0"`（表示移除 LLM 调用，直接使用信号聚合）
- **taxonomyVersion**: 从规则配置（`rules.json`）中获取

---

## 5. 性能指标

| 指标              | 目标值  | 说明                    |
| ----------------- | ------- | ----------------------- |
| 单仓库分析耗时    | < 100ms | 文件解析 + 规则引擎匹配 |
| 批量分析耗时      | < 500ms | 10 个仓库并行分析       |
| project_type 计算 | < 50ms  | 纯算法，无 I/O          |
| tech_stack 计算   | < 100ms | 纯算法，无 LLM 调用     |
| 缓存命中耗时      | < 10ms  | KV 读取                 |
| 缓存未命中耗时    | < 150ms | 计算 + 写入缓存         |

---

## 6. 错误处理

### 6.1 降级策略

- **仓库分析失败**：继续使用降级逻辑，不影响其他分析项
- **缓存读取失败**：直接计算，不阻塞流程
- **缓存写入失败**：记录日志，不影响计算结果返回

### 6.2 数据不足处理

- **无技术栈文件**：跳过仓库架构分析，`project_type` 和 `tech_stack_list` 返回空数组
- **无架构信号**：`project_type` 返回 `status: "insufficient_signals"`

---

## 7. 与 PRD 的对应关系

本技术方案对应以下 PRD：

- **PRD**: `docs/prd/repository-architecture-storage-and-analysis-prd.md`
- **用户故事**: US-1, US-2, US-3, US-4

---

## 8. 版本历史

| 版本 | 日期       | 变更内容                           |
| ---- | ---------- | ---------------------------------- |
| v1.0 | 2025-01-XX | 初始版本，实现运行时计算 + KV 缓存 |

---

## 附录

### A. 相关文件

- `src/services/github/architecture/repository-analysis-service.ts`
- `src/services/github/architecture/analysis-computation-service.ts`
- `src/services/github/architecture/analysis-cache-service.ts`
- `src/services/ai-analysis/pipeline/analyzer.ts`
- `src/shared/constants/analysis-cache.ts`

### B. 测试用例

参见：`docs/test-cases/repository-architecture-analysis-refactor-test-cases.md`
