# 测试用例：智能仓库筛选优化

| Field   | Value                                    |
| ------- | ---------------------------------------- |
| PRD     | `todo-1-smart-repository-filtering-prd.md` |
| Version | 1.0                                      |
| Date    | 2025-12-22                               |
| Scope   | 多维度评分 × 智能筛选 × 配置管理 × 性能优化 |

---

## 1. 测试环境与前置条件

- **环境**：本地开发环境 / Preview / Production
- **账号**：
  - **A（Free）**：无 Pro 订阅，有 GitHub 数据
  - **B（Pro）**：有有效 Pro 订阅，有 GitHub 数据
- **数据准备**：
  - 用户 A 和 B 各有至少一条 `githubExtendedDatas` 记录
  - `recentRepositoriesData` 和 `popularRepositoriesData` 包含多个仓库
  - 准备不同类型的测试仓库：
    - 高质量仓库：有描述、README、Topics、非 Fork、最近更新
    - 低质量仓库：无描述、无 README、Fork、很久未更新
    - 边界仓库：部分字段缺失、极端值（如超大 Star 数）
- **配置准备**：
  - `SMART_FILTER_CONFIG` 配置可修改
  - 支持通过环境变量或配置管理控制 `enabled` 开关

---

## 2. 用例编号规则

- `SRF-SCORE-*`：评分算法测试
- `SRF-FILTER-*`：筛选函数测试
- `SRF-INTEGRATION-*`：集成测试
- `SRF-CONFIG-*`：配置管理测试
- `SRF-PERF-*`：性能测试
- `SRF-EDGE-*`：边界情况测试
- `SRF-COMPAT-*`：兼容性测试
- `SRF-METRIC-*`：指标验证测试

---

## 3. 评分算法测试用例

### SRF-SCORE-001 热度评分：正常情况

- **前置**：仓库有 Star 和 Fork 数据
- **输入**：
  ```typescript
  {
    stargazers_count: 100,
    forks_count: 20,
    // ... 其他字段
  }
  ```
- **步骤**：
  1. 调用 `calculateRepoSmartScore()` 函数
  2. 验证热度评分部分
- **期望**：
  - 热度评分 = `min(25, log10(101) × 8 + log10(21) × 3)`
  - 热度评分在 0-25 范围内
  - 使用对数缩放，避免极端值影响

### SRF-SCORE-002 热度评分：极端值（超大 Star 数）

- **前置**：仓库有超大 Star 数
- **输入**：
  ```typescript
  {
    stargazers_count: 100000,
    forks_count: 5000,
    // ... 其他字段
  }
  ```
- **步骤**：
  1. 调用 `calculateRepoSmartScore()` 函数
  2. 验证热度评分
- **期望**：
  - 热度评分不超过 25 分（上限）
  - 对数缩放生效，不会因为 Star 数过大而占主导

### SRF-SCORE-003 热度评分：零值处理

- **前置**：仓库无 Star 和 Fork
- **输入**：
  ```typescript
  {
    stargazers_count: 0,
    forks_count: 0,
    // ... 其他字段
  }
  ```
- **步骤**：
  1. 调用 `calculateRepoSmartScore()` 函数
  2. 验证热度评分
- **期望**：
  - 热度评分 = `log10(1) × 8 + log10(1) × 3 = 0`
  - 不抛出异常（`+1` 防止 log(0)）

### SRF-SCORE-004 活跃度评分：最近更新

- **前置**：仓库最近有推送
- **输入**：
  ```typescript
  {
    pushed_at: new Date().toISOString(), // 今天
    // ... 其他字段
  }
  ```
- **步骤**：
  1. 调用 `calculateRepoSmartScore()` 函数
  2. 验证活跃度评分
- **期望**：
  - 活跃度评分 ≈ 25 分（最高分）
  - `daysSincePush = 0`，评分 = `25 - 0 × 0.1 = 25`

### SRF-SCORE-005 活跃度评分：长期未更新

- **前置**：仓库很久未更新
- **输入**：
  ```typescript
  {
    pushed_at: new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString(), // 1年前
    // ... 其他字段
  }
  ```
- **步骤**：
  1. 调用 `calculateRepoSmartScore()` 函数
  2. 验证活跃度评分
