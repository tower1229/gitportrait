# PRD: AI Portrait 三阶段独立超时与断点续传

| 属性     | 值         |
| -------- | ---------- |
| 版本     | 1.3        |
| 状态     | 草稿       |
| 创建日期 | 2026-01-02 |
| 作者     | [待补充]   |
| 需求类型 | 全栈       |
| 复杂度   | 中等       |

---

## 1. 概述

### 1.1 背景

当前 AI Portrait 生图流程的三个阶段（生成 prompt、生成图片、上传图片）共享同一个 30 秒 `waitUntil` 超时窗口，导致：

- 如果图片生成用了 25 秒，上传阶段只有 5 秒时间
- 如果图片生成用了 28 秒，上传阶段只有 2 秒时间
- 总时间（图片生成 + 上传）不能超过 30 秒

根据 Cloudflare Workers 的限制，单个 HTTP 请求的所有 `waitUntil()` 调用共享同一个 30 秒超时窗口，无法在单个 Worker 中连续执行三个各自耗时 30 秒的阶段。

### 1.2 问题描述

1. **超时窗口挤占**：图片生成和上传阶段共享 30 秒窗口，导致上传阶段时间不足
2. **任务中断无法续传**：如果任务在某个阶段中断，无法从中断位置继续执行
3. **页面刷新丢失进度**：前端刷新页面后，无法根据后端进度自动恢复生成流程

### 1.3 解决方案概述

采用 **HTTP 请求触发方案**，将三个阶段完全独立：

- **阶段 1：生成 prompt**（独立 HTTP 请求，30 秒窗口）
- **阶段 2：生成图片**（独立 HTTP 请求，30 秒窗口）
- **阶段 3：上传图片**（独立 HTTP 请求，30 秒窗口）

每个阶段完成后，通过前端轮询检测状态变化，主动调用 HTTP 请求触发下一阶段。每个阶段独立记录开始时间，独立检测超时，支持断点续传。

---

## 2. 目标与指标

### 2.1 目标

| 编号 | 目标                                                 | 优先级   |
| ---- | ---------------------------------------------------- | -------- |
| G1   | 实现三阶段独立超时，每个阶段都有独立的 30 秒超时窗口 | 必须实现 |
| G2   | 支持断点续传，任务中断后可以从中断位置继续执行       | 必须实现 |
| G3   | 支持页面刷新后自动恢复，根据后端进度实现断点续传     | 必须实现 |
| G4   | 每个阶段独立检测超时，超时后自动标记失败             | 必须实现 |
| G5   | 优化用户体验，减少因超时导致的生成失败               | 应该实现 |

### 2.2 非目标

- 不引入 Cloudflare Queues/Workflows 等额外服务（保持最小改动）
- 不改造为 SSE 全链路实时进度（保持现有轮询机制）
- 不实现自动重试（用户手动重试即可）
- 不优化生图模型本身的性能（假设各阶段耗时是固定值）

### 2.3 成功标准

| 标准           | 描述                                                          | 验证方式                   |
| -------------- | ------------------------------------------------------------- | -------------------------- |
| 三阶段独立超时 | 每个阶段都有独立的 30 秒超时窗口，不互相挤占                  | 测试各阶段独立超时检测逻辑 |
| 断点续传功能   | 任务中断后，可以从 `ready_prompt`、`ready_image` 状态继续执行 | 测试状态恢复逻辑           |
| 页面刷新恢复   | 前端刷新页面后，自动检测状态并触发下一阶段                    | 测试页面刷新后的状态恢复   |
| 超时检测准确性 | 每个阶段在 30 秒内未完成时，自动标记为失败                    | 测试各阶段的超时检测逻辑   |
| 用户体验改善   | 减少因超时导致的生成失败，提升生成成功率                      | 对比实施前后的生成成功率   |

---

## 3. 用户分析

### 3.1 目标用户

| 用户类型   | 特征                   | 核心需求                           |
| ---------- | ---------------------- | ---------------------------------- |
| 普通用户   | 使用免费版，偶尔生图   | 生图能顺利完成，超时后能重试       |
| Pro 用户   | 付费用户，频繁生图     | 生图稳定可靠，超时后能快速恢复     |
| 开发者用户 | 技术背景，理解系统限制 | 能看到详细的错误信息，便于排查问题 |

### 3.2 用户旅程

1. **入口** → 用户点击"生成画像"按钮
2. **操作** → 系统开始生成 prompt，前端显示"正在生成 Prompt"
3. **等待** → Prompt 生成完成，状态变为 `ready_prompt`
4. **自动触发** → 前端检测到状态变化，自动触发图片生成
5. **等待** → 图片生成完成，状态变为 `ready_image`
6. **自动触发** → 前端检测到状态变化，自动触发上传
7. **结果** → 上传完成，状态变为 `done`，显示生成的图片

**异常场景**：

- 如果某个阶段超时，状态变为 `failed`，用户可以看到错误信息并重试
- 如果页面刷新，前端会检测当前状态并自动触发下一阶段

---

## 4. 用户故事

### US-1: 三阶段独立超时

**作为** 用户
**我想要** 生图过程的三个阶段（生成 prompt、生成图片、上传图片）都有独立的 30 秒超时时间
**以便** 即使某个阶段耗时较长，也不会影响其他阶段的执行时间

