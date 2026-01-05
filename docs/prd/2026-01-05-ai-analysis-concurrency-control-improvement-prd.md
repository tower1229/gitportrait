# PRD: AI 分析并发控制改进（短期方案）

| 属性     | 值         |
| -------- | ---------- |
| 版本     | 1.0        |
| 状态     | 草稿       |
| 创建日期 | 2026-01-05 |
| 作者     | [待补充]   |
| 需求类型 | 纯后端     |
| 复杂度   | 中等       |

---

## 1. 概述

### 1.1 背景

根据并发限制调查报告（`docs/maintenance/concurrency-limits-investigation.md`），AI 分析服务当前存在以下问题：

1. **并发控制机制不完善**：AI 分析服务使用数据库状态检查来防止并发，存在竞态条件风险
2. **OpenRouter 错误处理不完善**：429 错误（速率限制）未正确处理 `Retry-After` header，可能导致不必要的重试失败
3. **缺乏监控**：无法追踪 OpenRouter 速率限制错误的发生频率

而 AI 画像服务已经实现了完善的分布式锁机制，可作为参考实现。

### 1.2 问题描述

**核心问题**：

1. **竞态条件风险**：AI 分析服务的并发控制依赖数据库查询，在并发请求时可能出现竞态条件，导致同一用户同时触发多个分析任务
2. **429 错误处理不当**：OpenRouter API 返回 429 错误时，通常会在 `Retry-After` header 中提供建议的重试时间，但当前实现未使用该 header，而是使用固定延迟，可能导致重试过早失败
3. **缺乏可观测性**：无法监控 OpenRouter 速率限制错误的发生频率，难以评估是否需要引入队列机制

### 1.3 解决方案概述

**短期方案（无需队列）**：

1. **AI 分析服务添加分布式锁**：参考 AI 画像服务的实现，使用 KV 存储实现分布式锁，防止同一用户的并发请求
2. **改进 OpenRouter 错误处理**：在 OpenRouter Client 中正确处理 429 错误，使用 `Retry-After` header 指导重试延迟
3. **添加监控指标**（可选）：记录 429 错误的发生频率，为后续决策提供数据支持

**设计原则**：

- 与画像服务保持一致：使用相同的锁机制和错误处理模式
- 最小化改动：只修改必要的代码，不影响现有功能
- 向后兼容：不改变现有 API 接口和错误码

---

## 2. 目标与指标

### 2.1 目标

| 编号 | 目标                               | 优先级   |
| ---- | ---------------------------------- | -------- |
| G1   | 消除 AI 分析服务的竞态条件风险     | 必须实现 |
| G2   | 改进 OpenRouter 429 错误的处理逻辑 | 必须实现 |
| G3   | 添加 429 错误监控（可选）          | 应该实现 |

### 2.2 非目标

- 不引入队列机制（短期方案）
- 不实现全局并发限制（短期方案）
- 不改变现有 API 接口和错误码格式
- 不修改前端代码

### 2.3 成功标准

| 标准 | 描述                                                         | 验证方式            |
| ---- | ------------------------------------------------------------ | ------------------- |
| S1   | AI 分析服务使用分布式锁防止并发                              | 代码审查 + 并发测试 |
| S2   | OpenRouter Client 正确处理 429 错误并使用 Retry-After header | 代码审查 + 单元测试 |
| S3   | 429 错误监控指标已记录（可选）                               | 代码审查 + 日志检查 |

---

## 3. 用户故事

### US-1: AI 分析服务使用分布式锁防止并发

**作为** 系统管理员
**我想要** AI 分析服务使用分布式锁防止同一用户的并发请求
**以便** 消除竞态条件风险，确保同一用户同时只能有一个分析任务

**验收标准：**

- [ ] AI 分析服务的 `trigger` 方法在开始分析前获取分布式锁
- [ ] 如果锁已被占用，抛出明确的错误（409 状态码）
- [ ] 分析任务完成后释放锁
- [ ] 锁 TTL 设置为 300 秒（5 分钟），覆盖分析任务的最长执行时间
- [ ] 实现与画像服务相同的锁获取/释放逻辑

**优先级：** 必须

### US-2: OpenRouter Client 正确处理 429 错误

**作为** 开发者
**我想要** OpenRouter Client 正确处理 429 错误并使用 `Retry-After` header
**以便** 提高重试成功率，减少不必要的失败

**验收标准：**

- [ ] 检测到 429 错误时，优先使用 `Retry-After` header 的值作为重试延迟
- [ ] 如果 `Retry-After` header 不存在，使用指数退避（1s, 2s, 4s）
- [ ] 最大重试次数为 3 次
- [ ] 重试延迟不超过 60 秒
- [ ] 记录重试日志（包括延迟时间和重试原因）

**优先级：** 必须

