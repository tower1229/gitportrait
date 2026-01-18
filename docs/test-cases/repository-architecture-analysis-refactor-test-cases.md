# 测试用例：仓库架构分析存储与综合分析重构

| Field   | Value                                                       |
| ------- | ----------------------------------------------------------- |
| PRD     | `repository-architecture-storage-and-analysis-prd.md`       |
| Plan    | `仓库架构分析存储与综合分析重构_2e980d05.plan.md`          |
| Version | 1.0                                                         |
| Date    | 2025-01-XX                                                  |
| Scope   | 代码清理 × 文件解析 × 规则引擎 × 运行时计算 × KV缓存 × 前端展示 |

---

## 1. 测试环境与前置条件

- **环境**：本地开发环境 / Preview / Production
- **账号**：
  - **A（Free）**：无 Pro 订阅，有 GitHub 数据
  - **B（Pro）**：有有效 Pro 订阅，有 GitHub 数据
- **数据准备**：
  - 用户 A 和 B 各有一条 `github_extended_datas` 记录
  - `techStackFiles` 包含多种文件类型：
    - `package.json`（Node.js 项目）
    - `pyproject.toml`（Python 项目）
    - `Cargo.toml`（Rust 项目）
    - `go.mod`（Go 项目）
  - 用户 B 的 `extendedData` 中包含旧的分析结果数据（用于验证清理）
- **KV 存储**：Cloudflare KV namespace 配置正确
- **LLM 服务**：
  - OpenRouter 或 AI Gateway 配置正确
  - 用于 `tech_stack_list` 分析的模型可用

---

## 2. 用例编号规则

- `RA-CLEANUP-*`：历史代码清理验证
- `RA-PARSER-*`：文件解析器测试
- `RA-RULE-*`：规则引擎测试
- `RA-REPO-*`：仓库架构分析服务测试
- `RA-CACHE-*`：KV 缓存服务测试
- `RA-COMPUTE-*`：分析计算服务测试
- `RA-ANALYZER-*`：分析器重构测试
- `RA-PIPELINE-*`：分析管道集成测试
- `RA-UI-*`：前端 UI 测试
- `RA-PERF-*`：性能测试
- `RA-INTEGRATION-*`：端到端集成测试

---

## 3. 历史代码清理测试用例

### RA-CLEANUP-001 类型定义清理验证

- **前置**：代码已清理完成
- **步骤**：
  1. 检查 `src/shared/types/core/github.ts`
  2. 验证 `GitHubExtendedData` 接口
  3. 验证 `GitHubExtendedDataRecord` 接口
- **期望**：
  - `GitHubExtendedData` 中不包含 `projectTypeAnalysis`、`techStackAnalysis`、`analysisMetadata` 字段
  - `GitHubExtendedDataRecord` 中不包含相应字段
  - `parseExtendedDataRecord` 函数中不包含分析结果解析逻辑
  - TypeScript 类型检查通过

### RA-CLEANUP-002 数据库 Schema 清理验证

- **前置**：数据库迁移已执行
- **步骤**：
  1. 检查 `src/services/db/schema.ts`
  2. 验证 `githubExtendedDatas` 表定义
  3. 查询数据库表结构
- **期望**：
  - Schema 中不包含 `projectTypeData`、`techStackData`、`analysisMetadata`、`analysisVersion`、`lastAnalyzedAt` 字段
  - 数据库表中相应字段已移除
  - 数据库迁移脚本已创建并执行

### RA-CLEANUP-003 数据库数据清理验证

- **前置**：数据库数据清理脚本已执行
- **步骤**：
  1. 查询 `github_extended_datas` 表
  2. 检查所有记录的 `projectTypeData`、`techStackData`、`analysisMetadata` 字段
- **期望**：
  - 所有记录的这些字段为 `NULL` 或不存在
  - 数据清理脚本执行成功，无错误

### RA-CLEANUP-004 序列化代码清理验证

- **前置**：代码已清理完成
- **步骤**：
  1. 检查 `src/services/github/extended-service.ts`
  2. 搜索 `serializeAnalysisResult` 函数
  3. 检查 `deserializeExtendedData` 函数
  4. 检查 `saveExtendedData` 方法
- **期望**：
  - `serializeAnalysisResult` 函数已移除
  - `deserializeExtendedData` 中不包含分析结果解析代码
  - `saveExtendedData` 中不包含分析结果存储逻辑

### RA-CLEANUP-005 初始化代码清理验证

- **前置**：代码已清理完成
- **步骤**：
  1. 检查 `src/services/github/extended-fetch.ts`
  2. 搜索分析结果相关的默认值初始化
- **期望**：
  - 不包含 `projectTypeAnalysis`、`techStackAnalysis`、`analysisMetadata` 的默认值初始化
  - 代码中无相关引用