**验收标准：**

- [ ] 每个阶段都有独立的 30 秒超时窗口
- [ ] 各阶段的超时检测互不干扰
- [ ] 超时后自动标记为失败，并记录错误信息

**优先级：** 必须

---

### US-2: 断点续传

**作为** 用户
**我想要** 任务在某个阶段中断后，可以从中断位置继续执行
**以便** 不需要重新开始整个生成流程

**验收标准：**

- [ ] 从 `ready_prompt` 状态可以继续执行图片生成
- [ ] 从 `ready_image` 状态可以继续执行上传
- [ ] 从 `failed` 状态可以重试（如果 prompt 已生成，从图片生成开始；如果图片已生成，从上传开始）

**优先级：** 必须

---

### US-3: 页面刷新后自动恢复

**作为** 用户
**我想要** 在生图过程中刷新页面后，系统能自动检测当前进度并继续执行
**以便** 不需要手动重新触发生成

**验收标准：**

- [ ] 页面刷新后，前端自动检测当前状态
- [ ] 如果状态是 `ready_prompt`，自动触发图片生成
- [ ] 如果状态是 `ready_image`，自动触发上传
- [ ] 如果状态是 `generating_prompt`、`generating_image`、`uploading`，继续轮询等待

**优先级：** 必须

---

## 5. 功能需求

| 编号 | 需求描述                                | 优先级   | 备注     |
| ---- | --------------------------------------- | -------- | -------- |
| F1   | 新增状态：`ready_prompt`、`ready_image` | 必须实现 |          |
| F2   | 统一入口 API + 后端自动判断             | 必须实现 | 核心功能 |
| F3   | 每个阶段独立记录开始时间                | 必须实现 |          |
| F4   | 每个阶段独立检测超时                    | 必须实现 |          |
| F5   | 配额规则：续传不消耗配额                | 必须实现 |          |
| F6   | 前端自动触发下一阶段                    | 必须实现 |          |
| F7   | 页面刷新后自动恢复流程                  | 必须实现 |          |

### F1: 新增状态

- **描述：** 新增两个中间状态，用于标识阶段完成，等待下一阶段触发

  - `ready_prompt`：Prompt 生成完成，等待触发图片生成
  - `ready_image`：图片生成完成，等待触发上传

- **状态流转：**

  ```
  generating_prompt → ready_prompt → generating_image → ready_image → uploading → done
  ```

- **异常处理：**

  - 任何阶段失败 → `failed`
  - 超时检测 → `failed`（带错误信息，记录 `failedStage`）

- **新增数据库字段：**

  ```typescript
  failedStage: "prompt" | "image" | "upload" | null; // 失败阶段标识
  ```

- **`failedStage` 设置规则：**

  | 失败场景                                | `failedStage` 值 | 续传时配额消耗 | 续传起始阶段       |
  | --------------------------------------- | ---------------- | -------------- | ------------------ |
  | Prompt 生成失败（LLM 调用失败、超时等） | `"prompt"`       | ✅ 消耗        | 从 prompt 重新开始 |
  | 图片生成失败（Image API 失败、超时等）  | `"image"`        | ❌ 不消耗      | 从 image 继续      |
  | 上传失败（R2 上传失败、超时等）         | `"upload"`       | ❌ 不消耗      | 从 upload 继续     |

  **设置时机：**

  - 在 `updatePortraitStatus(portraitId, "failed", errorMessage)` 时同时设置 `failedStage`
  - 超时检测触发失败时，根据当前状态推断 `failedStage`：
    - `generating_prompt` 超时 → `failedStage = "prompt"`
    - `generating_image` 超时 → `failedStage = "image"`
    - `uploading` 超时 → `failedStage = "upload"`

  **判断逻辑（后端）：**

  ```typescript
  // 判断续传是否消耗配额
  const shouldConsumeQuota = (portrait: Portrait) => {
    if (portrait.status !== "failed") return false;
    // 只有 prompt 阶段失败才需要消耗配额
    return portrait.failedStage === "prompt";
  };
  ```

---

### F2: 统一入口 API + 后端自动判断（核心功能）

- **描述：** 使用现有的 `POST /api/ai/portrait/generate-image` API 作为统一入口，后端自动判断当前任务状态并决定执行路径。前端无需关心是新生成还是续传，对用户完全透明。

- **核心设计原则：**

  1. **单一入口**：前端只调用一个 API，后端自动判断
  2. **智能续传**：根据任务状态自动从中断位置继续
  3. **配额友好**：续传操作不消耗配额
  4. **用户无感**：重试和新生成对用户表现一致

- **后端自动判断逻辑：**

  | 当前状态                               | 后端行为                 | 配额消耗  | `actionTaken`  |
  | -------------------------------------- | ------------------------ | --------- | -------------- |
  | 无记录 / `not_generated`               | 新建任务，从 prompt 开始 | ✅ 消耗   | `new`          |
  | `done`                                 | 直接返回已有结果         | ❌ 不消耗 | `already_done` |
  | `failed`（有 `movieWork`/`movieRole`） | 从图片生成阶段继续       | ❌ 不消耗 | `resumed`      |
  | `failed`（无 prompt 数据）             | 重新开始                 | ✅ 消耗   | `new`          |
  | `ready_prompt`                         | 从图片生成阶段继续       | ❌ 不消耗 | `resumed`      |
  | `ready_image`                          | 从上传阶段继续           | ❌ 不消耗 | `resumed`      |
  | `generating_*` / `uploading`（未超时） | 返回当前状态，正在处理中 | ❌ 不消耗 | `in_progress`  |
  | `generating_*` / `uploading`（已超时） | 标记失败，从失败位置恢复 | ❌ 不消耗 | `resumed`      |

