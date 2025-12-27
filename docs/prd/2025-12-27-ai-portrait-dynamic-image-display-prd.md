# PRD: AI Portrait 动态图片显示与色值计算

| 属性     | 值           |
| -------- | ------------ |
| 版本     | 1.0          |
| 状态     | 草稿         |
| 创建日期 | 2025-12-27   |
| 作者     | AI Assistant |
| 需求类型 | 前端         |
| 复杂度   | 中等         |

---

## 1. 概述

### 1.1 背景

AI Portrait Share Link 生成功能（PRD `2025-12-27-ai-portrait-share-link-generation-prd.md`）已经完成，支持通过 `aiPortraitId` 获取画像数据并包含在分享链接响应中。然而，当前 AI Portrait 卡片页面（`ProfileAIPortraitPage.tsx`）使用的是固定的本地演示图片（`/images/ai-portrait-demo.jpeg`），而不是动态获取并显示用户实际生成的 AI 画像图片。

### 1.2 问题描述

**当前问题：**

1. **固定图片显示**：AI Portrait 卡片始终显示固定的本地演示图片（`/images/ai-portrait-demo.jpeg`）
2. **未使用 portraitResult**：虽然 Share Link API 返回了 `portraitResult.imageUrl`，但前端未使用该字段
3. **色值计算逻辑固定**：背景平均色值计算仅针对固定图片，无法适配动态图片
4. **分享链接展示不正确**：分享链接访问者看到的是演示图片，而非分享者实际生成的 AI 画像

**影响：**

- 用户无法看到自己生成的 AI 画像图片
- 分享链接失去个性化价值（所有人看到相同的演示图片）
- 背景色值无法匹配实际画像图片的色调

### 1.3 解决方案概述

**核心思路：**

1. **动态图片获取**：根据 `portraitResult.imageUrl` 动态加载实际的 AI 生成图片
2. **动态色值计算**：图片加载完成后，动态计算该图片的平均色值用于背景渐变
3. **统一逻辑**：分享卡片和普通卡片使用统一的图片显示逻辑
4. **错误处理**：图片不存在或加载失败时显示明确的错误提示

**实现要点：**

- 使用 `portraitResult?.imageUrl`（分享卡片场景）或 AI Portrait 状态中的 `imageUrl`（普通卡片场景）
- 使用现有的 `getImageAverageColor` 工具函数计算动态图片色值
- 处理图片加载失败、跨域等边界情况
- 图片必须存在且有效才能显示内容，否则显示错误提示

---

## 2. 目标与指标

### 2.1 目标

| 编号 | 目标                                           | 优先级   |
| ---- | ---------------------------------------------- | -------- |
| G1   | AI Portrait 卡片能够显示动态生成的 AI 画像图片 | 必须实现 |
| G2   | 背景渐变色值能够匹配动态图片的主色调           | 必须实现 |
| G3   | 图片不存在或加载失败时显示明确错误提示         | 必须实现 |
| G4   | 分享链接能够正确展示分享者的 AI 画像图片       | 必须实现 |

### 2.2 非目标

- 不修改图片生成逻辑（由 PortraitImageService 负责）
- 不修改 Share Link API 响应结构（已在前置 PRD 中完成）
- 不涉及图片上传、编辑等功能

### 2.3 成功标准

| 标准         | 描述                                  | 验证方式                             |
| ------------ | ------------------------------------- | ------------------------------------ |
| 图片显示正确 | 动态显示用户实际生成的 AI 画像图片    | 访问分享链接，确认显示正确的 AI 画像 |
| 色值计算准确 | 背景渐变色值与图片主色调匹配          | 视觉检查背景色与图片的协调性         |
| 错误处理正确 | 图片不存在或加载失败时显示明确错误    | 模拟各种错误场景，确认错误提示清晰   |
| 跨域处理正确 | R2 图片 URL 支持 CORS，色值计算不报错 | 确认浏览器控制台无 CORS 错误         |

---

## 3. 用户分析

### 3.1 目标用户

| 用户类型       | 特征                   | 核心需求                                 |
| -------------- | ---------------------- | ---------------------------------------- |
| AI 画像生成者  | 已生成 AI 画像的用户   | 在个人卡片页面看到自己的 AI 画像图片     |
| 分享链接访问者 | 通过分享链接访问的用户 | 看到分享者实际生成的 AI 画像，而非演示图 |

### 3.2 用户旅程