### US-3: 添加 429 错误监控（可选）

**作为** 系统管理员
**我想要** 监控 OpenRouter 429 错误的发生频率
**以便** 评估是否需要引入队列机制

**验收标准：**

- [ ] 在 OpenRouter Client 中记录 429 错误日志
- [ ] 使用 Cloudflare Analytics 或 KV 存储统计 429 错误次数
- [ ] 日志包含错误发生时间、重试延迟、最终结果等信息

**优先级：** 应该

---

## 4. 功能需求

| 编号 | 需求描述                            | 优先级   | 备注                    |
| ---- | ----------------------------------- | -------- | ----------------------- |
| F1   | AI 分析服务添加分布式锁实现         | 必须实现 | 参考画像服务实现        |
| F2   | OpenRouter Client 改进 429 错误处理 | 必须实现 | 使用 Retry-After header |
| F3   | 添加 429 错误监控（可选）           | 应该实现 | 使用日志或 Analytics    |

### F1: AI 分析服务分布式锁实现

**描述：** 在 `AnalysisService` 中实现分布式锁机制，参考 `PortraitImageService` 的实现

**实现细节：**

1. **KV 存储注入方式**：

   - **无需修改构造函数**：`AnalysisService` 构造函数已接收 `AIBindings` 参数，其中包含 `KV` 属性
   - 直接使用 `bindings.KV` 访问 KV 存储，无需额外注入
   - 参考代码：`src/services/ai-analysis/analysis-service.ts` 第 89 行构造函数和第 97 行已有 KV 使用示例

2. **锁配置**：

   - 锁 Key 前缀：`analysis:generating:`
   - 锁 TTL：300 秒（5 分钟），覆盖分析任务的最长执行时间
   - 使用 KV 存储实现
   - 锁 Value：存储时间戳（毫秒）的字符串形式，用于判断锁是否过期

3. **锁获取逻辑**：

   - 在 `trigger` 方法开始时获取锁（在检查数据库状态之前）
   - 检查锁是否存在且未过期：
     - 使用 `kv.get(lockKey)` 获取锁值
     - 如果锁存在，解析时间戳并计算锁的年龄
     - 如果锁年龄超过 TTL，视为过期，强制释放并获取新锁
     - 如果锁未过期，返回 false，表示锁已被占用
   - 如果锁不存在或已过期，使用 `kv.put(lockKey, timestamp, { expirationTtl: 300 })` 设置新锁
   - 参考实现：`src/services/portrait/image-service.ts` 第 1826-1862 行

4. **锁释放逻辑**：

   - **锁释放时机**：在 `runPipeline()` 方法的 `finally` 块中释放锁
   - 由于分析任务是异步执行的（使用 `waitUntil`），锁必须在异步任务完成后释放
   - 实现方式：
     ```typescript
     private async runPipeline(...): Promise<void> {
       try {
         // ... 执行分析任务
       } catch (error) {
         // ... 错误处理
       } finally {
         // 确保锁被释放
         await this.releaseLock(userId);
       }
     }
     ```
   - 参考实现：`src/services/portrait/image-service.ts` 第 993-1000 行（`runPromptGeneration` 的 `finally` 块）
   - 如果 `trigger` 方法在获取锁后、启动异步任务前发生同步错误，应在 `trigger` 方法的 `catch` 块中释放锁

5. **错误处理链**：
   - **Service 层**：如果获取锁失败，抛出 `Error("Analysis already running")`
   - **API 层**：在 `src/api/routes/analysis.ts` 的 `POST /trigger` 路由中捕获该错误，转换为 409 状态码
   - 错误处理代码示例：
     ```typescript
     // API 路由中
     catch (error) {
       if (error instanceof Error && error.message === "Analysis already running") {
         return errorResponse(c, HttpStatus.CONFLICT, error.message);
       }
       // ... 其他错误处理
     }
     ```

**输入：** `userId: string`

**输出：** `boolean`（是否成功获取锁）

**异常处理：**

- 锁已被占用：返回 false，上层抛出 `Error("Analysis already running")`
- KV 操作失败：记录错误日志，抛出异常（不降级到数据库检查，保持一致性）

### F2: OpenRouter Client 429 错误处理改进

**描述：** 在 `OpenRouterClient.chat` 方法中改进 429 错误处理，使用 `Retry-After` header

**实现细节：**

1. **重试逻辑**：

   - 最大重试次数：3 次
   - 初始延迟：使用 `Retry-After` header 的值（如果存在）
   - 退避策略：指数退避（1s, 2s, 4s）或 `Retry-After` 值
   - 最大延迟：60 秒

2. **Retry-After 处理**：

   - 检查 `response.headers.get('Retry-After')`
   - 如果存在，解析为整数（秒），转换为毫秒
   - 如果不存在，使用指数退避

