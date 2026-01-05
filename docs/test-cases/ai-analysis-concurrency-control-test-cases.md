# 测试用例：AI 分析并发控制改进

| Field   | Value                                                    |
| ------- | -------------------------------------------------------- |
| PRD     | `2026-01-05-ai-analysis-concurrency-control-improvement-prd.md` |
| Version | 1.0                                                      |
| Date    | 2026-01-05                                               |
| Scope   | 分布式锁实现 + OpenRouter 429 错误处理改进                |

---

## 1. 测试环境与前置条件

- **环境**：本地开发环境 / Preview / Production
- **账号**：
  - **A（测试用户）**：用于并发测试
- **数据准备**：
  - 用户 A 有完整的 `userData` 和 `extendedData`
  - KV 存储可用
- **依赖服务**：
  - AI 分析管道正常运行
  - 数据库连接正常
  - KV 存储可用
  - OpenRouter API 可用（用于 429 错误测试）

---

## 2. 用例编号规则

- `CC-LOCK-*`：分布式锁相关
- `CC-API-*`：API 错误处理相关
- `CC-429-*`：OpenRouter 429 错误处理相关
- `CC-INT-*`：集成测试相关
- `CC-EDGE-*`：边界条件相关

---

## 3. 分布式锁测试用例

### CC-LOCK-001 正常获取锁并释放

- **前置**：用户 A 没有正在进行的分析任务
- **步骤**：
  1. 调用 `POST /api/ai/analysis/trigger`
  2. 等待分析完成
  3. 检查 KV 存储中的锁是否已释放
- **期望**：
  - 分析任务成功启动
  - 锁 Key `analysis:generating:{userId}` 在分析完成后被删除
  - 日志显示 "Lock acquired" 和 "Lock released"

### CC-LOCK-002 并发请求时第二个请求被拒绝

- **前置**：用户 A 没有正在进行的分析任务
- **步骤**：
  1. 同时发送两个 `POST /api/ai/analysis/trigger` 请求（间隔 < 100ms）
  2. 检查两个请求的响应
- **期望**：
  - 第一个请求返回 200，状态为 "generating"
  - 第二个请求返回 409，错误消息为 "Analysis already running"
  - 日志显示第二个请求的锁获取失败

### CC-LOCK-003 锁过期后可以重新获取

- **前置**：用户 A 有一个过期的锁（手动设置 KV，时间戳为 6 分钟前）
- **步骤**：
  1. 调用 `POST /api/ai/analysis/trigger`
  2. 检查请求是否成功
- **期望**：
  - 请求成功启动分析任务
  - 日志显示 "Stale lock detected" 和 "force releasing"
  - 新锁被正确设置

### CC-LOCK-004 锁在 runPipeline finally 中释放

- **前置**：用户 A 启动一个分析任务
- **步骤**：
  1. 启动分析任务
  2. 在分析过程中模拟错误（如 LLM 客户端创建失败）
  3. 检查锁是否被释放
- **期望**：
  - 即使分析失败，锁也在 `runPipeline()` 的 `finally` 块中被释放
  - 日志显示 "Lock released"

### CC-LOCK-005 KV 不可用时抛出错误

- **前置**：KV 存储不可用（模拟环境）
- **步骤**：
  1. 在 KV 不可用的环境中调用 `POST /api/ai/analysis/trigger`
- **期望**：
  - 抛出错误 "KV storage not available for distributed lock"
  - 不降级到数据库检查（保持一致性）

---

## 4. API 错误处理测试用例

### CC-API-001 并发冲突返回 409 状态码

- **前置**：用户 A 有一个正在进行的分析任务
- **步骤**：
  1. 发送 `POST /api/ai/analysis/trigger` 请求
  2. 检查响应状态码和错误消息
- **期望**：
  - 响应状态码为 409 (CONFLICT)
  - 响应体包含 `{ success: false, error: "Analysis already running" }`

### CC-API-002 其他错误返回 500 状态码

- **前置**：模拟其他类型的错误（如数据库连接失败）
- **步骤**：
  1. 在数据库不可用的环境中调用 `POST /api/ai/analysis/trigger`
  2. 检查响应状态码