**场景 1：普通用户访问自己的 AI Portrait 卡片**

1. **入口** → 用户在 Git Insights 页面生成 AI 画像
2. **操作** → 用户切换到 AI Portrait 模板
3. **结果** → 卡片显示用户实际生成的 AI 画像图片，背景色与图片协调

**场景 2：访问者打开分享链接**

1. **入口** → 访问者点击分享链接
2. **操作** → 访问分享卡片页面
3. **结果** → 卡片显示分享者实际生成的 AI 画像图片，背景色与图片协调

---

## 4. 用户故事

### US-1: 显示动态 AI 画像图片

**作为** 已生成 AI 画像的用户
**我想要** 在 AI Portrait 卡片中看到我实际生成的画像图片
**以便** 验证生成结果并决定是否分享

**验收标准：**

- [ ] 当 `portraitResult.imageUrl` 存在且有效时，卡片显示该图片
- [ ] 图片加载过程中显示加载状态
- [ ] 图片不存在或加载失败时，显示明确的错误提示（支持国际化）
- [ ] 背景渐变色值根据动态图片重新计算

**优先级：** 必须

---

### US-2: 分享链接展示正确的 AI 画像

**作为** 分享链接的访问者
**我想要** 看到分享者实际生成的 AI 画像图片
**以便** 了解分享者的个性化 GitHub 画像

**验收标准：**

- [ ] 分享链接访问时，从 `SharedCardResponse.portraitResult.imageUrl` 获取图片
- [ ] 图片加载成功后，背景色与图片协调
- [ ] 图片 URL 不存在或加载失败时，显示明确的错误提示
- [ ] 无 CORS 错误，图片正常显示

**优先级：** 必须

---

## 5. 功能需求

| 编号 | 需求描述              | 优先级   | 备注                       |
| ---- | --------------------- | -------- | -------------------------- |
| F1   | 动态图片 URL 获取逻辑 | 必须实现 | 支持分享卡片和普通卡片场景 |
| F2   | 图片加载状态管理      | 必须实现 | 包括加载中、成功、失败状态 |
| F3   | 动态色值计算          | 必须实现 | 图片加载后计算平均色值     |
| F4   | 错误处理与提示        | 必须实现 | 图片不存在或加载失败时处理 |
| F5   | 跨域图片处理          | 必须实现 | 确保 R2 图片支持 CORS      |

### F1: 动态图片 URL 获取逻辑

- **描述：** 根据不同场景获取动态图片 URL
- **输入：** `portraitResult`（分享卡片）或 AI Portrait 状态（普通卡片）
- **输出：** AI 生成的图片 URL，或 `null`（如果不存在）
- **异常处理：**
  - `imageUrl` 不存在：返回 `null`，触发错误状态
  - `imageUrl` 为空字符串：视为无效，返回 `null`

**逻辑实现：**

```typescript
// 分享卡片场景（isSharedCard === true）
const imageUrl = portraitResult?.imageUrl || null;

// 普通卡片场景（isSharedCard === false）
// 从 AI Portrait 状态中获取 imageUrl
const imageUrl = aiPortraitStatus?.imageUrl || null;

// 如果 imageUrl 为 null，显示错误状态
if (!imageUrl) {
  // 显示错误提示：AI 画像图片不存在，引导用户生成
}
```

---

### F2: 图片加载状态管理

- **描述：** 管理图片加载的各种状态
- **输入：** 图片 URL
- **输出：** 加载状态（loading, loaded, error）
- **异常处理：**
  - 图片加载超时：标记为错误状态
  - 图片格式不支持：标记为错误状态
  - 跨域问题：记录警告，但不阻止显示

**状态定义：**

```typescript
const [imageLoadState, setImageLoadState] = useState<
  "loading" | "loaded" | "error"
>("loading");
```

**状态流转：**

```
[初始化] → loading
  ↓
[onLoad 事件] → loaded → [触发色值计算]
  ↓
[onError 事件] → error → [显示错误提示]
```

---

### F3: 动态色值计算

- **描述：** 图片加载完成后，动态计算该图片的平均色值
- **输入：** 图片 URL
- **输出：** 十六进制色值（如 `#1a1a1a`）
- **异常处理：**
  - 色值计算失败：使用默认色值 `#1a1a1a`
  - 跨域导致 Canvas tainting：记录警告，使用默认色值

**实现：**