- **期望**：
  - 活跃度评分 = `max(0, 25 - 365 × 0.1) = 0`（最低分）
  - 不会出现负值

### SRF-SCORE-006 活跃度评分：pushed_at 缺失

- **前置**：仓库 `pushed_at` 字段缺失或为 null
- **输入**：
  ```typescript
  {
    pushed_at: null,
    // ... 其他字段
  }
  ```
- **步骤**：
  1. 调用 `calculateRepoSmartScore()` 函数
  2. 验证活跃度评分
- **期望**：
  - 按 365 天处理（默认值）
  - 活跃度评分 = 0
  - 不抛出异常

### SRF-SCORE-007 完整度评分：完整信息

- **前置**：仓库有描述、README（估算）、Topics
- **输入**：
  ```typescript
  {
    description: "这是一个完整的项目描述，长度超过10个字符",
    size: 50000, // > 1KB，估算有 README
    topics: ["react", "typescript", "nodejs", "web"],
    // ... 其他字段
  }
  ```
- **步骤**：
  1. 调用 `calculateRepoSmartScore()` 函数
  2. 验证完整度评分
- **期望**：
  - 描述得分：8 分（长度 > 10）
  - README 得分：10 分（size > 1KB）
  - Topics 得分：`min(7, 4 × 2) = 7` 分
  - 完整度评分 = 8 + 10 + 7 = 25 分（最高分）

### SRF-SCORE-008 完整度评分：部分信息缺失

- **前置**：仓库缺少部分信息
- **输入**：
  ```typescript
  {
    description: "", // 无描述
    size: 500, // < 1KB，估算无 README
    topics: ["react"], // 只有 1 个 topic
    // ... 其他字段
  }
  ```
- **步骤**：
  1. 调用 `calculateRepoSmartScore()` 函数
  2. 验证完整度评分
- **期望**：
  - 描述得分：0 分
  - README 得分：0 分
  - Topics 得分：`min(7, 1 × 2) = 2` 分
  - 完整度评分 = 0 + 0 + 2 = 2 分

### SRF-SCORE-009 完整度评分：描述长度边界

- **前置**：仓库描述长度刚好在边界值
- **输入**：
  ```typescript
  {
    description: "1234567890", // 刚好 10 个字符
    // ... 其他字段
  }
  ```
- **步骤**：
  1. 调用 `calculateRepoSmartScore()` 函数
  2. 验证描述得分
- **期望**：
  - 描述得分：0 分（长度 = 10，不满足 > 10）
  - 或根据实现：8 分（如果使用 >= 10）

### SRF-SCORE-010 完整度评分：Topics 数量上限

- **前置**：仓库有大量 Topics
- **输入**：
  ```typescript
  {
    topics: Array(10).fill("topic"), // 10 个 topics
    // ... 其他字段
  }
  ```
- **步骤**：
  1. 调用 `calculateRepoSmartScore()` 函数
  2. 验证 Topics 得分
- **期望**：
  - Topics 得分：`min(7, 10 × 2) = 7` 分（上限）
  - 不会超过 7 分

### SRF-SCORE-011 代码质量评分：有语言且非 Fork

- **前置**：仓库有主要语言且非 Fork
- **输入**：
  ```typescript
  {
    language: "TypeScript",
    fork: false,
    // ... 其他字段
  }
  ```
- **步骤**：
  1. 调用 `calculateRepoSmartScore()` 函数
  2. 验证代码质量评分
- **期望**：
  - 有语言得分：10 分
  - 非 Fork 得分：5 分
  - 代码质量评分 = 10 + 5 = 15 分（最高分）

### SRF-SCORE-012 代码质量评分：无语言或 Fork

- **前置**：仓库无语言或为 Fork
- **输入**：
  ```typescript
  {
    language: null,
    fork: true,
    // ... 其他字段
  }
  ```
- **步骤**：
  1. 调用 `calculateRepoSmartScore()` 函数
  2. 验证代码质量评分
- **期望**：
  - 有语言得分：0 分
  - 非 Fork 得分：0 分
  - 代码质量评分 = 0 分

### SRF-SCORE-013 相关性评分：用户拥有

- **前置**：仓库所有者为当前用户
- **输入**：
  ```typescript
  {
    full_name: "username/repo-name",
    owner: { login: "username" },
    // ... 其他字段
  }
  ```