- **实现伪代码：**

  ```typescript
  async generateImage(userId: string, isPro: boolean) {
    // 1. 查找用户最新的 portrait
    const latestPortrait = await findLatestPortrait(userId);

    if (!latestPortrait) {
      // 无记录，检查配额后创建新任务
      await this.checkAndConsumeQuota(userId, isPro);
      return this.createNewPortrait(userId, isPro);
    }

    // 2. 根据状态分流
    switch (latestPortrait.status) {
      case "done":
        return { ...latestPortrait, actionTaken: "already_done" };

      case "failed":
        if (latestPortrait.movieWork && latestPortrait.movieRole) {
          // Prompt 已生成，从图片生成继续（不消耗配额）
          return this.resumeFromImage(latestPortrait);
        } else {
          // 需要重新开始（检查并消耗配额）
          await this.checkAndConsumeQuota(userId, isPro);
          return this.createNewPortrait(userId, isPro);
        }

      case "ready_prompt":
        return this.resumeFromImage(latestPortrait);

      case "ready_image":
        return this.resumeFromUpload(latestPortrait);

      case "generating_prompt":
      case "generating_image":
      case "uploading":
        if (this.isTimedOut(latestPortrait)) {
          await this.markAsFailed(latestPortrait, "timeout");
          return this.resumeFromFailedStage(latestPortrait);
        } else {
          return { ...latestPortrait, actionTaken: "in_progress" };
        }
    }
  }
  ```

---

### F3: 独立记录开始时间

- **描述：**每个阶段独立记录开始时间，用于超时检测

- **数据库字段：**

  ```typescript
  promptGenerationStartedAt: number | null; // prompt 生成开始时间
  imageGenerationStartedAt: number | null; // 图片生成开始时间（已有）
  uploadStartedAt: number | null; // 上传开始时间
  ```

- **更新时机：**
  - `promptGenerationStartedAt`：状态变为 `generating_prompt` 时
  - `imageGenerationStartedAt`：状态变为 `generating_image` 时
  - `uploadStartedAt`：状态变为 `uploading` 时

---

### F4: 独立超时检测

- **描述：**每个阶段独立检测超时，超时后自动标记为失败

- **检测逻辑：**

  ```typescript
  // Prompt 生成超时检测
  if (status === "generating_prompt" && promptGenerationStartedAt) {
    const elapsed = Date.now() - promptGenerationStartedAt;
    if (elapsed > 30000) {
      // 标记为超时失败
    }
  }

  // 图片生成超时检测
  if (status === "generating_image" && imageGenerationStartedAt) {
    const elapsed = Date.now() - imageGenerationStartedAt;
    if (elapsed > 30000) {
      // 标记为超时失败
    }
  }

  // 上传超时检测
  if (status === "uploading" && uploadStartedAt) {
    const elapsed = Date.now() - uploadStartedAt;
    if (elapsed > 30000) {
      // 标记为超时失败
    }
  }
  ```

- **触发时机：**
  - 在 `GET /api/ai/portrait/status` 接口中检测
  - 在 `GET /api/ai/portrait/status/:id` 接口中检测

---

### F5: 配额规则：续传不消耗配额

- **描述：** 明确配额消耗规则，续传操作不消耗配额

- **配额规则表：**

  | 操作场景                                  | 配额消耗     | 说明             |
  | ----------------------------------------- | ------------ | ---------------- |
  | 首次生成（无历史记录）                    | ✅ 消耗 1 次 | 新任务           |
  | 从 `ready_prompt` 续传                    | ❌ 不消耗    | 续传             |
  | 从 `ready_image` 续传                     | ❌ 不消耗    | 续传             |
  | 从 `failed` 重试（image/upload 阶段失败） | ❌ 不消耗    | 续传             |
  | 从 `failed` 重试（prompt 阶段失败）       | ✅ 消耗 1 次 | 重新开始         |
  | `done` 状态再次调用                       | ❌ 不消耗    | 直接返回         |
  | 当前正在处理中                            | ❌ 不消耗    | 返回 in_progress |

- **实现要点：**
  - 配额检查和消耗仅在创建新任务时执行
  - 续传操作跳过配额检查
  - 使用 `failedStage` 字段判断是否需要重新消耗配额

---

### F6: 前端自动触发下一阶段

- **描述：** 前端轮询检测到中间状态后，自动调用统一入口 API 触发下一阶段

- **实现逻辑：**

  ```typescript
  useEffect(() => {
    // 检测到中间状态，自动触发下一阶段
    if (status === "ready_prompt" || status === "ready_image") {
      // 统一调用 generate-image API，后端自动判断从哪里继续
      apiPost("/api/ai/portrait/generate-image", {
        source: "portraitId",
        portraitId: currentPortraitId,
      });
    }
  }, [status, currentPortraitId]);
  ```