```typescript
useEffect(() => {
  const calculateColor = async () => {
    if (imageLoadState === "loaded" && currentImageUrl) {
      try {
        const avgColor = await getImageAverageColor(currentImageUrl);
        setBackgroundColor(avgColor);
      } catch (err) {
        console.error("Failed to calculate average color:", err);
        setBackgroundColor("#1a1a1a"); // 默认色值
      }
    }
  };

  calculateColor();
}, [imageLoadState, currentImageUrl]);
```

---

### F4: 错误处理与提示

- **描述：** 当图片不存在或加载失败时，向用户显示明确的错误提示
- **输入：** 图片加载状态、错误信息
- **输出：** 用户友好的错误提示（支持国际化）
- **异常处理：** 确保错误信息清晰，引导用户操作

**错误触发条件：**

1. `portraitResult.imageUrl` 为 `null` 或 `undefined`
2. 图片加载失败（`onError` 事件触发）
3. 图片 URL 格式无效或返回 404

**错误处理行为：**

- 显示错误状态界面，明确告知用户 AI 画像图片不可用
- 提供"生成 AI 画像"或"重新生成"按钮引导用户操作
- 使用默认背景色 `#1a1a1a`
- 错误提示支持国际化（中英文）

**国际化 Key 示例：**

```typescript
// 错误提示文案
errors: {
  noPortraitImage: {
    en: "AI Portrait image not available. Please generate your AI Portrait first.",
    zh: "AI 画像图片不可用，请先生成 AI 画像。"
  },
  imageLoadFailed: {
    en: "Failed to load AI Portrait image. Please try again later.",
    zh: "AI 画像图片加载失败，请稍后重试。"
  }
}
```

---

### F5: 跨域图片处理

- **描述：** 确保 R2 存储的图片支持 CORS，允许 Canvas 读取像素数据
- **输入：** R2 图片 URL
- **输出：** 可跨域访问的图片
- **异常处理：**
  - R2 未配置 CORS：记录错误，图片仍可显示但无法计算色值
  - 浏览器安全策略限制：使用默认色值

**实现要点：**

1. **HTML `<img>` 标签设置：**

```typescript
<img
  crossOrigin="anonymous"
  src={currentImageUrl}
  alt="AI Portrait"
  onLoad={() => setImageLoadState("loaded")}
  onError={() => setImageLoadState("error")}
/>
```

2. **R2 Bucket CORS 配置：**

确保 R2 Bucket 已配置 CORS 规则（后端责任，前端仅需验证）：

```json
[
  {
    "AllowedOrigins": ["*"],
    "AllowedMethods": ["GET"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": []
  }
]
```

**注意：** 如果 CORS 未正确配置，`getImageAverageColor` 会抛出错误，前端应捕获并使用默认色值。

---

## 6. UI 交互规范

### 6.1 UI 状态矩阵

| 元素名称         | 可见条件           | 可用条件                       | 文案/样式变化规则                |
| ---------------- | ------------------ | ------------------------------ | -------------------------------- |
| AI Portrait 图片 | ai-portrait 模板   | 始终可见                       | 根据加载状态显示不同图片         |
| 加载指示器       | 图片加载中（可选） | `imageLoadState === "loading"` | 显示加载动画（可选，避免闪烁）   |
| 背景渐变         | 始终显示           | 始终可用                       | 色值随图片变化，默认为 `#1a1a1a` |

### 6.2 状态流转图

```
[页面加载]
  ↓
[获取图片 URL]
  ├─ imageUrl 存在 → [开始加载图片] → imageLoadState = "loading"
  │                      ├─ [加载成功] → imageLoadState = "loaded"
  │                      │                  ↓
  │                      │              [计算色值] → setBackgroundColor(avgColor)
  │                      │
  │                      └─ [加载失败] → imageLoadState = "error"
  │                                         ↓
  │                                     [显示错误提示]
  │
  └─ imageUrl 不存在 → [直接显示错误提示]
```

### 6.3 加载与反馈

| 操作     | 加载态表现   | 成功反馈             | 失败反馈                     |
| -------- | ------------ | -------------------- | ---------------------------- |
| 图片加载 | 显示加载状态 | 显示图片，计算色值   | 显示错误提示                 |
| 色值计算 | 无           | 背景色更新为计算结果 | 使用默认色值，不影响图片显示 |

---

## 7. 依赖与集成

### 7.1 PRD 依赖关系