- **步骤**：
  1. 调用 `calculateRepoSmartScore()`，传入 `username: "username"`
  2. 验证相关性评分
- **期望**：
  - 相关性评分 = 10 分（最高分）
  - 用户拥有的仓库优先展示

### SRF-SCORE-014 相关性评分：非用户拥有

- **前置**：仓库所有者不是当前用户
- **输入**：
  ```typescript
  {
    full_name: "other-user/repo-name",
    owner: { login: "other-user" },
    // ... 其他字段
  }
  ```
- **步骤**：
  1. 调用 `calculateRepoSmartScore()`，传入 `username: "username"`
  2. 验证相关性评分
- **期望**：
  - 相关性评分 = 0 分
  - 非用户拥有的仓库得分较低

### SRF-SCORE-015 综合评分：完整计算

- **前置**：仓库有完整信息
- **输入**：
  ```typescript
  {
    stargazers_count: 100,
    forks_count: 20,
    pushed_at: new Date().toISOString(),
    description: "完整描述",
    size: 50000,
    topics: ["react", "typescript"],
    language: "TypeScript",
    fork: false,
    full_name: "username/repo",
    owner: { login: "username" },
  }
  ```
- **步骤**：
  1. 调用 `calculateRepoSmartScore()`，传入 `username: "username"`
  2. 验证综合评分
- **期望**：
  - 热度评分：约 20 分
  - 活跃度评分：25 分
  - 完整度评分：约 20 分
  - 代码质量评分：15 分
  - 相关性评分：10 分
  - 最终评分 = 各维度加权平均，在 0-100 范围内
  - 评分保留一位小数

### SRF-SCORE-016 异常处理：repo 为 null

- **前置**：传入 null 仓库对象
- **输入**：`null`
- **步骤**：
  1. 调用 `calculateRepoSmartScore(null, "username")`
- **期望**：
  - 返回 0 分
  - 不抛出异常

### SRF-SCORE-017 异常处理：full_name 缺失

- **前置**：仓库缺少 `full_name` 字段
- **输入**：
  ```typescript
  {
    // 无 full_name 字段
    stargazers_count: 100,
    // ... 其他字段
  }
  ```
- **步骤**：
  1. 调用 `calculateRepoSmartScore()` 函数
- **期望**：
  - 返回 0 分
  - 不抛出异常

### SRF-SCORE-018 评分权重配置化

- **前置**：配置权重已修改
- **输入**：修改 `SMART_FILTER_CONFIG.weights` 配置
- **步骤**：
  1. 修改权重配置（如将热度权重改为 30%）
  2. 调用 `calculateRepoSmartScore()` 函数
  3. 验证评分计算
- **期望**：
  - 评分计算使用新的权重配置
  - 权重修改生效
  - 配置通过 `as const` 确保类型安全

---

## 4. 筛选函数测试用例

### SRF-FILTER-001 智能筛选：正常情况

- **前置**：有多个仓库需要筛选
- **输入**：
  - 仓库列表：10 个仓库
  - 用户名：`"username"`
  - 最大数量：`5`
- **步骤**：
  1. 调用 `smartFilterRepositories()` 函数
  2. 验证筛选结果
- **期望**：
  - 返回 5 个仓库（按评分降序）
  - 返回的仓库评分从高到低
  - 所有仓库都有评分

### SRF-FILTER-002 智能筛选：空列表

- **前置**：仓库列表为空
- **输入**：
  - 仓库列表：`[]`
  - 用户名：`"username"`
  - 最大数量：`5`
- **步骤**：
  1. 调用 `smartFilterRepositories()` 函数
- **期望**：
  - 返回空数组 `[]`
  - 不抛出异常

### SRF-FILTER-003 智能筛选：maxCount 为 0

- **前置**：有仓库列表，但 maxCount 为 0
- **输入**：
  - 仓库列表：10 个仓库
  - 用户名：`"username"`
  - 最大数量：`0`
- **步骤**：
  1. 调用 `smartFilterRepositories()` 函数
- **期望**：
  - 返回空数组 `[]`
  - 不抛出异常

### SRF-FILTER-004 智能筛选：maxCount 为负数