- **防重复触发：**
  - 使用状态标记（如 `hasTriggered`）+ `useRef` 双重保护防止 React StrictMode 重复触发
  - 后端检查状态是否匹配，防止并发问题
  - 后端返回 `actionTaken: "in_progress"` 时前端不重复触发

---

### F7: 页面刷新后自动恢复

- **描述：** 页面刷新后，前端自动检测当前状态并触发下一阶段

- **实现逻辑：**

  1. 页面加载时，调用 `GET /api/ai/portrait/status` 获取当前状态
  2. 如果状态是 `ready_prompt` 或 `ready_image`，自动调用 `generate-image` API
  3. 如果状态是 `generating_*` / `uploading`，继续轮询等待
  4. 如果状态是 `failed`，显示重试按钮

- **关键点：**
  - 必须在页面加载时立即检测，不要等待用户操作
  - 由于后端自动判断，前端不需要复杂的状态判断逻辑
  - 多标签页并发问题由后端分布式锁处理

---

### F8: 锁竞争恢复策略

- **描述：** 处理多标签页或网络问题导致的锁竞争场景

- **锁参数配置：**

  - 锁 Key 前缀：`portrait:generating:`
  - 锁 TTL：60 秒（Cloudflare KV 最小允许值）
  - 每个阶段超时：30 秒

- **锁与超时的关系：**
  | 场景 | 锁状态 | 阶段状态 | 处理方式 |
  | ---- | ------ | -------- | -------- |
  | 正常完成 | 主动释放 | done | 无需处理 |
  | 阶段超时（30s） | 仍持有（60s TTL） | failed | 等待锁过期或主动释放 |
  | 锁超时（60s） | 自动释放 | generating\_\* | 检测到超时，标记失败后可重试 |

- **前端锁竞争处理：**

  ```typescript
  // 收到 429 错误（并发限制）时的处理
  const handleLockConflict = (error: Error) => {
    if (
      error.message.includes("concurrent") ||
      error.message.includes("in progress")
    ) {
      // 场景1：同一用户在其他标签页正在生成
      // 显示提示，不自动重试
      showToast("正在其他窗口生成中，请稍候");

      // 场景2：上一次任务锁未释放（可能是网络问题）
      // 等待锁过期后自动重试（可选）
      // setTimeout(() => retryGeneration(), 30000);
    }
  };
  ```

- **后端锁竞争处理：**

  ```typescript
  // 在 generateImage 入口处检测陈旧锁
  const handleStaleLock = async (
    userId: string,
    currentStatus: PortraitStatus
  ) => {
    const STALE_THRESHOLD = 30 * 1000; // 30 秒

    if (
      currentStatus === "generating_image" ||
      currentStatus === "generating_prompt"
    ) {
      const startedAt = await getStageStartedAt(currentStatus);
      if (startedAt && Date.now() - startedAt > STALE_THRESHOLD) {
        // 任务已超时，释放陈旧锁允许重试
        await releaseLock(userId);
        await markAsFailed(portraitId, "timeout");
        console.log(`[Portrait] Released stale lock for user: ${userId}`);
      }
    }
  };
  ```

- **锁竞争恢复流程：**

  ```
  [用户触发生成]
        ↓
  [尝试获取锁] ─── 失败 ──→ [检查是否陈旧]
        ↓                         ↓
      成功                  是（>30s）→ [释放锁 + 标记失败] → [重新获取锁]
        ↓                         ↓
  [执行阶段]              否 → [返回 429: 正在生成中]
  ```

---

## 6. UI 交互规范

### 6.1 UI 状态矩阵

| 元素名称       | 可见条件               | 可用条件           | 文案/样式变化规则                                         |
| -------------- | ---------------------- | ------------------ | --------------------------------------------------------- |
| "生成画像"按钮 | 有可用配额时可见       | 未在生成中时可点击 | 可用时显示"生成画像"，生成中显示"生成中..."，禁用         |
| 步骤指示器     | 生成过程中可见         | 始终可见           | 根据当前状态高亮对应步骤                                  |
| "重试"按钮     | 状态为 `failed` 时可见 | 始终可点击         | 显示"重试"                                                |
| 进度提示       | 生成过程中可见         | 始终可见           | 根据状态显示"正在生成 Prompt"、"正在生成图片"、"正在上传" |

### 6.2 状态流转图

```
[初始状态]
  ↓ 点击"生成画像"
[generating_prompt]
  ↓ Prompt 生成完成
[ready_prompt]
  ↓ 前端自动触发（或页面刷新后自动触发）
[generating_image]
  ↓ 图片生成完成
[ready_image]
  ↓ 前端自动触发（或页面刷新后自动触发）
[uploading]
  ↓ 上传完成
[done]
  ↓ 显示图片

[异常分支]
  ↓ 任何阶段超时或失败
[failed]
  ↓ 用户点击"重试"
[根据失败位置继续]
  ↓ 恢复流程
```

### 6.3 加载与反馈