### RA-CLEANUP-006 全局引用搜索验证

- **前置**：所有清理工作已完成
- **步骤**：
  1. 全局搜索 `projectTypeAnalysis`
  2. 全局搜索 `techStackAnalysis`
  3. 全局搜索 `analysisMetadata`
- **期望**：
  - 搜索结果仅出现在：
    - 注释中
    - 文档中
    - 测试用例中
  - 代码中无实际引用

---

## 4. 文件解析器测试用例

### RA-PARSER-001 package.json 解析：正常情况

- **前置**：`techStackFiles` 中包含有效的 `package.json` 文件
- **输入**：
  ```json
  {
    "repository": "user/repo",
    "name": "package.json",
    "fileType": "package.json",
    "content": "base64_encoded_content"
  }
  ```
- **步骤**：
  1. 调用 `TechStackParserFactory.parse()` 解析文件
  2. 验证解析结果
- **期望**：
  - 解析成功，返回 `ParsedTechStackFile`
  - `parsedContent.dependencies` 包含依赖列表
  - `parsedContent.devDependencies` 包含开发依赖列表
  - `parsedContent.scripts` 包含脚本对象

### RA-PARSER-002 package.json 解析：无效 JSON

- **前置**：`techStackFiles` 中包含无效的 `package.json` 文件
- **输入**：无效的 JSON 内容
- **步骤**：
  1. 调用解析器解析文件
  2. 验证错误处理
- **期望**：
  - 解析失败，返回错误或空结果
  - 不抛出未捕获的异常
  - 错误信息清晰

### RA-PARSER-003 pyproject.toml 解析：正常情况

- **前置**：`techStackFiles` 中包含有效的 `pyproject.toml` 文件
- **步骤**：
  1. 调用解析器解析文件
  2. 验证解析结果
- **期望**：
  - 解析成功，返回 `ParsedTechStackFile`
  - `parsedContent` 包含 Python 依赖信息

### RA-PARSER-004 Cargo.toml 解析：正常情况

- **前置**：`techStackFiles` 中包含有效的 `Cargo.toml` 文件
- **步骤**：
  1. 调用解析器解析文件
  2. 验证解析结果
- **期望**：
  - 解析成功，返回 `ParsedTechStackFile`
  - `parsedContent` 包含 Rust 依赖信息

### RA-PARSER-005 go.mod 解析：正常情况

- **前置**：`techStackFiles` 中包含有效的 `go.mod` 文件
- **步骤**：
  1. 调用解析器解析文件
  2. 验证解析结果
- **期望**：
  - 解析成功，返回 `ParsedTechStackFile`
  - `parsedContent` 包含 Go 模块依赖信息

### RA-PARSER-006 批量解析：多种文件类型

- **前置**：`techStackFiles` 包含多种文件类型
- **步骤**：
  1. 调用 `TechStackParserFactory.parseAll()` 批量解析
  2. 验证解析结果
- **期望**：
  - 所有支持的文件类型解析成功
  - 不支持的文件类型返回空结果或跳过
  - 解析结果数组长度正确

---

## 5. 规则引擎测试用例

### RA-RULE-001 规则加载：正常情况

- **前置**：`rules.json` 配置文件存在且格式正确
- **步骤**：
  1. 调用 `ArchitectureRuleEngine` 加载规则
  2. 验证规则加载结果
- **期望**：
  - 规则加载成功
  - 规则数量正确
  - 所有规则符合 `rules-json-specification.md` 规范

### RA-RULE-002 规则匹配：dependencies_any

- **前置**：规则引擎已加载，包含 `dependencies_any` 规则
- **输入**：解析后的 `package.json`，包含 `react` 依赖
- **步骤**：
  1. 调用规则引擎分析
  2. 验证匹配结果
- **期望**：
  - 规则匹配成功
  - 输出包含对应的 `ArchitectureSignal`
  - `signal.name` 正确
  - `signal.category` 正确（由规则定义）
  - `signal.score` 等于规则的 `weight`

### RA-RULE-003 规则匹配：dependencies_all

- **前置**：规则引擎已加载，包含 `dependencies_all` 规则
- **输入**：解析后的 `package.json`，包含所有必需的依赖
- **步骤**：
  1. 调用规则引擎分析
  2. 验证匹配结果
- **期望**：
  - 所有依赖都存在时，规则匹配成功
  - 缺少任一依赖时，规则不匹配

### RA-RULE-004 规则匹配：devDependencies_any

- **前置**：规则引擎已加载，包含 `devDependencies_any` 规则
- **输入**：解析后的 `package.json`，包含 `typescript` 开发依赖
- **步骤**：
  1. 调用规则引擎分析
  2. 验证匹配结果