- **期望**：
  - 响应状态码为 500 (INTERNAL_SERVER_ERROR)
  - 响应体包含错误消息

---

## 5. OpenRouter 429 错误处理测试用例

### CC-429-001 使用 Retry-After header 重试

- **前置**：OpenRouter API 返回 429 错误，包含 `Retry-After: 5` header
- **步骤**：
  1. 调用 OpenRouter Client 的 `chat()` 方法
  2. 模拟 429 响应（带 Retry-After header）
  3. 检查重试行为
- **期望**：
  - 第一次请求返回 429
  - 等待 5 秒后重试
  - 日志显示 "Rate limited (429), retrying after 5000ms (Retry-After header (5s))"
  - 最多重试 3 次

### CC-429-002 无 Retry-After header 时使用指数退避

- **前置**：OpenRouter API 返回 429 错误，不包含 `Retry-After` header
- **步骤**：
  1. 调用 OpenRouter Client 的 `chat()` 方法
  2. 模拟 429 响应（无 Retry-After header）
  3. 检查重试行为
- **期望**：
  - 第一次请求返回 429
  - 使用指数退避：第 1 次重试延迟 1s，第 2 次延迟 2s，第 3 次延迟 4s
  - 日志显示 "Rate limited (429), retrying after Xms (exponential backoff (no Retry-After header))"

### CC-429-003 Retry-After 值超过 60 秒时限制为 60 秒

- **前置**：OpenRouter API 返回 429 错误，包含 `Retry-After: 120` header
- **步骤**：
  1. 调用 OpenRouter Client 的 `chat()` 方法
  2. 模拟 429 响应（Retry-After: 120）
  3. 检查重试延迟
- **期望**：
  - 重试延迟被限制为 60 秒（而不是 120 秒）
  - 日志显示延迟为 60000ms

### CC-429-004 最大重试次数为 3 次

- **前置**：OpenRouter API 持续返回 429 错误
- **步骤**：
  1. 调用 OpenRouter Client 的 `chat()` 方法
  2. 模拟持续 429 响应（4 次）
  3. 检查重试次数和最终错误
- **期望**：
  - 总共尝试 4 次（初始 1 次 + 重试 3 次）
  - 第 4 次失败后抛出 `LLMClientError`，错误类型为 "rate_limited"
  - 日志显示 "Rate limited (429) after 4 attempts"

### CC-429-005 重试成功后返回正常响应

- **前置**：OpenRouter API 第 1 次返回 429，第 2 次返回 200
- **步骤**：
  1. 调用 OpenRouter Client 的 `chat()` 方法
  2. 模拟第 1 次 429 响应，第 2 次 200 响应
  3. 检查最终结果
- **期望**：
  - 第 1 次请求返回 429，等待后重试
  - 第 2 次请求成功，返回正常的 `ChatResponse`
  - 日志显示重试和成功信息

### CC-429-006 记录 429 错误日志

- **前置**：OpenRouter API 返回 429 错误
- **步骤**：
  1. 调用 OpenRouter Client 的 `chat()` 方法
  2. 模拟 429 响应
  3. 检查日志输出
- **期望**：
  - 日志包含时间戳（ISO 格式）
  - 日志包含重试延迟时间
  - 日志包含延迟来源（Retry-After header 或 exponential backoff）
  - 日志包含重试尝试次数
  - 最终失败时日志包含所有重试信息

---

## 6. 集成测试用例

### CC-INT-001 完整流程：并发请求 -> 锁保护 -> 429 重试

- **前置**：用户 A 没有正在进行的分析任务，OpenRouter API 可能返回 429
- **步骤**：
  1. 同时发送两个 `POST /api/ai/analysis/trigger` 请求
  2. 第一个请求启动分析任务
  3. 分析任务调用 OpenRouter API，遇到 429 错误
  4. 检查重试和最终结果
- **期望**：
  - 第二个请求立即返回 409
  - 第一个请求的分析任务正常进行
  - OpenRouter 429 错误被正确处理和重试
  - 分析任务最终完成或失败（但锁被释放）