- **前置**：有仓库列表，但 maxCount 为负数
- **输入**：
  - 仓库列表：10 个仓库
  - 用户名：`"username"`
  - 最大数量：`-1`
- **步骤**：
  1. 调用 `smartFilterRepositories()` 函数
- **期望**：
  - 返回空数组 `[]`
  - 不抛出异常

### SRF-FILTER-005 智能筛选：maxCount 大于列表长度

- **前置**：仓库列表少于 maxCount
- **输入**：
  - 仓库列表：3 个仓库
  - 用户名：`"username"`
  - 最大数量：`10`
- **步骤**：
  1. 调用 `smartFilterRepositories()` 函数
- **期望**：
  - 返回 3 个仓库（全部返回）
  - 按评分降序排列

### SRF-FILTER-006 智能筛选：排序正确性

- **前置**：有多个不同质量的仓库
- **输入**：
  - 仓库列表：包含高质量和低质量仓库
  - 用户名：`"username"`
  - 最大数量：`10`
- **步骤**：
  1. 调用 `smartFilterRepositories()` 函数
  2. 验证排序顺序
- **期望**：
  - 返回的仓库按评分从高到低排序
  - 第一个仓库评分最高
  - 最后一个仓库评分最低（在返回列表中）

### SRF-FILTER-007 智能筛选：不修改原始列表

- **前置**：有仓库列表
- **输入**：
  - 仓库列表：10 个仓库
  - 用户名：`"username"`
  - 最大数量：`5`
- **步骤**：
  1. 保存原始列表的引用
  2. 调用 `smartFilterRepositories()` 函数
  3. 验证原始列表未被修改
- **期望**：
  - 返回新数组（不修改原数组）
  - 原始列表保持不变
  - 筛选结果不影响原始数据

---

## 5. 集成测试用例

### SRF-INTEGRATION-001 集成到现有流程：正常情况

- **前置**：`fetchAndCategorizeRepositories` 方法已集成智能筛选
- **输入**：用户名和原始仓库列表
- **步骤**：
  1. 调用 `fetchAndCategorizeRepositories()` 方法
  2. 验证筛选流程
  3. 验证输出结果
- **期望**：
  - 在基础过滤（已归档、无名称）之后执行智能筛选
  - 在分类（最近/热门）之前执行智能筛选
  - 输出 `{ recentRepos, popularRepos }` 格式正确
  - 返回的仓库已按评分排序

### SRF-INTEGRATION-002 集成到现有流程：配置开关启用

- **前置**：`SMART_FILTER_CONFIG.enabled = true`
- **输入**：用户名和原始仓库列表
- **步骤**：
  1. 调用 `fetchAndCategorizeRepositories()` 方法
  2. 验证使用智能筛选
- **期望**：
  - 使用智能评分排序
  - 日志输出 Top 5 仓库评分信息
  - 筛选结果符合预期

### SRF-INTEGRATION-003 集成到现有流程：配置开关禁用

- **前置**：`SMART_FILTER_CONFIG.enabled = false`
- **输入**：用户名和原始仓库列表
- **步骤**：
  1. 调用 `fetchAndCategorizeRepositories()` 方法
  2. 验证使用原有策略
- **期望**：
  - 使用原有排序策略（按时间/Star 排序）
  - 不执行智能评分
  - 输出格式与原有逻辑一致

### SRF-INTEGRATION-004 集成到现有流程：数据流完整性

- **前置**：完整的数据流
- **输入**：原始仓库列表
- **步骤**：
  1. 执行完整筛选流程
  2. 验证数据流
- **期望**：
  - 原始仓库 → 基础过滤 → 智能筛选 → 分类 → 输出
  - 每个步骤数据正确传递
  - 最终输出符合 `RepositoryDetailData` 类型

### SRF-INTEGRATION-005 集成到现有流程：错误处理一致性

- **前置**：模拟错误场景
- **输入**：包含异常数据的仓库列表
- **步骤**：
  1. 调用 `fetchAndCategorizeRepositories()` 方法
  2. 验证错误处理
- **期望**：
  - 错误处理与原有逻辑一致
  - 不抛出未捕获的异常
  - 错误信息清晰

---

## 6. 配置管理测试用例

### SRF-CONFIG-001 配置加载：正常情况