- **期望**：
  - 规则匹配成功
  - 输出包含 `type_first` 信号（如果规则定义如此）

### RA-RULE-005 规则匹配：files_exist

- **前置**：规则引擎已加载，包含 `files_exist` 规则
- **输入**：`techStackFiles` 中包含 `Dockerfile`
- **步骤**：
  1. 调用规则引擎分析
  2. 验证匹配结果
- **期望**：
  - 规则匹配成功
  - 输出包含 `infra_ready` 信号（如果规则定义如此）

### RA-RULE-006 规则匹配：scripts_any

- **前置**：规则引擎已加载，包含 `scripts_any` 规则
- **输入**：解析后的 `package.json`，包含 `test` 脚本
- **步骤**：
  1. 调用规则引擎分析
  2. 验证匹配结果
- **期望**：
  - 规则匹配成功
  - 输出包含 `ci_ready` 信号（如果规则定义如此）

### RA-RULE-007 规则匹配：多条规则同时匹配

- **前置**：规则引擎已加载，包含多条规则
- **输入**：解析后的 `package.json`，同时满足多条规则条件
- **步骤**：
  1. 调用规则引擎分析
  2. 验证匹配结果
- **期望**：
  - 所有匹配的规则都输出信号
  - 信号数组包含所有匹配的信号
  - 不合并、不去重（由上层逻辑处理）

### RA-RULE-008 规则匹配：无规则匹配

- **前置**：规则引擎已加载
- **输入**：解析后的文件，不满足任何规则条件
- **步骤**：
  1. 调用规则引擎分析
  2. 验证匹配结果
- **期望**：
  - 返回空的 `signals` 数组
  - `evidence` 包含解析后的依赖和脚本信息

### RA-RULE-009 规则验证：无效规则格式

- **前置**：`rules.json` 包含无效的规则格式
- **步骤**：
  1. 尝试加载规则
  2. 验证错误处理
- **期望**：
  - 加载失败，抛出明确的错误
  - 错误信息说明问题所在

---

## 6. 仓库架构分析服务测试用例

### RA-REPO-001 单个仓库分析：正常情况

- **前置**：`RepositoryArchitectureService` 已初始化
- **输入**：单个仓库的 `techStackFiles`
- **步骤**：
  1. 调用 `analyzeRepository()` 方法
  2. 验证分析结果
- **期望**：
  - 返回 `RuleEngineResult`
  - `signals` 数组包含匹配的信号
  - `evidence` 包含触发规则的证据
  - 计算耗时 < 100ms

### RA-REPO-002 单个仓库分析：无 techStackFiles

- **前置**：`RepositoryArchitectureService` 已初始化
- **输入**：空的 `techStackFiles` 数组
- **步骤**：
  1. 调用 `analyzeRepository()` 方法
  2. 验证分析结果
- **期望**：
  - 返回 `RuleEngineResult`
  - `signals` 数组为空
  - `evidence` 包含空数组
  - 不抛出异常

### RA-REPO-003 批量仓库分析：正常情况

- **前置**：`RepositoryArchitectureService` 已初始化
- **输入**：10 个仓库的 `techStackFiles`
- **步骤**：
  1. 调用 `analyzeRepositories()` 方法
  2. 验证分析结果
- **期望**：
  - 返回 `Map<string, RuleEngineResult>`
  - Map 的 key 为仓库完整名称
  - 所有仓库分析完成
  - 计算耗时 < 1s（并行计算）

### RA-REPO-004 批量仓库分析：部分仓库失败

- **前置**：`RepositoryArchitectureService` 已初始化
- **输入**：10 个仓库，其中 2 个包含无效文件
- **步骤**：
  1. 调用 `analyzeRepositories()` 方法
  2. 验证分析结果
- **期望**：
  - 返回 `Map<string, RuleEngineResult>`
  - 8 个仓库分析成功
  - 2 个仓库返回空结果或错误标记
  - 不中断整个批量分析流程

### RA-REPO-005 验证不存储到数据库

- **前置**：分析服务已执行
- **步骤**：
  1. 调用 `analyzeRepository()` 或 `analyzeRepositories()`
  2. 查询数据库，检查是否有新的分析结果记录
- **期望**：
  - 数据库中没有新增分析结果记录
  - 分析结果仅在内存中计算，不持久化

---

## 7. KV 缓存服务测试用例

### RA-CACHE-001 缓存写入：正常情况

- **前置**：`AnalysisCacheService` 已初始化，KV namespace 可用
- **输入**：`tech_stack_list` 分析结果
- **步骤**：
  1. 调用 `set()` 方法写入缓存
  2. 验证缓存写入结果