### CC-INT-002 锁释放后可以重新触发分析

- **前置**：用户 A 完成一个分析任务（锁已释放）
- **步骤**：
  1. 调用 `POST /api/ai/analysis/trigger`
  2. 检查请求是否成功
- **期望**：
  - 请求成功启动新的分析任务
  - 锁被正确获取和释放

---

## 7. 边界条件测试用例

### CC-EDGE-001 锁 TTL 为 300 秒

- **前置**：检查锁配置
- **步骤**：
  1. 查看 `AnalysisService` 中的 `LOCK_TTL_SECONDS` 常量
- **期望**：
  - `LOCK_TTL_SECONDS` 值为 300（5 分钟）

### CC-EDGE-002 锁 Key 格式正确

- **前置**：检查锁 Key 格式
- **步骤**：
  1. 查看 `acquireLock()` 方法中的锁 Key 生成逻辑
- **期望**：
  - 锁 Key 格式为 `analysis:generating:{userId}`
  - 与画像服务的锁 Key 格式一致（除了前缀不同）

### CC-EDGE-003 Retry-After header 格式验证

- **前置**：OpenRouter API 返回无效的 Retry-After header
- **步骤**：
  1. 模拟 429 响应，Retry-After header 值为 "invalid"
  2. 检查重试行为
- **期望**：
  - 检测到无效的 Retry-After 值
  - 使用指数退避而不是无效值
  - 日志显示 "exponential backoff (invalid Retry-After: invalid)"

---

## 8. 验收检查清单

### 后端检查项

- [x] `AnalysisService` 已通过 `bindings.KV` 访问 KV 存储
- [x] `AnalysisService.trigger()` 方法在开始前获取分布式锁
- [x] 锁获取失败时抛出 `Error("Analysis already running")`
- [x] `AnalysisService.runPipeline()` 方法在 `finally` 块中释放锁
- [x] 锁 TTL 设置为 300 秒
- [x] API 路由（`analysis.ts`）将 `"Analysis already running"` 错误转换为 409 状态码
- [x] `OpenRouterClient.chat()` 方法正确处理 429 错误
- [x] 429 错误重试使用 `Retry-After` header（如果存在）
- [x] 429 错误重试使用指数退避（如果 Retry-After 不存在）
- [x] 重试延迟不超过 60 秒
- [x] 429 错误日志已记录

### 集成检查项

- [x] 与画像服务的锁机制保持一致
- [x] 不影响现有 API 接口
- [x] 错误码符合规范（409 用于并发冲突）
- [x] 日志格式统一

---

## 9. 测试执行记录

| 用例编号      | 执行日期 | 执行结果 | 备注 |
| ------------- | -------- | -------- | ---- |
| CC-LOCK-001   | -        | 待执行   | -    |
| CC-LOCK-002   | -        | 待执行   | -    |
| CC-LOCK-003   | -        | 待执行   | -    |
| CC-LOCK-004   | -        | 待执行   | -    |
| CC-LOCK-005   | -        | 待执行   | -    |
| CC-API-001    | -        | 待执行   | -    |
| CC-API-002    | -        | 待执行   | -    |
| CC-429-001    | -        | 待执行   | -    |
| CC-429-002    | -        | 待执行   | -    |
| CC-429-003    | -        | 待执行   | -    |
| CC-429-004    | -        | 待执行   | -    |
| CC-429-005    | -        | 待执行   | -    |
| CC-429-006    | -        | 待执行   | -    |
| CC-INT-001    | -        | 待执行   | -    |
| CC-INT-002    | -        | 待执行   | -    |
| CC-EDGE-001   | -        | 待执行   | -    |
| CC-EDGE-002   | -        | 待执行   | -    |
| CC-EDGE-003   | -        | 待执行   | -    |

---

## 10. 已知问题与限制

- 无

---

## 11. 后续优化建议

- 考虑添加 KV 统计功能，记录每日 429 错误次数（可选功能）
- 考虑添加监控仪表板，可视化 429 错误趋势