- **前置**：配置文件存在
- **步骤**：
  1. 导入 `SMART_FILTER_CONFIG` 配置
  2. 验证配置结构
- **期望**：
  - 配置加载成功
  - 包含 `enabled`、`weights`、`activityDecayPerDay`、`minDescriptionLength` 字段
  - 配置类型正确

### SRF-CONFIG-002 配置权重：默认值验证

- **前置**：使用默认配置
- **步骤**：
  1. 检查默认权重配置
- **期望**：
  - `weights.popularity: 0.25`
  - `weights.activity: 0.25`
  - `weights.completeness: 0.25`
  - `weights.codeQuality: 0.15`
  - `weights.relevance: 0.10`
  - 权重总和 = 1.0

### SRF-CONFIG-003 配置开关：动态切换

- **前置**：配置可通过环境变量或配置管理修改
- **步骤**：
  1. 修改 `enabled` 配置为 `false`
  2. 调用筛选函数
  3. 修改 `enabled` 配置为 `true`
  4. 再次调用筛选函数
- **期望**：
  - 配置修改生效
  - `enabled: false` 时使用原有策略
  - `enabled: true` 时使用智能筛选
  - 无需重启服务（如果支持）

### SRF-CONFIG-004 配置类型安全：as const 验证

- **前置**：配置使用 `as const`
- **步骤**：
  1. 尝试修改配置值
  2. 验证类型检查
- **期望**：
  - TypeScript 类型检查阻止直接修改
  - 配置不可变（编译时检查）
  - 类型定义正确

---

## 7. 性能测试用例

### SRF-PERF-001 评分计算性能：单个仓库

- **前置**：单个仓库评分计算
- **输入**：单个仓库对象
- **步骤**：
  1. 记录开始时间
  2. 调用 `calculateRepoSmartScore()` 函数
  3. 记录结束时间
- **期望**：
  - 计算耗时 < 1ms（单个仓库）
  - 性能稳定

### SRF-PERF-002 筛选性能：小规模列表

- **前置**：仓库列表规模较小（< 100）
- **输入**：50 个仓库
- **步骤**：
  1. 记录开始时间
  2. 调用 `smartFilterRepositories()` 函数
  3. 记录结束时间
- **期望**：
  - 筛选耗时 < 10ms
  - 性能可接受

### SRF-PERF-003 筛选性能：中等规模列表

- **前置**：仓库列表规模中等（100-500）
- **输入**：200 个仓库
- **步骤**：
  1. 记录开始时间
  2. 调用 `smartFilterRepositories()` 函数
  3. 记录结束时间
- **期望**：
  - 筛选耗时 < 50ms（符合 PRD 要求）
  - O(n log n) 排序复杂度

### SRF-PERF-004 筛选性能：大规模列表

- **前置**：仓库列表规模较大（> 500）
- **输入**：1000 个仓库
- **步骤**：
  1. 记录开始时间
  2. 调用 `smartFilterRepositories()` 函数
  3. 记录结束时间
- **期望**：
  - 筛选耗时 < 200ms
  - 性能随规模线性增长（非指数）

### SRF-PERF-005 集成性能：完整筛选流程

- **前置**：完整的 `fetchAndCategorizeRepositories` 流程
- **输入**：原始仓库列表
- **步骤**：
  1. 记录开始时间
  2. 执行完整筛选流程
  3. 记录结束时间
- **期望**：
  - 总耗时 < 100ms（包含基础过滤、评分、排序、分类）
  - 智能筛选部分耗时 < 50ms
  - 不影响整体性能

---

## 8. 边界情况测试用例

### SRF-EDGE-001 边界：所有字段缺失

- **前置**：仓库对象缺少大部分字段
- **输入**：
  ```typescript
  {
    full_name: "user/repo",
    // 其他字段缺失或为 null
  }
  ```
- **步骤**：
  1. 调用 `calculateRepoSmartScore()` 函数
- **期望**：
  - 返回最低评分（接近 0）
  - 不抛出异常
  - 各维度评分为 0 或最低值

### SRF-EDGE-002 边界：极端活跃度（刚推送）

- **前置**：仓库刚刚推送（几秒前）
- **输入**：
  ```typescript
  {
    pushed_at: new Date().toISOString(),
    // ... 其他字段
  }
  ```