3. **日志记录**：
   - 记录 429 错误发生
   - 记录重试延迟时间
   - 记录重试尝试次数
   - 记录最终结果（成功/失败）

**输入：** `response: Response`（fetch 响应对象）

**输出：** `Promise<ChatResponse>`

**异常处理：**

- `Retry-After` header 无效：使用指数退避
- 重试次数用尽：抛出 `LLMClientError`（retryable: true）
- 网络错误：抛出 `LLMClientError`（retryable: true）

### F3: 429 错误监控（可选）

**描述：** 记录 429 错误的发生频率和相关信息

**实现细节：**

1. **日志记录**：

   - 在 OpenRouter Client 中记录 429 错误
   - 包含时间戳、重试延迟、重试次数、最终结果

2. **统计信息**（可选）：

   - 使用 KV 存储记录每日 429 错误次数
   - Key: `stats:openrouter:429:{YYYY-MM-DD}`
   - Value: 错误次数（数字）

3. **指标查询**：
   - 提供内部 API 查询 429 错误统计（可选）
   - 或通过 Cloudflare Analytics 查看日志

**输入：** 429 错误发生时

**输出：** 日志记录 + KV 统计（可选）

**异常处理：**

- KV 写入失败：不影响主流程，仅记录错误日志

---

## 5. API 规范

> **注意**：本需求不改变现有 API 接口，但可能涉及错误码的调整。

### 5.1 错误码调整（如需要）

**当前行为：**

- AI 分析服务并发冲突时抛出 `Error("Analysis already running")`
- API 层（`src/api/routes/analysis.ts`）在第 193-199 行捕获所有错误并返回 500 状态码
- 未针对并发冲突错误做特殊处理

**建议行为：**

- 确保 API 层将并发冲突错误转换为 409 状态码
- 错误响应格式保持不变

**实现方式：**

在 `src/api/routes/analysis.ts` 的 `POST /trigger` 路由中，修改错误处理逻辑：

```typescript
analysis.post("/trigger", authMiddleware, async (c) => {
  try {
    // ... 现有逻辑
    const result = await analysisService.trigger(...);
    // ... 返回成功响应
  } catch (error) {
    console.error("[Analysis Route] Analysis trigger failed:", error);

    // 处理并发冲突错误
    if (error instanceof Error && error.message === "Analysis already running") {
      return errorResponse(
        c,
        HttpStatus.CONFLICT, // 409
        error.message
      );
    }

    // 其他错误返回 500
    return errorResponse(
      c,
      HttpStatus.INTERNAL_SERVER_ERROR,
      error instanceof Error ? error.message : "Failed to trigger analysis"
    );
  }
});
```

**错误响应示例：**

```typescript
// 409 并发冲突
{
  success: false;
  error: "Analysis already running";
}

// 500 其他错误
{
  success: false;
  error: "Failed to trigger analysis";
}
```

---

## 6. 依赖与集成

### 6.1 PRD 依赖关系

| 依赖 PRD | 交互点 | 本 PRD 职责 | 依赖方职责 |
| -------- | ------ | ----------- | ---------- |
| 无       | -      | -           | -          |

### 6.2 现有系统分析

**相关现有模块：**

- `src/services/ai-analysis/analysis-service.ts` - AI 分析服务（需要修改）
- `src/services/llm-clients/clients/openrouter.ts` - OpenRouter Client（需要修改）
- `src/services/portrait/image-service.ts` - 画像服务（参考实现）
- `src/api/routes/analysis.ts` - AI 分析 API 路由（可能需要调整错误处理）

**可复用组件：**

- `PortraitImageService.acquireLock()` - 锁获取逻辑（可参考）
- `PortraitImageService.releaseLock()` - 锁释放逻辑（可参考）
- `KVNamespaceLike` - KV 存储接口（已存在）

**需要修改的部分：**

1. `AnalysisService` 构造函数：**无需修改**，KV 已通过 `bindings.KV` 可用
2. `AnalysisService.trigger()` 方法：添加锁获取逻辑（在方法开始时）
3. `AnalysisService.runPipeline()` 方法：添加锁释放逻辑（在 `finally` 块中）
4. `OpenRouterClient.chat()` 方法：改进 429 错误处理，添加重试逻辑
5. `src/api/routes/analysis.ts`：修改错误处理，将 `"Analysis already running"` 错误转换为 409 状态码

### 6.3 技术依赖

| 依赖项             | 类型 | 说明                        |
| ------------------ | ---- | --------------------------- |
| KV 存储            | 现有 | 用于分布式锁实现            |
| Cloudflare Workers | 现有 | 运行环境                    |
| OpenRouter API     | 外部 | 需要支持 Retry-After header |

---

## 7. 技术可行性

### 7.1 技术方案概述