| 操作         | 加载态表现         | 成功反馈         | 失败反馈       |
| ------------ | ------------------ | ---------------- | -------------- |
| 生成 Prompt  | 步骤指示器高亮     | 自动进入下一阶段 | Toast 错误提示 |
| 生成图片     | 步骤指示器高亮     | 自动进入下一阶段 | Toast 错误提示 |
| 上传图片     | 步骤指示器高亮     | 显示生成的图片   | Toast 错误提示 |
| 页面刷新恢复 | 无（后台自动处理） | 继续生成流程     | Toast 错误提示 |

---

## 7. API 规范

### 7.1 接口定义

#### `POST /api/ai/portrait/generate-image`（增强）

- **认证：** Required
- **权限：** 所有用户
- **核心变更：** 统一入口 + 后端自动判断，支持新生成和断点续传

**Request Body:**

```typescript
{
  source?: "brief" | "portraitId";  // 可选，默认 "brief"
  portraitId?: string;              // source 为 "portraitId" 时必填
}
```

**Response（增强）：**

```typescript
{
  success: boolean;
  data: {
    portraitId: string;
    status: PortraitStatus;
    remainingQuota: number;
    // 新增字段：告知前端当前执行的操作类型
    actionTaken: "new" | "resumed" | "already_done" | "in_progress";
    // 如果是续传，从哪个阶段继续
    resumedFrom?: "prompt" | "image" | "upload";
    // 是否消耗了配额
    quotaConsumed: boolean;
  };
  error?: string;
}
```

**`actionTaken` 字段说明：**

| 值             | 含义                 | 配额消耗 |
| -------------- | -------------------- | -------- |
| `new`          | 创建了新任务         | ✅       |
| `resumed`      | 从中断位置继续       | ❌       |
| `already_done` | 任务已完成，直接返回 | ❌       |
| `in_progress`  | 任务正在处理中       | ❌       |

**错误码：**

| HTTP Status | 错误场景        | Response                                                          |
| ----------- | --------------- | ----------------------------------------------------------------- |
| 400         | 参数错误        | `{ error: "portraitId is required when source is 'portraitId'" }` |
| 404         | Portrait 不存在 | `{ error: "Portrait not found" }`                                 |
| 429         | 配额不足        | `{ error: "Quota exceeded" }`                                     |
| 429         | 并发限制        | `{ error: "Another image generation is in progress" }`            |
| 500         | 服务器错误      | `{ error: "Internal server error" }`                              |

---

#### `GET /api/ai/portrait/status`（增强）

**Response 新增字段：**

```typescript
{
 // ... 现有字段
  promptGenerationStartedAt?: number;  // prompt 生成开始时间
  imageGenerationStartedAt?: number;   // 图片生成开始时间（已有）
  uploadStartedAt?: number;            // 上传开始时间
  failedStage?: "prompt" | "image" | "upload";  // 失败阶段（仅 failed 状态时返回）
  promptTimeout?: {                    // prompt 生成超时信息
    startedAt: number;
    elapsed: number;
    timeoutThreshold: number;
    isTimeout: boolean;
  };
  imageTimeout?: {                      // 图片生成超时信息
    startedAt: number;
    elapsed: number;
    timeoutThreshold: number;
    isTimeout: boolean;
  };
  uploadTimeout?: {                     // 上传超时信息
    startedAt: number;
    elapsed: number;
    timeoutThreshold: number;
    isTimeout: boolean;
  };
}
```

---

### 7.2 前端所需字段清单

| 字段名                      | 类型    | 用途                       | 来源 API                             |
| --------------------------- | ------- | -------------------------- | ------------------------------------ |
| `status`                    | string  | 显示当前状态               | GET /api/ai/portrait/status          |
| `actionTaken`               | string  | 判断后端执行的操作类型     | POST /api/ai/portrait/generate-image |
| `resumedFrom`               | string  | 续传从哪个阶段继续         | POST /api/ai/portrait/generate-image |
| `quotaConsumed`             | boolean | 是否消耗了配额             | POST /api/ai/portrait/generate-image |
| `failedStage`               | string  | 失败阶段（仅 failed 状态） | GET /api/ai/portrait/status          |
| `promptGenerationStartedAt` | number  | 检测 prompt 生成超时       | GET /api/ai/portrait/status          |
| `imageGenerationStartedAt`  | number  | 检测图片生成超时           | GET /api/ai/portrait/status          |
| `uploadStartedAt`           | number  | 检测上传超时               | GET /api/ai/portrait/status          |
| `promptTimeout.isTimeout`   | boolean | 显示 prompt 生成超时提示   | GET /api/ai/portrait/status          |
| `imageTimeout.isTimeout`    | boolean | 显示图片生成超时提示       | GET /api/ai/portrait/status          |
| `uploadTimeout.isTimeout`   | boolean | 显示上传超时提示           | GET /api/ai/portrait/status          |

---

## 8. 依赖与集成

### 8.1 PRD 依赖关系

| 依赖 PRD | 交互点           | 本 PRD 职责            | 依赖方职责       |
| -------- | ---------------- | ---------------------- | ---------------- |
| PRD-06   | 画像生成基础功能 | 扩展状态流转和超时检测 | 提供基础生成能力 |
| PRD-08   | 画像历史和管理   | 状态字段扩展           | 显示状态信息     |

### 8.2 现有系统分析