| 依赖 PRD                                              | 交互点                         | 本 PRD 职责            | 依赖方职责                         |
| ----------------------------------------------------- | ------------------------------ | ---------------------- | ---------------------------------- |
| `2025-12-27-ai-portrait-share-link-generation-prd.md` | `portraitResult.imageUrl` 字段 | 使用该字段动态显示图片 | 确保 API 返回正确的 `imageUrl`     |
| AI Portrait Image Generation PRD                      | AI 画像图片生成并上传到 R2     | 使用生成的图片 URL     | 确保 R2 图片 URL 可访问且配置 CORS |

### 7.2 现有系统分析

- **相关现有模块：**

  - `src/client/components/cards/ProfileAIPortraitPage.tsx`：AI Portrait 卡片组件（需修改）
  - `src/client/lib/utils/image-color.ts`：平均色值计算工具（可直接复用）
  - `src/services/user-data-service.ts`：Share Link 数据服务（已支持 `portraitResult`）
  - `src/shared/types/core/user.ts`：`PortraitResult` 类型定义（已包含 `imageUrl`）

- **可复用组件：**

  - `getImageAverageColor`：现有的色值计算工具函数
  - `portraitResult` 类型：已定义且在 Share Link API 中返回

- **需要修改的部分：**
  - `ProfileAIPortraitPage.tsx`：
    - 移除硬编码的图片 URL
    - 根据 `portraitResult` 或 AI Portrait 状态动态选择图片
    - 动态计算色值，而非使用固定图片
  - 可能需要扩展 `useAIPortrait` hook（如果普通卡片场景需要获取 `imageUrl`）

### 7.3 技术依赖

| 依赖项                       | 类型 | 说明                                               |
| ---------------------------- | ---- | -------------------------------------------------- |
| `getImageAverageColor`       | 现有 | 计算图片平均色值                                   |
| `SharedCardResponse`         | 现有 | Share Link API 响应类型（已包含 `portraitResult`） |
| R2 Bucket CORS 配置          | 现有 | 确保图片可跨域访问（需验证）                       |
| React `useState`/`useEffect` | 现有 | 状态管理和副作用处理                               |

---

## 8. 技术可行性

### 8.1 技术方案概述

**前端层：**

- 使用 `portraitResult?.imageUrl` 或 AI Portrait 状态中的 `imageUrl` 作为图片源
- `<img>` 标签设置 `crossOrigin="anonymous"` 允许跨域
- 监听 `onLoad` 和 `onError` 事件管理加载状态
- 加载成功后调用 `getImageAverageColor` 计算色值

**后端层（验证）：**

- 确认 R2 Bucket 已配置 CORS 规则
- 确认 Share Link API 正确返回 `portraitResult.imageUrl`

**技术可行性：** ✅ 完全可行

- 现有 `getImageAverageColor` 工具函数已实现色值计算
- `SharedCardResponse` 已包含 `portraitResult.imageUrl` 字段
- 错误处理逻辑清晰，用户体验友好

### 8.2 潜在技术挑战

| 挑战                  | 风险等级 | 应对方案                                           |
| --------------------- | -------- | -------------------------------------------------- |
| CORS 配置问题         | 中       | 验证 R2 CORS 配置，捕获错误并使用默认色值          |
| 图片加载失败          | 中       | 显示明确的错误提示，引导用户操作                   |
| 色值计算性能          | 低       | 现有实现已优化，仅在图片加载后触发一次             |
| 普通卡片获取 imageUrl | 中       | 可能需要扩展 `useAIPortrait` hook 或从分析状态获取 |

---

## 9. 验收检查清单

### 9.1 前端检查项

- [ ] `ProfileAIPortraitPage.tsx` 移除硬编码的图片 URL
- [ ] 分享卡片场景：正确使用 `portraitResult.imageUrl`
- [ ] 普通卡片场景：正确获取用户的 AI 画像图片 URL
- [ ] 图片加载状态管理正确（loading, loaded, error）
- [ ] 图片加载成功后，背景色值动态计算
- [ ] 图片不存在或加载失败时，显示明确的错误提示（支持国际化）
- [ ] `<img>` 标签设置 `crossOrigin="anonymous"`
- [ ] 无 CORS 错误，图片正常显示
- [ ] 色值计算失败时，使用默认色值 `#1a1a1a`

### 9.2 集成检查项

- [ ] 分享链接访问时，显示正确的 AI 画像图片
- [ ] 背景渐变色值与图片协调
- [ ] 错误提示信息清晰且支持国际化
- [ ] 浏览器控制台无错误或警告（CORS、图片加载等）