- **步骤**：
  1. 调用 `calculateRepoSmartScore()` 函数
- **期望**：
  - 活跃度评分 = 25 分（最高）
  - 不出现计算错误

### SRF-EDGE-003 边界：极端活跃度（多年未更新）

- **前置**：仓库多年未更新
- **输入**：
  ```typescript
  {
    pushed_at: new Date(Date.now() - 10 * 365 * 24 * 60 * 60 * 1000).toISOString(), // 10年前
    // ... 其他字段
  }
  ```
- **步骤**：
  1. 调用 `calculateRepoSmartScore()` 函数
- **期望**：
  - 活跃度评分 = 0 分（最低）
  - 不会出现负值

### SRF-EDGE-004 边界：超大仓库大小

- **前置**：仓库大小非常大
- **输入**：
  ```typescript
  {
    size: 1000000000, // 1GB
    // ... 其他字段
  }
  ```
- **步骤**：
  1. 调用 `calculateRepoSmartScore()` 函数
- **期望**：
  - README 估算得分 = 10 分（上限）
  - 不出现计算错误

### SRF-EDGE-005 边界：Topics 数组为空

- **前置**：仓库无 Topics
- **输入**：
  ```typescript
  {
    topics: [],
    // ... 其他字段
  }
  ```
- **步骤**：
  1. 调用 `calculateRepoSmartScore()` 函数
- **期望**：
  - Topics 得分 = 0 分
  - 不抛出异常

### SRF-EDGE-006 边界：用户名匹配边界

- **前置**：仓库所有者名称与用户名大小写不同
- **输入**：
  ```typescript
  {
    full_name: "Username/repo",
    owner: { login: "Username" },
    // ... 其他字段
  }
  ```
- **步骤**：
  1. 调用 `calculateRepoSmartScore()`，传入 `username: "username"`（小写）
- **期望**：
  - 根据实现：相关性评分 = 10 分（如果大小写不敏感）
  - 或相关性评分 = 0 分（如果大小写敏感）
  - 行为明确且一致

---

## 9. 兼容性测试用例

### SRF-COMPAT-001 向后兼容：输出数据结构

- **前置**：智能筛选已集成
- **输入**：原始仓库列表
- **步骤**：
  1. 调用 `fetchAndCategorizeRepositories()` 方法
  2. 验证输出数据结构
- **期望**：
  - 输出格式与原有逻辑完全一致
  - `recentRepos` 和 `popularRepos` 类型为 `RepositoryDetailData[]`
  - 不新增字段，不删除字段
  - 前端无需修改即可使用

### SRF-COMPAT-002 向后兼容：API 接口签名

- **前置**：API 接口已更新
- **步骤**：
  1. 检查 API 接口签名
- **期望**：
  - API 接口签名不变
  - 请求参数不变
  - 响应格式不变（仅内部筛选逻辑变化）

### SRF-COMPAT-003 向后兼容：类型定义

- **前置**：类型定义已检查
- **步骤**：
  1. 检查 `RepositoryDetailData` 类型定义
- **期望**：
  - 类型定义不变
  - 不新增临时字段（如 `_smartScore`）到输出
  - TypeScript 类型检查通过

### SRF-COMPAT-004 向后兼容：配置开关回退

- **前置**：配置开关 `enabled: false`
- **输入**：原始仓库列表
- **步骤**：
  1. 调用 `fetchAndCategorizeRepositories()` 方法
  2. 验证使用原有策略
- **期望**：
  - 完全回退到原有排序逻辑
  - 输出结果与原有逻辑一致
  - 无性能影响

---

## 10. 指标验证测试用例

### SRF-METRIC-001 README 命中率：目标 ≥ 80%

- **前置**：智能筛选已启用，有多个仓库
- **输入**：筛选后的仓库列表
- **步骤**：
  1. 统计 `readmes.length`
  2. 统计 `recentRepos.length + popularRepos.length`
  3. 计算 README 命中率
- **期望**：
  - README 命中率 ≥ 80%（从当前 ~60% 提升）
  - 公式：`readmes.length / (recentRepos.length + popularRepos.length)`

### SRF-METRIC-002 空描述仓库占比：目标 ≤ 20%