- **相关现有模块：**

  - `src/services/portrait/image-service.ts`：画像生成服务
  - `src/api/routes/portrait.ts`：画像 API 路由
  - `src/client/hooks/use-portrait.ts`：前端轮询 Hook
  - `src/shared/types/ai/portrait.ts`：类型定义

- **可复用组件：**

  - 现有的轮询机制（`use-portrait.ts`）
  - 现有的超时检测逻辑（`checkImageGenerationTimeout`）
  - 现有的状态管理（`PortraitStatus`）

- **需要修改的部分：**
  - 状态流转逻辑（新增 `ready_prompt`、`ready_image` 状态）
  - 超时检测逻辑（每个阶段独立检测）
  - 前端轮询逻辑（自动触发下一阶段）

### 8.3 技术依赖

| 依赖项             | 类型 | 说明                            |
| ------------------ | ---- | ------------------------------- |
| Cloudflare Workers | 现有 | 提供 HTTP 请求和 waitUntil 能力 |
| D1 Database        | 现有 | 存储画像状态和开始时间          |
| KV Namespace       | 现有 | 分布式锁（防止并发）            |
| R2 Bucket          | 现有 | 存储生成的图片                  |

---

## 9. 技术可行性

### 9.1 技术方案概述

基于现有的 HTTP 请求和轮询机制，通过以下方式实现三阶段独立超时：

1. **状态拆分**：将原来的连续流程拆分为三个阶段，每个阶段完成后更新状态为中间状态（`ready_prompt`、`ready_image`）
2. **HTTP 触发**：前端轮询检测到中间状态后，主动调用 HTTP 请求触发下一阶段
3. **独立超时**：每个阶段独立记录开始时间，独立检测超时
4. **断点续传**：根据当前状态判断可以从哪个阶段继续执行

**技术可行性：** ✅ 高（基于现有架构，改动最小）

### 9.2 数据模型

#### 数据库字段变更

**表：`ai_portraits`**

新增字段：

```sql
-- Prompt 生成开始时间
prompt_generation_started_at INTEGER;

-- 上传开始时间
upload_started_at INTEGER;

-- 失败阶段标识（用于断点续传判断）
failed_stage TEXT;  -- "prompt" | "image" | "upload" | null
```

**字段说明：**

- `prompt_generation_started_at`：状态变为 `generating_prompt` 时记录，用于超时检测
- `upload_started_at`：状态变为 `uploading` 时记录，用于超时检测
- `image_generation_started_at`：已存在，状态变为 `generating_image` 时记录
- `failed_stage`：任务失败时记录失败的阶段，用于判断续传时是否需要消耗配额

**状态枚举扩展：**

```typescript
type PortraitStatus =
  | "not_generated"
  | "generating_prompt"
  | "ready_prompt" // 新增
  | "generating_image"
  | "ready_image" // 新增
  | "uploading"
  | "done"
  | "failed";
```

### 9.3 类型定义更新清单

以下是需要更新的类型定义文件和具体变更：

#### 9.3.1 后端类型（`src/shared/types/ai/portrait.ts`）

```typescript
// 1. 扩展 PortraitStatus 类型（新增 ready_image）
export type PortraitStatus =
  | "not_generated"
  | "generating_prompt"
  | "ready_prompt"
  | "generating_image"
  | "ready_image" // 新增
  | "uploading"
  | "done"
  | "failed";

// 2. 新增阶段超时信息结构
export interface StageTimeoutInfo {
  startedAt: number; // 阶段开始时间戳（毫秒）
  elapsed: number; // 已耗时（毫秒）
  timeoutThreshold: number; // 超时阈值（毫秒，默认 30000）
  isTimeout: boolean; // 是否已超时
}

// 3. 扩展 PortraitStatusResponse
export interface PortraitStatusResponse {
  // ... 现有字段
  portraitId: string;
  status: PortraitStatus;
  imageUrl?: string;
  tagline?: string;
  error?: string;
  remainingQuota?: number;

  // 新增：各阶段开始时间
  promptGenerationStartedAt?: number;
  imageGenerationStartedAt?: number;
  uploadStartedAt?: number;

  // 新增：失败阶段标识
  failedStage?: "prompt" | "image" | "upload";

  // 新增：结构化超时信息（替代旧的扁平字段）
  promptTimeout?: StageTimeoutInfo;
  imageTimeout?: StageTimeoutInfo;
  uploadTimeout?: StageTimeoutInfo;
}

// 4. 新增生成结果动作类型
export type GenerateActionTaken =
  | "new"
  | "resumed"
  | "already_done"
  | "in_progress";

// 5. 扩展 PortraitGenerateResult
export interface PortraitGenerateResult {
  portraitId: string;
  status: PortraitStatus;
  imageUrl?: string;
  remainingQuota: number;

  // 新增字段
  actionTaken: GenerateActionTaken; // 执行的操作类型
  resumedFrom?: "prompt" | "image" | "upload"; // 续传起始阶段
  quotaConsumed: boolean; // 是否消耗了配额

  // 兼容旧字段（可考虑废弃）
  canResume?: boolean;
}
```

#### 9.3.2 服务层类型（`src/services/portrait/image-service.ts`）

