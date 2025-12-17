# AI 生成触发改造（waitUntil 异步任务模型）

| 字段    | 值          |
| ------- | ----------- |
| Version | 1.0         |
| Date    | 2025-12-16  |
| Status  | Implemented |

---

## 1. 背景与问题

当前 AI 分析/生成工作流在触发时会执行多阶段流水线（多次 LLM 调用）。如果把整条流水线放在同一个 HTTP 请求里同步 `await` 完成，会显著增加 Cloudflare Workers 在请求时长/资源限制下 **超时中断** 的概率。

在 Cloudflare Workers 中，**响应返回后继续执行的异步任务**需要通过 `ExecutionContext.waitUntil()` 绑定到请求生命周期，否则 Worker 可能提前终止，导致：

- 生成任务中途被杀，最终结果无法落库
- 记录长时间停留在 `generating`，直到被超时检测标记为 `failed`
- “静默触发”在高延迟/抖动下更容易出现偶发失败

本改造目标是：**trigger 接口快速返回**，同时把 pipeline 通过 `waitUntil` 安全地挂到请求生命周期中后台执行，从而降低“请求内同步执行”的超时失败风险。

---

## 2. 适用场景与约束

### 2.1 适用场景

- 日触发量低（如 10/day），单次平均时长短（如 10s），希望以最小改动把超时风险降下来
- 不引入 Queues/Workflows 等额外产品，优先“约定优于配置、代码量最小”

### 2.2 约束与局限

`waitUntil` 不是“可靠队列”：

- 适合 **秒级～十几秒** 的后台任务
- 不保证在极端长任务下 100% 完成（平台仍有资源/运行时限制）
- 没有天然的任务重试/恢复（需要应用层自行补偿）

如果未来任务时长显著增长、需要强一致的可靠执行与重试，建议升级到 **Cloudflare Workflows**（更像“真正的异步任务引擎”）。

---

## 3. 目标与非目标

### 3.1 目标

- `trigger` 端点 **快速返回**（不在请求内同步跑完整 pipeline）
- pipeline 通过 `waitUntil` 后台执行，尽量避免 Worker 提前终止
- 失败时能可靠落库为 `failed`，并由既有的 “generating 超时检测（5 分钟）” 兜底
- 前端继续沿用现有轮询 `/status` 机制，不引入新协议/复杂状态机

### 3.2 非目标

- 不引入 Queues/Workflows/DO 做可靠编排
- 不改造为 SSE 全链路实时进度（Pro 手动流式接口仍可保留）
- 不做自动重试（当前仍以“失败可重新触发 + 兜底超时检测”为主）

---

## 4. 总体设计

### 4.1 新的触发流程

```mermaid
sequenceDiagram
  participant FE as Frontend
  participant API as Worker API Route
  participant SVC as Brief/Portrait Service
  participant DB as D1
  participant LLM as LLM Provider

  FE->>API: POST /api/ai/*/trigger
  API->>SVC: trigger(..., syncMode=false, waitUntil)
  SVC->>DB: INSERT status=generating
  SVC-->>API: return {status: generating, id}
  API-->>FE: 200 OK (立即返回)
  Note over API,SVC: waitUntil(task) 挂载后台 pipeline
  SVC->>LLM: 多次 LLM 调用（pipeline）
  SVC->>DB: UPDATE status=done/failed + result
  FE->>API: GET /api/ai/*/status (轮询)
  API-->>FE: status done/failed + result
```

> **Portrait 阶段展示**：Portrait 在生成过程中会额外返回 `stage`（`analyzer/deepAnalysis/writer/critic`），前端可用它高亮真实阶段；对外 `status` 仍保持为 `generating` 以兼容旧逻辑。

### 4.2 关键原则

- **不要**在 `trigger` HTTP 请求中同步 `await` 完整 pipeline
- **必须**将后台 Promise 交给 `waitUntil`，避免 Worker 在响应后提前终止
- **状态落库优先**：先写入 `generating` 记录，再启动 pipeline，保证可观测与可恢复

---

## 5. 代码改动点（实现细节）

### 5.1 修改 API 路由：使用 waitUntil + 非阻塞 trigger

涉及端点：

- `POST /api/ai/brief/trigger`
- `POST /api/ai/portrait/trigger`

改动要点：

- `syncMode` 改为 `false`
- 传入 `c.executionCtx.waitUntil.bind(c.executionCtx)` 给 service

### 5.2 修改 Service：异步分支通过 waitUntil 调度 pipeline

涉及 Service：

- `BriefService.trigger(...)`
- `PortraitService.trigger(...)`

改动要点：

- 给 `trigger` 新增可选参数 `waitUntil?: (promise) => void`
- 在 `syncMode=false` 分支里创建 `task = runPipeline(...).catch(...)`
- 如果 `waitUntil` 存在，调用 `waitUntil(task)`；否则保持原逻辑（仅用于本地/非 Worker 场景）

### 5.3 兼容性说明

- `waitUntil` 参数是 **可选** 的，不影响现有其他调用方
- `trigger-sync` 等调试端点仍可使用 `syncMode=true` 保持同步执行

---

## 6. 失败处理与超时兜底

### 6.1 失败落库

pipeline 内部错误会更新记录为：

- `status=failed`
- `errorMessage=...`

### 6.2 “generating 卡住”兜底

系统已有兜底逻辑：

- `getStatus` 检测到 `generating` 且创建时间超过 5 分钟 → 自动标记为 `failed`

这能覆盖极端情况下（例如 Worker 被中断导致未写入最终状态）的“卡住”问题。

---

## 7. 观测与排障建议

### 7.1 日志（最低成本）

建议在以下位置保留/增强日志（当前已有大量 console.log）：

- trigger 收到请求与生成记录创建（包含 userId / id / reason）
- pipeline 开始/结束（成功/失败、耗时）
- 失败原因（LLM client 创建失败、LLM 调用失败、解析失败等）

### 7.2 指标（可选）

如果后续需要更系统的观测，可考虑：

- 统计每日触发次数、成功率、平均耗时、失败原因分布
- 监控 `generating -> failed(autodetected)` 的比例（它越高说明后台任务越容易中断）

---

## 8. 发布与回滚

### 8.1 发布步骤

1. 部署 Worker
2. 验证 trigger 请求是否能快速返回
3. 验证后台任务完成后状态可正确变为 `done`

### 8.2 回滚策略

如遇异常，可直接回滚到上一版本 Worker 部署（revert commit / rollback deployment）。

---

## 9. 测试清单（建议）

### 9.1 手工测试

- 触发 `POST /api/ai/brief/trigger`：
  - 响应应快速返回（不等待几十秒）
  - 轮询 `GET /api/ai/brief/status` 直到 `ready_prompt/done/failed`
- 触发 `POST /api/ai/portrait/trigger`：
  - 同上
- 模拟失败场景：
  - 配置错误的 LLM key 或断网，确保最终落库为 `failed`

### 9.2 回归检查

- Pro 侧流式接口（SSE）不受影响（仍为“请求内执行 + 连接保持”）
- 数据刷新（`/api/github/*`）触发的静默生成仍能后台执行，不阻塞主流程

---

## 10. 未来演进

如果平均任务时长从 ~10s 上升到几十秒/分钟级，或希望具备：

- 可靠执行（平台重启后继续）
- 自动重试
- 更强的可观测性与任务管理

建议升级为 Cloudflare Workflows（推荐）或 Queues/DO 编排的可靠异步模型。