- **前置**：智能筛选已启用
- **输入**：筛选后的仓库列表
- **步骤**：
  1. 统计无描述仓库数量（`description` 为空或 null）
  2. 统计总仓库数量
  3. 计算空描述仓库占比
- **期望**：
  - 空描述仓库占比 ≤ 20%
  - 高质量仓库优先被选中

### SRF-METRIC-003 Fork 仓库占比：目标 ≤ 10%

- **前置**：智能筛选已启用
- **输入**：筛选后的仓库列表
- **步骤**：
  1. 统计 Fork 仓库数量（`fork === true`）
  2. 统计总仓库数量
  3. 计算 Fork 仓库占比
- **期望**：
  - Fork 仓库占比 ≤ 10%
  - 非 Fork 仓库优先被选中

### SRF-METRIC-004 性能指标：筛选算法执行时间 < 50ms

- **前置**：智能筛选已启用
- **输入**：典型仓库列表（< 500 个仓库）
- **步骤**：
  1. 记录 `smartFilterRepositories` 执行时间
  2. 验证性能指标
- **期望**：
  - 筛选算法执行时间 < 50ms（典型场景）
  - 性能符合 PRD 要求

### SRF-METRIC-005 日志输出：Top 5 仓库评分

- **前置**：智能筛选已启用，有日志输出
- **输入**：筛选后的仓库列表
- **步骤**：
  1. 检查日志输出
  2. 验证日志内容
- **期望**：
  - 日志包含 Top 5 仓库的评分信息
  - 日志包含仓库名称和评分
  - 日志格式清晰易读
  - 便于后续权重调优

---

## 11. 回归测试用例

### SRF-REG-001 现有功能不受影响：仓库获取

- **前置**：智能筛选已集成
- **步骤**：
  1. 执行完整的仓库获取流程
  2. 验证其他功能
- **期望**：
  - 仓库获取功能正常
  - 其他筛选逻辑不受影响
  - 数据流完整

### SRF-REG-002 现有功能不受影响：前端展示

- **前置**：智能筛选已集成，前端已部署
- **步骤**：
  1. 访问前端页面
  2. 验证仓库展示
- **期望**：
  - 前端正常展示仓库列表
  - UI 不受影响
  - 数据展示正确

### SRF-REG-003 现有功能不受影响：API 响应

- **前置**：API 已更新
- **步骤**：
  1. 调用相关 API 接口
  2. 验证响应格式
- **期望**：
  - API 响应格式不变
  - 响应时间正常
  - 错误处理一致

---

## 12. 测试数据准备

### 12.1 高质量仓库数据

- **仓库 A**：
  - Star: 100, Fork: 20
  - 最近推送（1 天前）
  - 有描述（> 10 字符）
  - 有 README（size > 1KB）
  - 有 Topics（3 个）
  - 有语言（TypeScript）
  - 非 Fork
  - 用户拥有
- **预期评分**：高（> 80 分）

### 12.2 低质量仓库数据

- **仓库 B**：
  - Star: 0, Fork: 0
  - 很久未更新（1 年前）
  - 无描述
  - 无 README（size < 1KB）
  - 无 Topics
  - 无语言
  - 是 Fork
  - 非用户拥有
- **预期评分**：低（< 20 分）

### 12.3 边界仓库数据

- **仓库 C**：所有字段为 null 或缺失
- **仓库 D**：极端值（超大 Star 数、多年未更新）
- **仓库 E**：部分字段缺失（如无 `pushed_at`）

### 12.4 测试用户数据

- **用户 A（Free）**：有多个仓库，包含高质量和低质量
- **用户 B（Pro）**：有大量仓库（> 100 个），用于性能测试

---

## 13. 测试执行计划

### 13.1 测试阶段

1. **单元测试**：评分算法、筛选函数、配置管理
2. **集成测试**：与现有流程集成、数据流验证
3. **性能测试**：筛选性能、整体性能影响
4. **指标验证**：README 命中率、空描述占比、Fork 占比
5. **回归测试**：现有功能不受影响

### 13.2 测试优先级

- **P0（必须）**：
  - 评分算法核心逻辑（SRF-SCORE-001 至 SRF-SCORE-015）
  - 筛选函数基础功能（SRF-FILTER-001 至 SRF-FILTER-006）
  - 集成测试（SRF-INTEGRATION-001 至 SRF-INTEGRATION-003）
  - 指标验证（SRF-METRIC-001 至 SRF-METRIC-004）