- **期望**：
  - 缓存写入成功
  - 缓存键格式为 `analysis_result:{userId}:{extendedDataVersion}`
  - 缓存结构包含 `techStack`、`extendedDataVersion`、`analysisVersion`、`cachedAt`、`expiresAt`
  - TTL 设置为 7 天（604800 秒）

### RA-CACHE-002 缓存读取：正常情况（命中）

- **前置**：缓存中已有有效数据
- **步骤**：
  1. 调用 `get()` 方法读取缓存
  2. 验证读取结果
- **期望**：
  - 缓存读取成功
  - 返回 `CachedAnalysisResult`
  - `techStack` 数据正确
  - 响应时间 < 10ms

### RA-CACHE-003 缓存读取：版本不匹配（extendedDataVersion）

- **前置**：缓存中已有数据，但 `extendedDataVersion` 已变更
- **步骤**：
  1. 使用新的 `extendedDataVersion` 调用 `get()` 方法
  2. 验证缓存失效
- **期望**：
  - 缓存读取返回 `null`
  - 旧缓存被删除
  - 触发重新计算

### RA-CACHE-004 缓存读取：版本不匹配（analysisVersion）

- **前置**：缓存中已有数据，但 `analysisVersion` 已变更
- **步骤**：
  1. 使用新的 `analysisVersion` 调用 `get()` 方法
  2. 验证缓存失效
- **期望**：
  - 缓存读取返回 `null`
  - 旧缓存被删除
  - 触发重新计算

### RA-CACHE-005 缓存读取：缓存过期

- **前置**：缓存中已有数据，但已超过 TTL（7 天）
- **步骤**：
  1. 调用 `get()` 方法读取缓存
  2. 验证缓存失效
- **期望**：
  - 缓存读取返回 `null`
  - 过期缓存被删除
  - 触发重新计算

### RA-CACHE-006 缓存失效：主动失效

- **前置**：缓存中已有数据
- **步骤**：
  1. 调用 `invalidate()` 方法
  2. 验证缓存删除
- **期望**：
  - 缓存删除成功
  - 再次读取返回 `null`

### RA-CACHE-007 验证 project_type 不缓存

- **前置**：`AnalysisCacheService` 已初始化
- **步骤**：
  1. 尝试缓存 `project_type` 分析结果
  2. 验证缓存行为
- **期望**：
  - `set()` 方法不接受 `projectType` 参数
  - 缓存结构中不包含 `projectType` 字段
  - `project_type` 每次运行时计算

---

## 8. 分析计算服务测试用例

### RA-COMPUTE-001 project_type 计算：正常情况（有信号）

- **前置**：`AnalysisComputationService` 已初始化，有多个仓库的分析结果
- **输入**：`repositoryResults` 包含多个仓库的信号
- **步骤**：
  1. 调用 `getProjectType()` 方法
  2. 验证计算结果
- **期望**：
  - 返回 `{ project_type: string[], status: "success" }`
  - `project_type` 数组包含 1-2 个项目类型
  - 项目类型按权重排序（第一个为主类型）
  - 计算耗时 < 50ms
  - 不查询缓存

### RA-COMPUTE-002 project_type 计算：信号不足

- **前置**：`AnalysisComputationService` 已初始化，`repositoryResults` 为空或信号不足
- **输入**：空的 `repositoryResults` 或信号数量不足
- **步骤**：
  1. 调用 `getProjectType()` 方法
  2. 验证计算结果
- **期望**：
  - 返回 `{ project_type: [], status: "insufficient_signals" }`
  - 不返回误导性的默认值（如 "experimental"）

### RA-COMPUTE-003 project_type 计算：降级处理

- **前置**：`AnalysisComputationService` 已初始化，`repositoryResults` 为空
- **输入**：`extendedData` 包含语言统计信息
- **步骤**：
  1. 调用 `getProjectType()` 方法
  2. 验证降级逻辑
- **期望**：
  - 返回 `{ project_type: string[], status: "fallback" }`
  - 基于语言统计计算项目类型
  - 降级逻辑正确

### RA-COMPUTE-004 project_type 计算：多维度 confidence

- **前置**：`AnalysisComputationService` 已初始化
- **输入**：多个仓库的分析结果，部分有信号，部分无信号
- **步骤**：
  1. 调用 `getProjectType()` 方法
  2. 验证 confidence 计算
- **期望**：
  - confidence 使用多维度覆盖率计算
  - 信号覆盖率权重 0.6，仓库覆盖率权重 0.4
  - confidence 值在 0-1 范围内

### RA-COMPUTE-005 tech_stack_list 计算：正常情况（缓存未命中）

- **前置**：`AnalysisComputationService` 已初始化，缓存中无数据
- **输入**：`repositoryResults` 包含技术栈相关信号
- **步骤**：
  1. 调用 `getTechStack()` 方法
  2. 验证计算结果