```typescript
// 1. 更新 PortraitStatus 类型（与 shared 保持一致）
export type PortraitStatus =
  | "ready_prompt"
  | "ready_image" // 新增
  | "generating_prompt"
  | "generating_image"
  | "uploading"
  | "done"
  | "failed";

// 2. 更新 GenerateImageResult
export interface GenerateImageResult {
  portraitId: string;
  status: PortraitStatus;
  imageUrl?: string;
  remainingQuota: number;
  actionTaken: "new" | "resumed" | "already_done" | "in_progress";
  resumedFrom?: "prompt" | "image" | "upload";
  quotaConsumed: boolean;
}
```

#### 9.3.3 数据库 Schema（`src/services/db/schema.ts`）

```typescript
// ai_portraits 表新增字段
export const aiPortraits = sqliteTable("ai_portraits", {
  // ... 现有字段

  // 新增字段
  promptGenerationStartedAt: integer("prompt_generation_started_at"),
  uploadStartedAt: integer("upload_started_at"),
  failedStage: text("failed_stage").$type<
    "prompt" | "image" | "upload" | null
  >(),
});
```

#### 9.3.4 前端 Hook 类型（`src/client/hooks/use-portrait.ts`）

```typescript
// 1. 更新 PortraitStatus 类型
export type PortraitStatus =
  | "ready_prompt"
  | "ready_image" // 新增
  | "generating_prompt"
  | "generating_image"
  | "uploading"
  | "done"
  | "failed"
  | string;

// 2. 新增超时信息类型
export interface StageTimeoutInfo {
  startedAt: number;
  elapsed: number;
  timeoutThreshold: number;
  isTimeout: boolean;
}

// 3. 更新 PortraitStatusData
interface PortraitStatusData {
  portraitId: string;
  status: PortraitStatus;
  imageUrl?: string;
  tagline?: string;
  error?: string;
  remainingQuota?: number;
  failedStage?: "prompt" | "image" | "upload";
  promptTimeout?: StageTimeoutInfo;
  imageTimeout?: StageTimeoutInfo;
  uploadTimeout?: StageTimeoutInfo;
}

// 4. 更新 GenerationResult
export interface GenerationResult {
  portraitId: string;
  status: PortraitStatus;
  imageUrl?: string;
  remainingQuota: number;
  actionTaken: "new" | "resumed" | "already_done" | "in_progress";
  resumedFrom?: "prompt" | "image" | "upload";
  quotaConsumed: boolean;
}
```

#### 9.3.5 迁移兼容性说明

| 旧字段             | 新字段                                               | 兼容策略                  |
| ------------------ | ---------------------------------------------------- | ------------------------- |
| `startedAt`        | `promptTimeout.startedAt` / `imageTimeout.startedAt` | 保留旧字段 1 个版本后废弃 |
| `elapsed`          | `*Timeout.elapsed`                                   | 保留旧字段 1 个版本后废弃 |
| `timeoutThreshold` | `*Timeout.timeoutThreshold`                          | 保留旧字段 1 个版本后废弃 |
| `isTimeout`        | `*Timeout.isTimeout`                                 | 保留旧字段 1 个版本后废弃 |
| `canResume`        | `actionTaken === "resumed"`                          | 标记为 deprecated         |
| `resumeFrom`       | 保持不变                                             | 无需修改                  |

---

## 10. 验收检查清单

### 10.1 后端检查项

- [ ] 新增状态 `ready_prompt`、`ready_image` 已添加到类型定义
- [ ] 数据库迁移：新增 `prompt_generation_started_at`、`upload_started_at`、`failed_stage` 字段
- [ ] `POST /api/ai/portrait/generate-image` API 已增强，支持后端自动判断
- [ ] 响应新增 `actionTaken`、`resumedFrom`、`quotaConsumed` 字段
- [ ] 状态流转逻辑正确：`generating_prompt → ready_prompt → generating_image → ready_image → uploading → done`
- [ ] 每个阶段独立记录开始时间
- [ ] 每个阶段独立检测超时（在 `status` 和 `generate-image` 接口中）
- [ ] 超时后自动标记为失败，并记录 `failedStage`
- [ ] 断点续传逻辑正确：后端自动判断从哪个阶段继续
- [ ] 配额规则正确：续传操作不消耗配额，仅创建新任务时消耗
- [ ] 错误码和错误信息符合规范
- [ ] 分布式锁机制正确（防止并发问题）

### 10.2 前端检查项

- [ ] 状态类型定义已更新（包含 `ready_prompt`、`ready_image`、`actionTaken` 等）
- [ ] 统一使用 `generate-image` API，无需区分新生成和续传
- [ ] 轮询逻辑已更新：检测到中间状态自动调用 `generate-image` API
- [ ] 页面刷新后自动恢复逻辑已实现
- [ ] 防重复触发机制已实现（检查 `actionTaken` 字段）
- [ ] 步骤指示器正确显示当前状态
- [ ] 超时提示正确显示（根据后端返回的 `isTimeout` 字段）
- [ ] 错误处理和重试逻辑正确
- [ ] 加载状态、成功反馈、错误提示已实现

### 10.3 集成检查项