**分布式锁实现**：

1. **技术选型**：使用 Cloudflare KV 存储实现分布式锁
2. **实现方式**：参考画像服务的实现，使用相同的模式
3. **锁管理**：

   - 使用 KV 的 `put` 方法设置锁（带 TTL）
   - 使用 KV 的 `get` 方法检查锁是否存在
   - 使用 KV 的 `delete` 方法释放锁
   - 检查锁的时间戳以判断是否过期

4. **技术难点**：
   - KV 不支持原子操作，可能存在竞态条件（但在我们的场景中影响较小）
   - 需要正确处理锁过期的情况

**429 错误处理改进**：

1. **技术选型**：在 OpenRouter Client 中实现重试逻辑
2. **实现方式**：

   - 在 `chat` 方法中添加重试循环
   - 解析 `Retry-After` header
   - 使用 `setTimeout` 实现延迟

3. **技术难点**：
   - 需要正确处理 `Retry-After` header 的格式（可能是秒数或 HTTP 日期）
   - 需要平衡重试延迟和用户体验

**可行性结论**：✅ 技术上完全可行

### 7.2 数据模型

> **注意**：本需求不涉及数据库变更，只使用 KV 存储。

**KV 存储结构：**

| Key 格式                                   | Value 类型        | TTL    | 说明         |
| ------------------------------------------ | ----------------- | ------ | ------------ |
| `analysis:generating:{userId}`             | `string` (时间戳) | 300 秒 | 分布式锁     |
| `stats:openrouter:429:{YYYY-MM-DD}` (可选) | `string` (数字)   | 7 天   | 429 错误统计 |

---

## 8. 验收检查清单

### 8.1 后端检查项

- [ ] `AnalysisService` 已通过 `bindings.KV` 访问 KV 存储（无需修改构造函数）
- [ ] `AnalysisService.trigger()` 方法在开始前获取分布式锁
- [ ] 锁获取失败时抛出 `Error("Analysis already running")`
- [ ] `AnalysisService.runPipeline()` 方法在 `finally` 块中释放锁
- [ ] 锁 TTL 设置为 300 秒
- [ ] API 路由（`analysis.ts`）将 `"Analysis already running"` 错误转换为 409 状态码
- [ ] `OpenRouterClient.chat()` 方法正确处理 429 错误
- [ ] 429 错误重试使用 `Retry-After` header（如果存在）
- [ ] 429 错误重试使用指数退避（如果 Retry-After 不存在）
- [ ] 重试延迟不超过 60 秒
- [ ] 429 错误日志已记录（可选）
- [ ] 429 错误统计已实现（可选）
- [ ] 并发测试通过（同一用户同时触发多个分析请求）

### 8.2 集成检查项

- [ ] 与画像服务的锁机制保持一致
- [ ] 不影响现有 API 接口
- [ ] 错误码符合规范（409 用于并发冲突）
- [ ] 日志格式统一

---

## 9. 风险评估

| 风险                        | 可能性 | 影响 | 应对措施                                |
| --------------------------- | ------ | ---- | --------------------------------------- |
| KV 存储不可用               | 低     | 高   | 添加错误处理，降级到数据库状态检查      |
| 锁获取/释放失败             | 中     | 中   | 使用 try-finally 确保锁被释放，添加日志 |
| Retry-After header 格式异常 | 低     | 低   | 添加格式验证，失败时使用指数退避        |
| 重试延迟过长影响用户体验    | 低     | 中   | 限制最大延迟为 60 秒                    |
| 与现有代码冲突              | 低     | 中   | 充分测试，确保向后兼容                  |

---

## 10. 附录

### 10.1 外部参考

**参考实现：**

- `src/services/portrait/image-service.ts` - 画像服务的分布式锁实现
- `src/services/llm-clients/clients/openrouter.ts` - OpenRouter Client 的现有实现

**相关文档：**

- `docs/maintenance/concurrency-limits-investigation.md` - 并发限制调查报告
- `docs/implementation/ai-portrait-system.md` - AI 画像系统实现文档

### 10.2 术语表

| 术语        | 定义                                       |
| ----------- | ------------------------------------------ |
| 分布式锁    | 使用 KV 存储实现的锁机制，防止并发问题     |
| Retry-After | HTTP header，指示客户端在指定时间后重试    |
| TTL         | Time To Live，键值对的生存时间             |
| 竞态条件    | 多个请求同时执行时，由于时序问题导致的错误 |

### 10.3 变更记录

| 版本 | 日期       | 变更内容                                                |
| ---- | ---------- | ------------------------------------------------------- |
| 1.0  | 2026-01-05 | 初稿                                                    |
| 1.1  | 2026-01-05 | 补充必须内容：KV 注入方式、锁释放时机、API 错误处理实现 |