- **期望**：
  - 返回 `TechStackResult`
  - `primaryStack` 包含 2-5 个技术栈名称
  - 技术栈名称来自信号白名单
  - LLM 调用成功
  - 结果缓存到 KV
  - 计算耗时 < 3s（包含 LLM 调用）

### RA-COMPUTE-006 tech_stack_list 计算：缓存命中

- **前置**：缓存中已有有效的 `tech_stack_list` 数据
- **步骤**：
  1. 调用 `getTechStack()` 方法
  2. 验证缓存使用
- **期望**：
  - 直接返回缓存结果
  - 不调用 LLM
  - 不重新计算
  - 响应时间 < 10ms

### RA-COMPUTE-007 tech_stack_list 计算：信号去重

- **前置**：`AnalysisComputationService` 已初始化
- **输入**：多个仓库，其中同一仓库中同一 signal 出现多次
- **步骤**：
  1. 调用 `getTechStack()` 方法
  2. 验证去重逻辑
- **期望**：
  - 同一仓库中同一 signal 只计一次
  - 去重策略为 "per-repo"
  - 信号统计正确

### RA-COMPUTE-008 tech_stack_list 计算：LLM 解析失败

- **前置**：`AnalysisComputationService` 已初始化，LLM 返回无效响应
- **输入**：`repositoryResults` 包含技术栈相关信号
- **步骤**：
  1. 调用 `getTechStack()` 方法
  2. 验证降级处理
- **期望**：
  - LLM 解析失败时，降级使用信号名称直接映射
  - 返回前 5 个信号名称作为技术栈
  - 不抛出异常

### RA-COMPUTE-009 tech_stack_list 计算：Post-process 校验

- **前置**：`AnalysisComputationService` 已初始化
- **输入**：LLM 返回的技术栈名称（包含 alias）
- **步骤**：
  1. 调用 `getTechStack()` 方法
  2. 验证 Post-process 校验
- **期望**：
  - LLM 输出的技术名称通过 alias 映射回标准名称
  - 不在白名单中的名称被过滤
  - 返回的技术栈名称都是标准化的

### RA-COMPUTE-010 tech_stack_list 计算：空信号

- **前置**：`AnalysisComputationService` 已初始化，无技术栈相关信号
- **输入**：`repositoryResults` 不包含 `framework` 或 `language` 类别的信号
- **步骤**：
  1. 调用 `getTechStack()` 方法
  2. 验证计算结果
- **期望**：
  - 返回 `TechStackResult`，`primaryStack` 为空数组
  - 或使用 `languageStats` 作为补充
  - 不抛出异常

---

## 9. 分析器重构测试用例

### RA-ANALYZER-001 analyzeProjectType 重构：正常情况

- **前置**：分析器已重构，分析管道已更新
- **输入**：`userData`、`extendedData`、`repositoryResults`
- **步骤**：
  1. 调用 `analyzeProjectType()` 函数
  2. 验证返回结果
- **期望**：
  - 返回 `{ project_type: string[], status: string }`
  - `project_type` 为数组格式（非字符串）
  - 使用新的计算服务，不读取 `extendedData.projectTypeAnalysis`

### RA-ANALYZER-002 buildTechStackPrompt 重构：正常情况

- **前置**：分析器已重构
- **输入**：`userData`、`extendedData`、`repositoryResults`
- **步骤**：
  1. 调用 `buildTechStackPrompt()` 函数
  2. 验证返回的 Prompt
- **期望**：
  - 返回的 Prompt 包含架构信号信息
  - Prompt 格式符合 PRD F3 要求
  - 使用 `repositoryResults` 中的信号，不读取 `extendedData.techStackAnalysis`

### RA-ANALYZER-003 分析管道集成：正常情况

- **前置**：分析管道已更新
- **输入**：完整的分析管道输入
- **步骤**：
  1. 执行分析管道
  2. 验证分析流程
- **期望**：
  - 先计算仓库分析结果（`RepositoryArchitectureService.analyzeRepositories`）
  - 将 `repositoryResults` 传递给 `analyzeProjectType` 和 `buildTechStackPrompt`
  - `project_type` 和 `tech_stack_list` 分析结果正确
  - 分析结果格式符合要求

---

## 10. 前端 UI 测试用例

### RA-UI-001 project_type 展示：新格式（数组）

- **前置**：前端组件已更新
- **输入**：`project_type` 为 `["web_application", "mobile_application"]`
- **步骤**：
  1. 渲染 `AnalyzerResults` 组件
  2. 验证展示效果