- [ ] 三阶段独立超时测试通过（每个阶段都有独立的 30 秒窗口）
- [ ] 断点续传测试通过（从 `ready_prompt`、`ready_image`、`failed` 可以继续）
- [ ] 配额规则测试通过（续传不消耗配额，prompt 阶段失败重试消耗配额）
- [ ] 页面刷新恢复测试通过（刷新后自动检测状态并继续）
- [ ] 超时检测测试通过（每个阶段超时后自动标记失败，记录 `failedStage`）
- [ ] 并发测试通过（多个标签页同时触发不会冲突）
- [ ] 错误场景测试通过（网络错误、服务器错误等）

---

## 11. 风险评估

| 风险           | 可能性 | 影响 | 应对措施                                                                                                      |
| -------------- | ------ | ---- | ------------------------------------------------------------------------------------------------------------- |
| 前端轮询中断   | 中     | 中   | 后端增加兜底机制：在 `status` 接口中检测到 `ready_prompt` 或 `ready_image` 状态超过一定时间后自动触发下一阶段 |
| 状态不一致     | 低     | 中   | 增加状态验证和重试机制，后端检查状态是否匹配                                                                  |
| 并发问题       | 中     | 高   | 使用分布式锁防止并发，前端使用状态标记防止重复触发                                                            |
| 超时检测延迟   | 低     | 低   | 在 `status` 接口中实时检测，前端轮询间隔合理（2-5 秒）                                                        |
| 数据库迁移失败 | 低     | 高   | 提供回滚脚本，测试环境充分验证                                                                                |

---

## 12. 附录

### 12.1 外部参考与方案对比

#### 外部参考摘要

- **Cloudflare Workers waitUntil 限制**（来源：Cloudflare 官方文档）：单个 HTTP 请求的所有 `waitUntil()` 调用共享同一个 30 秒超时窗口，无法在单个 Worker 中连续执行三个各自耗时 30 秒的阶段
- **HTTP 请求触发方案**（来源：项目调研文档）：每个阶段通过独立的 HTTP 请求触发，每个请求都有独立的 30 秒 `waitUntil` 窗口，实现简单，成本低
- **断点续传最佳实践**（来源：行业经验）：通过状态机管理流程，每个阶段完成后更新状态，支持从中断位置继续执行

#### 备选方案对比

| 方案                     | 适用场景                 | 优点                         | 缺点/风险                    | 实现成本 | 与现有系统适配度 | 备注             |
| ------------------------ | ------------------------ | ---------------------------- | ---------------------------- | -------- | ---------------- | ---------------- |
| A: HTTP 请求触发（推荐） | 需要独立超时，改动最小   | 实现简单、成本低、可控性强   | 依赖前端轮询、可能有延迟     | 低       | 高               | 基于现有轮询机制 |
| B: Cloudflare Queues     | 需要更高可靠性，自动触发 | 自动触发、可靠性高、可扩展   | 需要额外配置、可能有成本     | 中等     | 中等             | 需要引入新服务   |
| C: Cloudflare Workflows  | 需要工作流编排，自动重试 | 自动重试、状态持久化、可视化 | 成本较高、配置复杂、学习曲线 | 高       | 低               | 可能过度设计     |

#### 推荐方案与决策记录

- **推荐方案**：A（HTTP 请求触发）
- **选择理由**：
  1. 实现简单，基于现有的轮询机制，改动最小
  2. 成本低，不增加额外费用
  3. 可控性强，前端可以控制何时触发下一阶段
  4. 符合现有架构，不需要引入新服务
- **不选原因**：
  - 方案 B（Queues）：需要额外配置和成本，当前需求可以通过方案 A 满足
  - 方案 C（Workflows）：成本较高，配置复杂，对于简单的三阶段流程可能过度设计
- **后续演进**：如果方案 A 的可靠性不够（前端轮询可能中断），可以考虑升级到方案 B（Cloudflare Queues）

### 12.2 术语表

| 术语      | 定义                                                                  |
| --------- | --------------------------------------------------------------------- |
| waitUntil | Cloudflare Workers 的 API，用于在响应后继续执行任务，有 30 秒超时限制 |
| 断点续传  | 任务中断后，从中断位置继续执行，不需要重新开始                        |
| 状态机    | 通过状态管理流程，每个状态对应一个阶段                                |
| 分布式锁  | 使用 KV 存储实现的锁机制，防止并发问题                                |

### 12.3 变更记录

| 版本 | 日期       | 变更内容                                                                                                                                                                       |
| ---- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1.0  | 2026-01-02 | 初稿                                                                                                                                                                           |
| 1.1  | 2026-01-02 | 重构：移除单独的 continue API，改为统一入口 + 后端自动判断模式；新增配额规则（续传不消耗配额）；新增 `actionTaken`、`failedStage` 等字段                                       |
| 1.2  | 2026-01-02 | 根据审查反馈补充：1. 确认需要 `ready_image` 状态；2. 明确 `failedStage` 设置规则和判断逻辑；3. 新增 F8 锁竞争恢复策略；4. 新增 9.3 类型定义更新清单；5. 更新结构化超时字段设计 |
| 1.3  | 2026-01-02 | 命名规范修正：将 `ready_upload` 改为 `ready_image`，与 `ready_prompt` 保持语义一致（描述已完成的内容而非下一步动作）                                                           |