### 9.3 边界情况检查项

- [ ] `portraitResult.imageUrl` 为 `null`：显示错误提示
- [ ] `portraitResult.imageUrl` 为 `undefined`：显示错误提示
- [ ] `portraitResult.imageUrl` 为空字符串：显示错误提示
- [ ] 图片 URL 返回 404：显示加载失败错误提示
- [ ] 图片 URL 跨域限制：图片显示但色值使用默认值
- [ ] 色值计算抛出异常：捕获错误，使用默认色值
- [ ] 普通卡片场景下用户未生成 AI 画像：显示错误提示并引导生成

---

## 10. 风险评估

| 风险                       | 可能性 | 影响 | 应对措施                                     |
| -------------------------- | ------ | ---- | -------------------------------------------- |
| R2 CORS 未正确配置         | 中     | 中   | 验证配置，提供配置文档，捕获错误使用默认色值 |
| 图片不存在或加载失败       | 中     | 中   | 显示清晰的错误提示，引导用户重新生成画像     |
| 色值计算在某些浏览器失败   | 低     | 低   | 捕获错误，使用默认色值，不影响图片显示       |
| 普通卡片获取 imageUrl 复杂 | 中     | 中   | 调研 `useAIPortrait` hook，确认数据流        |

---

## 11. 附录

### 11.1 外部参考与方案对比

#### 外部参考摘要

- **动态图片加载最佳实践**：使用 `onLoad` 和 `onError` 事件管理加载状态，提供清晰的错误提示（来源：React 官方文档、MDN）
- **Canvas CORS 处理**：设置 `crossOrigin="anonymous"` 允许跨域图片被 Canvas 读取像素数据（来源：MDN Canvas API 文档）
- **色值计算性能优化**：仅在图片加载完成后触发一次计算，避免重复计算（来源：Web 性能最佳实践）

#### 备选方案对比

| 方案                        | 适用场景       | 优点                   | 缺点/风险                          | 实现成本 | 与现有系统适配度 | 备注     |
| --------------------------- | -------------- | ---------------------- | ---------------------------------- | -------- | ---------------- | -------- |
| A: 仅在分享卡片显示动态图片 | 仅分享链接场景 | 实现简单，风险低       | 普通卡片仍显示演示图片，体验不一致 | 低       | 高               | 不推荐   |
| B: 统一使用动态图片（推荐） | 分享和普通卡片 | 体验一致，符合用户预期 | 需要确认普通卡片如何获取 imageUrl  | 中       | 高               | 推荐     |
| C: 服务端预计算色值并返回   | 色值计算在后端 | 前端无需计算，性能更好 | 增加后端复杂度，缓存失效问题       | 高       | 中               | 未来优化 |

#### 推荐方案与决策记录

- **推荐方案**：B（统一使用动态图片）
- **选择理由**：
  1. 用户体验一致：分享和普通卡片都显示实际生成的 AI 画像
  2. 符合用户预期：用户生成画像后应立即看到结果
  3. 错误处理清晰：图片不存在或加载失败时提供明确引导
  4. 技术可行：现有工具函数和类型定义已支持
- **不选原因**：
  - 方案 A：体验不一致，普通用户无法看到自己的画像
  - 方案 C：过度设计，前端计算性能已足够
- **后续演进**：
  - 如果色值计算性能成为瓶颈，可考虑服务端预计算
  - 如果图片加载体验需要优化，可增加占位符或骨架屏

### 11.2 术语表

| 术语             | 定义                                                           |
| ---------------- | -------------------------------------------------------------- |
| 动态图片         | 用户实际生成的 AI 画像图片，URL 来自 `portraitResult.imageUrl` |
| 平均色值         | 图片所有像素 RGB 值的平均值，用于生成背景渐变色                |
| CORS             | 跨域资源共享（Cross-Origin Resource Sharing），允许跨域访问    |
| Canvas tainting  | 跨域图片未设置 CORS 时，Canvas 无法读取像素数据                |
| `portraitResult` | Share Link API 返回的 AI 画像数据，包含 `imageUrl` 等字段      |

### 11.3 变更记录

| 版本 | 日期       | 变更内容                           |
| ---- | ---------- | ---------------------------------- |
| 1.0  | 2025-12-27 | 初稿                               |
| 1.1  | 2025-12-27 | 删除降级策略，采用明确错误提示方案 |