- **期望**：
  - 显示 2 个标签（badge）
  - 第一个标签使用 `badge-primary`（主类型）
  - 第二个标签使用 `badge-secondary`（次类型）
  - 标签文本为项目类型的中文或英文翻译

### RA-UI-002 project_type 展示：旧格式（JSON 字符串）降级

- **前置**：前端组件已更新，支持降级处理
- **输入**：`project_type` 为 `'["web_application"]'`（JSON 字符串）
- **步骤**：
  1. 渲染 `AnalyzerResults` 组件
  2. 验证降级处理
- **期望**：
  - 自动解析 JSON 字符串
  - 显示为标签形式
  - 降级处理正确

### RA-UI-003 project_type 展示：空数据

- **前置**：前端组件已更新
- **输入**：`project_type` 为 `[]` 或 `null`
- **步骤**：
  1. 渲染 `AnalyzerResults` 组件
  2. 验证占位文本
- **期望**：
  - 显示友好的占位文本（如 "暂无数据" 或 "数据不足，无法分析"）
  - 不显示错误信息

### RA-UI-004 tech_stack_list 展示：新格式（数组）

- **前置**：前端组件已更新
- **输入**：`tech_stack_list` 为 `["React", "TypeScript", "Node.js"]`
- **步骤**：
  1. 渲染 `AnalyzerResults` 组件
  2. 验证展示效果
- **期望**：
  - 显示 3 个标签（badge）
  - 所有标签使用 `badge-ghost` 或 `badge-outline`
  - 标签文本为技术栈名称

### RA-UI-005 tech_stack_list 展示：旧格式（JSON 字符串）降级

- **前置**：前端组件已更新，支持降级处理
- **输入**：`tech_stack_list` 为 `'["React", "TypeScript"]'`（JSON 字符串）
- **步骤**：
  1. 渲染 `AnalyzerResults` 组件
  2. 验证降级处理
- **期望**：
  - 自动解析 JSON 字符串
  - 显示为标签形式
  - 降级处理正确

### RA-UI-006 tech_stack_list 展示：空数据

- **前置**：前端组件已更新
- **输入**：`tech_stack_list` 为 `[]` 或 `null`
- **步骤**：
  1. 渲染 `AnalyzerResults` 组件
  2. 验证占位文本
- **期望**：
  - 显示友好的占位文本
  - 不显示错误信息

### RA-UI-007 中英文显示：中文 locale

- **前置**：前端组件已更新，支持国际化
- **输入**：`locale` 为 `"zh-CN"`，`project_type` 为 `["web_application"]`
- **步骤**：
  1. 渲染组件
  2. 验证文本显示
- **期望**：
  - 项目类型显示为中文（如 "Web 应用"）
  - 技术栈名称保持英文（如 "React"）

### RA-UI-008 中英文显示：英文 locale

- **前置**：前端组件已更新，支持国际化
- **输入**：`locale` 为 `"en-US"`，`project_type` 为 `["web_application"]`
- **步骤**：
  1. 渲染组件
  2. 验证文本显示
- **期望**：
  - 项目类型显示为英文（如 "Web Application"）
  - 技术栈名称保持英文

### RA-UI-009 响应式布局：小屏幕

- **前置**：前端组件已更新
- **输入**：多个标签需要展示
- **步骤**：
  1. 在小屏幕设备上渲染组件
  2. 验证布局
- **期望**：
  - 标签支持换行显示
  - 布局不溢出
  - 视觉样式符合 daisyUI 设计规范

---

## 11. 性能测试用例

### RA-PERF-001 单仓库分析性能

- **前置**：`RepositoryArchitectureService` 已初始化
- **输入**：单个仓库的 `techStackFiles`
- **步骤**：
  1. 记录开始时间
  2. 调用 `analyzeRepository()` 方法
  3. 记录结束时间
- **期望**：
  - 计算耗时 < 100ms
  - 性能稳定，无异常波动

### RA-PERF-002 批量仓库分析性能

- **前置**：`RepositoryArchitectureService` 已初始化
- **输入**：10 个仓库的 `techStackFiles`
- **步骤**：
  1. 记录开始时间
  2. 调用 `analyzeRepositories()` 方法
  3. 记录结束时间
- **期望**：
  - 计算耗时 < 1s
  - 并行计算生效
  - 性能随仓库数量线性增长（非指数）

### RA-PERF-003 project_type 计算性能

- **前置**：`AnalysisComputationService` 已初始化
- **输入**：多个仓库的分析结果
- **步骤**：
  1. 记录开始时间
  2. 调用 `getProjectType()` 方法
  3. 记录结束时间
- **期望**：
  - 计算耗时 < 50ms
  - 不涉及网络请求或数据库查询

### RA-PERF-004 tech_stack_list 计算性能：缓存命中