- **P1（重要）**：
  - 异常处理（SRF-SCORE-016 至 SRF-SCORE-017）
  - 边界情况（SRF-EDGE-001 至 SRF-EDGE-006）
  - 性能测试（SRF-PERF-001 至 SRF-PERF-005）
  - 配置管理（SRF-CONFIG-001 至 SRF-CONFIG-004）
- **P2（一般）**：
  - 兼容性测试（SRF-COMPAT-001 至 SRF-COMPAT-004）
  - 回归测试（SRF-REG-001 至 SRF-REG-003）
  - 日志输出（SRF-METRIC-005）

### 13.3 测试环境

- **开发环境**：用于单元测试和快速验证
- **Preview 环境**：用于集成测试和性能测试
- **Production 环境**：用于最终验证（谨慎执行）

---

## 14. 验收标准

### 14.1 功能验收

- [ ] 所有 P0 测试用例通过
- [ ] 所有 P1 测试用例通过（性能测试允许 5% 误差）
- [ ] 评分算法正确实现（5 个维度，权重配置化）
- [ ] 筛选函数正确实现（排序、截取）
- [ ] 集成到现有流程正确
- [ ] 配置开关有效（可启用/禁用）

### 14.2 指标验收

- [ ] README 命中率 ≥ 80%（从 ~60% 提升）
- [ ] 空描述仓库占比 ≤ 20%
- [ ] Fork 仓库占比 ≤ 10%
- [ ] 筛选算法执行时间 < 50ms（典型场景）
- [ ] 日志输出 Top 5 仓库评分信息

### 14.3 兼容性验收

- [ ] 输出数据结构完全兼容（`RepositoryDetailData`）
- [ ] API 接口签名不变
- [ ] 配置开关 `enabled: false` 时正确回退
- [ ] 前端无需修改即可使用

### 14.4 质量验收

- [ ] 无 TypeScript 类型错误
- [ ] 无 Linter 错误
- [ ] 代码覆盖率 > 80%（核心逻辑）
- [ ] 无未捕获的异常
- [ ] 错误日志完整

---

## 15. 已知问题与限制

### 15.1 技术限制

- README 存在性通过仓库大小估算（`size > 1KB`），非 100% 准确
- 活跃度评分基于 `pushed_at`，不区分提交频率
- 评分权重需要根据实际效果调优

### 15.2 设计决策

- 评分不持久化，每次运行时计算（避免数据同步问题）
- 使用对数缩放处理 Star/Fork 数，避免极端值影响
- 配置使用 `as const` 确保类型安全，但支持通过环境变量修改

---

## 16. 附录

### 16.1 相关文档

- PRD：`docs/prd/todo-1-smart-repository-filtering-prd.md`
- 实现代码：`src/services/github/extended-fetch.ts`
- 配置定义：`src/shared/constants/github-extended-cache.ts`

### 16.2 测试工具

- 单元测试：Vitest
- 性能测试：性能分析工具
- 指标统计：自定义脚本
- 日志检查：日志查看工具

### 16.3 评分公式参考

```typescript
// 热度评分 (0-25)
popularityScore = min(25, log10(stars + 1) × 8 + log10(forks + 1) × 3)

// 活跃度评分 (0-25)
daysSincePush = (now - pushed_at) / (1000 × 60 × 60 × 24)
activityScore = max(0, min(25, 25 - daysSincePush × 0.1))

// 完整度评分 (0-25)
completenessScore = (hasDescription ? 8 : 0)
                  + (likelyHasReadme ? 10 : 0)  // size > 1KB
                  + min(7, topicsCount × 2)

// 代码质量评分 (0-15)
codeQualityScore = (hasLanguage ? 10 : 0) + (!isFork ? 5 : 0)

// 相关性评分 (0-10)
relevanceScore = isOwner ? 10 : 0

// 最终评分 (加权平均)
finalScore = (popularityScore × 0.25)
           + (activityScore × 0.25)
           + (completenessScore × 0.25)
           + (codeQualityScore × 0.15)
           + (relevanceScore × 0.10)
```

---

**文档版本：** 1.0
**最后更新：** 2025-12-22
**维护者：** [待补充]