- **前置**：缓存中已有数据
- **步骤**：
  1. 记录开始时间
  2. 调用 `getTechStack()` 方法
  3. 记录结束时间
- **期望**：
  - 响应时间 < 10ms
  - 不调用 LLM

### RA-PERF-005 tech_stack_list 计算性能：缓存未命中

- **前置**：缓存中无数据
- **步骤**：
  1. 记录开始时间
  2. 调用 `getTechStack()` 方法（包含 LLM 调用）
  3. 记录结束时间
- **期望**：
  - LLM 调用耗时 < 3s
  - 总计算耗时 < 5s（包含信号聚合、LLM 调用、Post-process）

### RA-PERF-006 KV 缓存读写性能

- **前置**：KV namespace 可用
- **步骤**：
  1. 记录开始时间
  2. 执行缓存写入和读取操作
  3. 记录结束时间
- **期望**：
  - 缓存写入耗时 < 50ms
  - 缓存读取耗时 < 10ms
  - 性能稳定

---

## 12. 端到端集成测试用例

### RA-INTEGRATION-001 完整分析流程：正常情况

- **前置**：所有服务已初始化，用户有完整的 GitHub 数据
- **步骤**：
  1. 触发分析生成
  2. 验证分析流程
  3. 验证分析结果
- **期望**：
  - 分析流程正常执行
  - 仓库分析结果正确计算
  - `project_type` 和 `tech_stack_list` 分析结果正确
  - 分析结果格式符合要求
  - 前端正确展示分析结果

### RA-INTEGRATION-002 完整分析流程：数据不足

- **前置**：用户 GitHub 数据不足（techStackFiles 为空或很少）
- **步骤**：
  1. 触发分析生成
  2. 验证分析流程
  3. 验证分析结果
- **期望**：
  - 分析流程正常执行，不抛出异常
  - `project_type` 返回 `{ project_type: [], status: "insufficient_signals" }`
  - `tech_stack_list` 返回空数组或降级结果
  - 前端显示友好的占位文本

### RA-INTEGRATION-003 完整分析流程：缓存使用

- **前置**：用户已完成一次分析，缓存中有数据
- **步骤**：
  1. 再次触发分析生成（数据版本未变更）
  2. 验证缓存使用
- **期望**：
  - `tech_stack_list` 从缓存读取，不调用 LLM
  - `project_type` 重新计算（不缓存）
  - 分析结果正确
  - 性能提升明显

### RA-INTEGRATION-004 完整分析流程：数据版本变更

- **前置**：用户已完成一次分析，缓存中有数据，但数据版本已变更
- **步骤**：
  1. 更新用户的 `extendedData`（版本变更）
  2. 触发分析生成
  3. 验证缓存失效
- **期望**：
  - 缓存自动失效
  - `tech_stack_list` 重新计算
  - 分析结果基于新数据
  - 旧缓存被删除

### RA-INTEGRATION-005 完整分析流程：分析逻辑版本变更

- **前置**：用户已完成一次分析，缓存中有数据，但分析逻辑版本已变更
- **步骤**：
  1. 更新分析逻辑版本（如修改映射规则）
  2. 触发分析生成
  3. 验证缓存失效
- **期望**：
  - 缓存自动失效
  - `tech_stack_list` 使用新逻辑重新计算
  - 分析结果符合新逻辑

### RA-INTEGRATION-006 验证不存储到数据库

- **前置**：分析流程已执行
- **步骤**：
  1. 查询数据库，检查 `github_extended_datas` 表
  2. 验证分析结果存储
- **期望**：
  - `projectTypeData`、`techStackData`、`analysisMetadata` 字段为 `NULL` 或不存在
  - 分析结果仅存储在 KV 缓存中（`tech_stack_list`）或运行时计算（`project_type`）
  - 数据库不包含分析结果数据

---

## 13. 边界情况测试用例

### RA-EDGE-001 空 techStackFiles

- **前置**：用户的 `techStackFiles` 为空数组
- **步骤**：
  1. 执行分析流程
  2. 验证处理结果
- **期望**：
  - 不抛出异常
  - 返回空的分析结果
  - 状态为 `"insufficient_signals"`

### RA-EDGE-002 无效文件内容

- **前置**：`techStackFiles` 包含无效的文件内容（无法解析）
- **步骤**：
  1. 执行分析流程
  2. 验证错误处理
- **期望**：
  - 无效文件被跳过
  - 有效文件正常处理
  - 不中断整个分析流程

### RA-EDGE-003 超大文件

- **前置**：`techStackFiles` 包含超大文件（> 1MB）
- **步骤**：
  1. 执行分析流程
  2. 验证处理结果
- **期望**：
  - 文件解析正常（或合理限制）
  - 性能不受严重影响
  - 不导致内存溢出

### RA-EDGE-004 并发分析请求

- **前置**：同一用户同时发起多个分析请求
- **步骤**：
  1. 并发执行多个分析请求
  2. 验证处理结果
- **期望**：
  - 所有请求正常处理
  - 缓存正确共享
  - 不出现竞态条件

### RA-EDGE-005 KV 缓存服务不可用

- **前置**：KV namespace 不可用或连接失败
- **步骤**：
  1. 执行分析流程
  2. 验证降级处理
- **期望**：
  - 分析流程正常执行
  - `tech_stack_list` 每次重新计算（不缓存）
  - 不抛出未捕获的异常
  - 错误日志记录

### RA-EDGE-006 LLM 服务不可用

- **前置**：LLM 服务不可用或超时
- **步骤**：
  1. 执行分析流程
  2. 验证降级处理
- **期望**：
  - `tech_stack_list` 降级使用信号名称直接映射
  - 返回前 5 个信号名称
  - 不抛出未捕获的异常
  - 错误日志记录

---

## 14. 回归测试用例

### RA-REG-001 其他分析项不受影响

- **前置**：分析系统已重构
- **步骤**：
  1. 执行完整分析流程
  2. 验证其他分析项（如 `commit_density`、`language_diversity` 等）
- **期望**：
  - 其他分析项正常执行
  - 分析结果格式不变
  - 不受重构影响

### RA-REG-002 API 响应格式兼容

- **前置**：API 接口已更新
- **步骤**：
  1. 调用分析相关 API
  2. 验证响应格式
- **期望**：
  - API 响应格式正确
  - `project_type` 和 `tech_stack_list` 格式符合新规范
  - 其他字段不受影响

### RA-REG-003 前端其他功能不受影响

- **前置**：前端组件已更新
- **步骤**：
  1. 测试前端其他功能
  2. 验证功能正常
- **期望**：
  - 其他功能正常
  - 不受 UI 更新影响
  - 样式一致

---

## 15. 测试执行计划

### 15.1 测试阶段

1. **单元测试**：针对各个服务模块（文件解析器、规则引擎、缓存服务等）
2. **集成测试**：验证服务之间的集成
3. **端到端测试**：验证完整分析流程
4. **性能测试**：验证性能指标
5. **回归测试**：验证不影响现有功能

### 15.2 测试优先级

- **P0（必须）**：历史代码清理验证、核心功能测试、集成测试
- **P1（重要）**：边界情况测试、性能测试、前端 UI 测试
- **P2（一般）**：回归测试、文档验证

### 15.3 测试环境

- **开发环境**：用于单元测试和集成测试
- **Preview 环境**：用于端到端测试和性能测试
- **Production 环境**：用于回归测试（谨慎执行）

---

## 16. 测试数据准备

### 16.1 测试用户数据

- **用户 A**：Free 用户，GitHub 数据完整，包含多种文件类型
- **用户 B**：Pro 用户，GitHub 数据完整，包含多种文件类型
- **用户 C**：Free 用户，GitHub 数据不足（techStackFiles 很少）

### 16.2 测试仓库数据

- **仓库 1**：Node.js 项目，包含 `package.json`、`Dockerfile`、`test` 脚本
- **仓库 2**：Python 项目，包含 `pyproject.toml`、`requirements.txt`
- **仓库 3**：Rust 项目，包含 `Cargo.toml`
- **仓库 4**：Go 项目，包含 `go.mod`
- **仓库 5**：混合项目，包含多种文件类型

### 16.3 Mock 数据

- **规则引擎 Mock**：用于测试规则匹配逻辑
- **LLM Mock**：用于测试 LLM 调用和解析
- **KV Mock**：用于测试缓存逻辑

---

## 17. 测试验收标准

### 17.1 功能验收

- [ ] 所有 P0 测试用例通过
- [ ] 所有 P1 测试用例通过（性能测试允许 5% 误差）
- [ ] 历史代码清理验证通过
- [ ] 核心功能测试通过

### 17.2 性能验收

- [ ] 单仓库分析耗时 < 100ms
- [ ] 批量分析（10 个仓库）耗时 < 1s
- [ ] `project_type` 计算耗时 < 50ms
- [ ] `tech_stack_list` 缓存命中响应 < 10ms
- [ ] `tech_stack_list` LLM 调用耗时 < 3s

### 17.3 质量验收

- [ ] 无 TypeScript 类型错误
- [ ] 无 Linter 错误
- [ ] 代码覆盖率 > 80%（核心逻辑）
- [ ] 无未捕获的异常
- [ ] 错误日志完整

---

_文档版本: 1.0_
_创建日期: 2025-01-XX_
_最后更新: 2025-01-XX_
_作者: AI Assistant_

