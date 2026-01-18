# PRD: AI Portrait 模板 Update Analysis 和 Apply to Link 按钮实现

| 属性     | 值         |
| -------- | ---------- |
| 版本     | 1.0        |
| 状态     | 草稿       |
| 创建日期 | 2025-12-27 |
| 作者     | [待补充]   |
| 需求类型 | 前端       |
| 复杂度   | 中等       |

---

## 1. 概述

### 1.1 背景

在 AI Portrait Share Link 生成优化 PRD（2025-12-27-ai-portrait-share-link-generation-prd.md）中，定义了 AI Portrait 模板需要支持两种新按钮：

1. **Update Analysis 按钮**：使用最新的 AI Analysis 和 AI Portrait 记录重新渲染页面（不更新 share link）
2. **Apply to Link 按钮**：将当前显示的分析结果 ID 保存到 share link

这两个功能属于增强功能，暂未实现。现在需要实现它们，以完善 AI Portrait 模板的用户体验。

### 1.2 问题描述

**当前问题：**

1. AI Portrait 模板缺少 Update Analysis 按钮，用户无法方便地查看最新的分析结果
2. AI Portrait 模板缺少 Apply to Link 按钮，用户无法将当前显示的分析结果保存到 share link
3. 缺少状态管理机制来区分"当前显示使用的 ID"和"share link 中保存的 ID"
4. 缺少检测机制来判断是否有新版本的分析结果可用

**根本原因：**

- 前端状态管理不完整，没有区分当前显示状态和已保存状态
- 缺少获取最新分析记录并更新页面显示的逻辑
- 缺少将当前状态同步到 share link 的逻辑

### 1.3 解决方案概述

**核心思路：** 在 GitCard 页面中实现完整的状态管理，支持两种操作模式：

1. **Update Analysis**：获取最新的 analysis 和 portrait 记录，更新页面显示（不更新 share link）
2. **Apply to Link**：将当前显示的 analysisId 和 portraitId 保存到 share link

**实现要点：**

- 状态管理：区分 `currentAnalysisId`/`currentPortraitId`（当前显示）和 `savedAnalysisId`/`savedPortraitId`（share link 中保存）
- 新版本检测：比较当前显示的 ID 与用户最新的记录 ID
- 按钮状态：根据状态变化显示/隐藏按钮，并提供视觉反馈
- API 调用：复用现有的 `generateShareLink` 函数（支持更新已存在的 share link）

---

## 2. 目标与指标

### 2.1 目标

| 编号 | 目标                                                   | 优先级   |
| ---- | ------------------------------------------------------ | -------- |
| G1   | 实现 Update Analysis 按钮，支持获取最新分析结果        | 必须实现 |
| G2   | 实现 Apply to Link 按钮，支持保存当前状态到 share link | 必须实现 |
| G3   | 实现状态管理，区分当前显示和已保存状态                 | 必须实现 |
| G4   | 实现新版本检测，提示用户有新版本可用                   | 必须实现 |
| G5   | 支持国际化（i18n）                                     | 必须实现 |

### 2.2 非目标

- 不修改后端 API（复用现有的 `/api/share/create` 接口）
- 不修改其他模板的逻辑（仅影响 ai-portrait 模板）
- 不涉及 AI Portrait 图片的动态获取（已有实现）

### 2.3 成功标准

| 标准       | 描述                                          | 验证方式                   |
| ---------- | --------------------------------------------- | -------------------------- |
| 功能完整性 | Update Analysis 和 Apply to Link 按钮正常工作 | 手动测试：点击按钮验证功能 |
| 状态正确性 | 状态管理正确区分当前显示和已保存状态          | 验证按钮显示/隐藏逻辑正确  |
| 新版本检测 | 能正确检测并提示新版本可用                    | 验证有新版本时按钮高亮显示 |
| 用户体验   | 操作反馈清晰，错误提示明确                    | 测试各种场景下的用户反馈   |

---

## 3. 用户分析

### 3.1 目标用户

| 用户类型 | 特征                     | 核心需求                           |
| -------- | ------------------------ | ---------------------------------- |
| 所有用户 | 已生成 AI 分析和 AI 画像 | 能够查看最新分析结果并更新分享链接 |

### 3.2 用户旅程

1. **入口** → 用户在 AI Portrait 模板中查看当前显示的分析结果
2. **操作 1** → 用户点击 Update Analysis 按钮，查看最新的分析结果（不更新 share link）
3. **操作 2** → 用户确认新结果后，点击 Apply to Link 按钮，将新结果保存到 share link
4. **结果** → Share link 更新为最新的分析结果，用户可以分享更新后的链接

---

## 4. 用户故事

### US-1: 更新分析结果

**作为** 已生成 AI 分析结果和 AI 画像的用户
**我想要** 查看最新的分析结果
**以便** 了解最新的 GitHub 活动分析

**验收标准：**

- [ ] 当存在新版本的分析结果时，Update Analysis 按钮可见且高亮显示
- [ ] 点击按钮后，获取最新的 analysis 和 portrait 记录
- [ ] 页面显示更新为最新的分析结果（包括 Slogan、Multi-Item Analysis、画像图片）
- [ ] 更新后，Apply to Link 按钮自动显示（因为存在未保存的更改）
- [ ] 所有操作支持加载状态和错误提示（国际化）

**优先级：** 必须

---

### US-2: 应用到分享链接

**作为** 已更新分析结果的用户
**我想要** 将当前显示的分析结果保存到 share link
**以便** 分享最新的分析结果

**验收标准：**

- [ ] 当存在未保存的更改时，Apply to Link 按钮可见
- [ ] 点击按钮后，调用 API 更新 share link 的 aiAnalysisId 和 aiPortraitId
- [ ] 更新成功后，Apply to Link 按钮自动隐藏
- [ ] 更新成功后，显示国际化成功提示
- [ ] 更新失败时，显示国际化错误提示，允许重试

**优先级：** 必须

---

## 5. 功能需求

| 编号 | 需求描述                 | 优先级   | 备注 |
| ---- | ------------------------ | -------- | ---- |
| F1   | 状态管理实现             | 必须实现 |      |
| F2   | Update Analysis 按钮实现 | 必须实现 |      |
| F3   | Apply to Link 按钮实现   | 必须实现 |      |
| F4   | 新版本检测逻辑           | 必须实现 |      |
| F5   | 按钮 UI 实现             | 必须实现 |      |
| F6   | 国际化支持               | 必须实现 |      |

### F1: 状态管理实现

- **描述：** 在 GitCard 页面中实现状态管理，区分当前显示状态和已保存状态
- **输入：** 当前模板类型、analysis 状态、portrait 状态、share link 数据
- **输出：** 状态对象，包含当前显示 ID、已保存 ID、是否有未保存更改
- **异常处理：** 状态初始化失败时使用默认值
- **并发处理：** 使用 loading 状态标记请求进行中，请求期间禁用按钮防止重复点击

**状态定义：**

```typescript
interface AIPortraitState {
  // 当前页面显示使用的 ID（可能和 share link 不一致）
  currentAnalysisId: string | null;
  currentPortraitId: string | null;
  // share link 中保存的 ID
  savedAnalysisId: string | null;
  savedPortraitId: string | null;
  // 是否有未保存的更新
  hasUnsavedChanges: boolean;
  // 是否有新版本可用（用户最新记录与当前显示不同）
  hasNewVersion: boolean;
}
```

**状态初始化逻辑：**

1. 如果存在 share link 且包含 `aiAnalysisId` 和 `aiPortraitId`：
   - `savedAnalysisId` = share link 的 `aiAnalysisId`
   - `savedPortraitId` = share link 的 `aiPortraitId`
   - `currentAnalysisId` = share link 的 `aiAnalysisId`（初始值）
   - `currentPortraitId` = share link 的 `aiPortraitId`（初始值）
2. 如果不存在 share link：
   - 使用用户最新的 analysis 和 portrait 记录 ID 作为初始值
   - `savedAnalysisId` 和 `savedPortraitId` 为 null

**边界情况处理：**

1. **share link 存在但 ID 不完整**（只有 `aiAnalysisId` 或只有 `aiPortraitId`）：

   - 按照依赖 PRD 的定义，这种情况不应该发生（必须同时存在）
   - 如果发生，则视为 share link 无效，回退到使用最新记录初始化

2. **hooks 数据尚未加载完成**：

   - 使用 loading 状态判断，等待 `useAIAnalysis` 和 `useAIPortrait` 加载完成后再初始化
   - 初始化前显示 loading 占位符

3. **用户没有任何 analysis 或 portrait 记录**：

   - 所有状态设为 null
   - Update Analysis 和 Apply to Link 按钮不显示
   - 显示引导用户生成分析结果的提示

4. **最新记录的排序规则**：
   - `useAIAnalysis` 和 `useAIPortrait` hooks 返回的最新记录是按创建时间倒序排列的第一条状态为 "done" 的记录
   - 如果没有 "done" 状态的记录，则返回 null

**状态更新逻辑：**

1. 当用户点击 Update Analysis 按钮：
   - 获取最新的 analysis 和 portrait 记录 ID
   - 更新 `currentAnalysisId` 和 `currentPortraitId`
   - 如果与 `savedAnalysisId`/`savedPortraitId` 不同，设置 `hasUnsavedChanges = true`
2. 当用户点击 Apply to Link 按钮：
   - 调用 API 更新 share link
   - 更新成功后，设置 `savedAnalysisId = currentAnalysisId`，`savedPortraitId = currentPortraitId`
   - 设置 `hasUnsavedChanges = false`

**新版本检测逻辑：**

- 比较 `currentAnalysisId`/`currentPortraitId` 与用户最新的记录 ID
- 如果不同，设置 `hasNewVersion = true`

---

### F2: Update Analysis 按钮实现

- **描述：** 实现 Update Analysis 按钮的点击处理逻辑
- **输入：** 用户点击事件
- **输出：** 更新页面显示的分析结果
- **异常处理：** API 调用失败时显示错误提示，允许重试

**实现步骤：**

1. 检查 loading 状态，如果正在加载则返回
2. 获取最新的 analysis 和 portrait 状态（通过 `useAIAnalysis` 和 `useAIPortrait` hooks）
3. 检查是否有新版本（比较当前显示的 ID 与最新记录的 ID）
4. 如果有新版本，更新 `currentAnalysisId` 和 `currentPortraitId`
5. 触发页面重新渲染（通过更新状态）
6. 更新 `hasUnsavedChanges` 状态
7. 显示成功提示（国际化）

**关键约束：**

- 不更新 share link（仅更新页面显示）
- 需要检查最新记录是否存在且状态为 "done"
- 如果最新记录不存在或未完成，显示错误提示

---

### F3: Apply to Link 按钮实现

- **描述：** 实现 Apply to Link 按钮的点击处理逻辑
- **输入：** 用户点击事件、当前显示的 analysisId 和 portraitId
- **输出：** 更新 share link 的 aiAnalysisId 和 aiPortraitId
- **异常处理：** API 调用失败时显示错误提示，允许重试

**实现步骤：**

1. 检查 `hasUnsavedChanges` 是否为 true
2. 检查 loading 状态，如果正在加载则返回
3. 设置 loading 状态为 true，禁用按钮
4. 调用 `generateShareLink` 函数，传入当前的 `currentAnalysisId` 和 `currentPortraitId`
5. API 会自动更新已存在的 share link（见 `src/api/routes/share.ts` 第 139-159 行）
6. 更新成功后，更新 `savedAnalysisId` 和 `savedPortraitId`
7. 设置 `hasUnsavedChanges = false`
8. 设置 loading 状态为 false，启用按钮
9. 显示成功提示（国际化）

**关键约束：**

- 需要确保 `currentAnalysisId` 和 `currentPortraitId` 都存在
- 如果 share link 不存在，会创建新的 share link
- 如果 share link 已存在，会更新其 `aiAnalysisId` 和 `aiPortraitId`

---

### F4: 新版本检测逻辑

- **描述：** 实现检测用户是否有新版本的分析结果可用
- **输入：** 当前显示的 ID、用户最新的记录 ID
- **输出：** 是否有新版本可用（boolean）
- **异常处理：** 如果无法获取最新记录，默认返回 false

**检测逻辑：**

1. 从 `useAIAnalysis` hook 获取最新的 `analysisId`（status 为 "done"）
2. 从 `useAIPortrait` hook 获取最新的 `portraitId`（status 为 "done"）
3. 比较最新 ID 与 `currentAnalysisId`/`currentPortraitId`
4. 如果任一不同，返回 `hasNewVersion = true`

**更新时机：**

- 当 `analysisStatus` 或 `portraitStatus` 变化时重新检测
- 当 `currentAnalysisId` 或 `currentPortraitId` 变化时重新检测

---

### F5: 按钮 UI 实现

- **描述：** 在 GitCard 页面或 ShareButton 组件中实现按钮 UI
- **输入：** 状态数据（hasNewVersion、hasUnsavedChanges）
- **输出：** 按钮组件，包含可见性、可用性、样式控制
- **异常处理：** 状态异常时隐藏按钮

**按钮位置：** ShareButton 组件的 drawer 中

**布局顺序：**

1. Update Analysis 按钮（有新版本时显示）
2. Apply to Link 按钮（有未保存更改时显示）
3. Change Background / Apply Background（非 ai-portrait 模板）
4. Copy Link 按钮
5. Download 按钮

**说明：** 在 drawer 中实现可以复用现有的 UI 容器，与其他操作按钮保持一致的交互体验

**按钮状态矩阵：**

| 元素名称        | 可见条件         | 可用条件                     | 文案/样式变化规则                             |
| --------------- | ---------------- | ---------------------------- | --------------------------------------------- |
| Update Analysis | ai-portrait 模板 | `hasNewVersion === true`     | 有新版本时高亮 + 徽章显示国际化 "New version" |
| Apply to Link   | ai-portrait 模板 | `hasUnsavedChanges === true` | 有未保存更改时显示，否则隐藏                  |

**样式要求：**

- Update Analysis 按钮：有新版本时显示高亮样式（如 primary 颜色）和徽章提示
- Apply to Link 按钮：有未保存更改时显示，使用 accent 或 warning 颜色
- 加载状态：按钮显示 loading spinner，禁用点击

---

### F6: 国际化支持

- **描述：** 所有新增 UI 文案和错误提示必须支持国际化
- **输入：** 新增的文案内容
- **输出：** 更新 locale 文件（en.json / zh.json）

**需要添加的国际化 Key：**

| Key                             | 英文文案                              | 中文文案           | 使用位置             |
| ------------------------------- | ------------------------------------- | ------------------ | -------------------- |
| `gitCard.updateAnalysis`        | Update Analysis                       | 更新分析结果       | 按钮文案             |
| `gitCard.applyToLink`           | Apply to Link                         | 应用到分享链接     | 按钮文案             |
| `gitCard.analysisUpdated`       | Analysis updated successfully         | 分析结果已更新     | Toast 成功提示       |
| `gitCard.appliedToLink`         | Changes applied to share link         | 已应用到分享链接   | Toast 成功提示       |
| `gitCard.newVersionAvailable`   | New version available                 | 有新版本可用       | 按钮徽章文案         |
| `gitCard.error.updateFailed`    | Failed to update analysis             | 更新分析结果失败   | Toast 错误提示       |
| `gitCard.error.applyFailed`     | Failed to apply changes to share link | 应用到分享链接失败 | Toast 错误提示       |
| `gitCard.error.noNewVersion`    | No new version available              | 没有新版本可用     | Toast 错误提示       |
| `gitCard.error.noNewAnalysis`   | No new analysis available             | 没有新的分析记录   | Toast 错误提示       |
| `gitCard.error.noNewPortrait`   | No new portrait available             | 没有新的画像记录   | Toast 错误提示       |
| `gitCard.error.recordsNotReady` | Latest records are not ready yet      | 最新记录尚未完成   | Toast 错误提示       |
| `gitCard.error.networkError`    | Network error, please try again       | 网络错误，请重试   | Toast 错误提示       |
| `gitCard.error.missingBoth`     | Missing analysis or portrait ID       | 缺少分析或画像 ID  | Toast 错误提示       |
| `gitCard.tooltip.noNewRecords`  | No new records available              | 没有新记录可用     | 按钮禁用时的 Tooltip |

---

## 6. UI 交互规范

### 6.1 按钮位置定义

**实现位置：** ShareButton 组件的 drawer 中

**布局顺序：**

1. Update Analysis 按钮（有新版本时显示）
2. Apply to Link 按钮（有未保存更改时显示）
3. Change Background / Apply Background（非 ai-portrait 模板）
4. Copy Link 按钮
5. Download 按钮

**说明：** 在 drawer 中实现可以复用现有的 UI 容器，与其他操作按钮保持一致的交互体验。

---

### 6.2 UI 状态矩阵

#### 6.2.1 AI Portrait 模板专属元素

| 元素名称          | 可见条件            | 可用条件                     | 文案/样式变化规则                             |
| ----------------- | ------------------- | ---------------------------- | --------------------------------------------- |
| Update Analysis   | ai-portrait 模板    | `hasNewVersion === true`     | 有新版本时高亮 + 徽章显示国际化 "New version" |
| Apply to Link     | ai-portrait 模板    | `hasUnsavedChanges === true` | 有未保存更改时显示，否则隐藏                  |
| Change Background | 非 ai-portrait 模板 | 原有逻辑                     | 原有逻辑                                      |
| Apply Background  | 非 ai-portrait 模板 | 原有逻辑                     | 原有逻辑                                      |

#### 6.2.2 按钮三态规则

**Update Analysis 按钮：**

| 状态   | 条件                                 | 样式/行为                                  |
| ------ | ------------------------------------ | ------------------------------------------ |
| 默认态 | `hasNewVersion === true` && 非加载中 | 可见，高亮（primary 颜色），显示徽章 "New" |
| 加载态 | 点击后 API 请求进行中                | 禁用，显示 loading spinner                 |
| 隐藏态 | `hasNewVersion === false`            | 不可见                                     |
| 禁用态 | 最新记录不存在或状态不是 "done"      | 可见，灰色，显示 tooltip 说明原因          |

**Apply to Link 按钮：**

| 状态   | 条件                                     | 样式/行为                  |
| ------ | ---------------------------------------- | -------------------------- |
| 默认态 | `hasUnsavedChanges === true` && 非加载中 | 可见，accent/warning 颜色  |
| 加载态 | 点击后 API 请求进行中                    | 禁用，显示 loading spinner |
| 隐藏态 | `hasUnsavedChanges === false`            | 不可见                     |

### 6.3 状态流转图

```
[用户进入 AI Portrait 模板]
  ↓
[初始化状态：从 share link 或最新记录获取 ID]
  ↓
[检测是否有新版本]
  ├─ 有新版本 → [Update Analysis 按钮高亮显示]
  └─ 无新版本 → [Update Analysis 按钮隐藏]

[用户点击 Update Analysis 按钮]
  ↓
[获取最新的 analysis 和 portrait 记录]
  ↓
[更新页面显示内容]
  ↓
[hasUnsavedChanges = true] → [显示 Apply to Link 按钮]

[用户点击 Apply to Link 按钮]
  ↓
[调用 API 更新 share link 的 aiAnalysisId 和 aiPortraitId]
  ↓
[更新成功] → [hasUnsavedChanges = false] → [隐藏 Apply to Link 按钮]
  ↓
[更新 savedAnalysisId 和 savedPortraitId]
```

### 6.4 加载与反馈

| 操作            | 加载态表现       | 成功反馈                            | 失败反馈                               |
| --------------- | ---------------- | ----------------------------------- | -------------------------------------- |
| Update Analysis | 按钮显示 loading | Toast: t("gitCard.analysisUpdated") | Toast: t("gitCard.error.updateFailed") |
| Apply to Link   | 按钮显示 loading | Toast: t("gitCard.appliedToLink")   | Toast: t("gitCard.error.applyFailed")  |

---

## 7. 依赖与集成

### 7.1 PRD 依赖关系

| 依赖 PRD                            | 交互点              | 本 PRD 职责                              | 依赖方职责                      |
| ----------------------------------- | ------------------- | ---------------------------------------- | ------------------------------- |
| AI Portrait Share Link 生成优化 PRD | Share link 更新 API | 调用 `/api/share/create` 更新 share link | 提供更新 share link 的 API 支持 |
| AI Portrait Share Link 生成优化 PRD | 状态管理定义        | 实现状态管理逻辑                         | 定义状态管理接口                |

### 7.2 现有系统分析

- **相关现有模块：**

  - `src/client/pages/GitCard.tsx`：GitCard 页面（需要添加状态管理和按钮）
  - `src/client/components/share-button.tsx`：ShareButton 组件（可能需要添加按钮）
  - `src/client/hooks/use-ai-analysis.ts`：AI Analysis hook（获取最新记录）
  - `src/client/hooks/use-ai-portrait.ts`：AI Portrait hook（获取最新记录）
  - `src/client/stores/share-links-store.ts`：Share link store（获取 share link 数据）

- **可复用组件：**

  - `useAIAnalysis` hook：获取最新的 analysis 状态和 ID
  - `useAIPortrait` hook：获取最新的 portrait 状态和 ID
  - `generateShareLink` 函数：更新 share link（已支持更新已存在的 link）

- **需要修改的部分：**
  - GitCard 页面：添加状态管理逻辑和按钮 UI
  - ShareButton 组件（可选）：添加按钮到 drawer 中
  - 类型定义：添加状态管理相关的类型定义

### 7.3 技术依赖

| 依赖项            | 类型 | 说明                  |
| ----------------- | ---- | --------------------- |
| React Hooks       | 现有 | 状态管理和副作用处理  |
| Zustand Store     | 现有 | Share link 状态管理   |
| useAIAnalysis     | 现有 | 获取 AI Analysis 数据 |
| useAIPortrait     | 现有 | 获取 AI Portrait 数据 |
| generateShareLink | 现有 | 更新 share link API   |

---

## 8. 技术可行性

### 8.1 技术方案概述

**状态管理：**

- 使用 React `useState` 管理本地状态（`currentAnalysisId`、`currentPortraitId`、`savedAnalysisId`、`savedPortraitId`）
- 使用 `useMemo` 计算派生状态（`hasUnsavedChanges`、`hasNewVersion`）
- 从 `useShareLinksStore` 获取 share link 数据
- 建议封装为自定义 hook（`useAIPortraitState`）以简化 GitCard 组件逻辑

**数据获取：**

- 使用 `useAIAnalysis` hook 获取最新的 analysis 状态和 ID
- 使用 `useAIPortrait` hook 获取最新的 portrait 状态和 ID
- 通过比较 ID 判断是否有新版本
- 最新记录定义：按创建时间倒序排列的第一条状态为 "done" 的记录

**API 调用：**

- 复用现有的 `generateShareLink` 函数
- API 已支持更新已存在的 share link（见 `src/api/routes/share.ts` 第 139-159 行）

**技术可行性：** ✅ 完全可行

- 所有需要的技术栈都已存在
- 状态管理使用标准 React 模式
- API 已支持所需功能
- 实现复杂度适中，不影响现有功能

---

### 8.2 性能优化策略

- **状态计算优化：** 使用 `useMemo` 缓存派生状态计算（hasNewVersion, hasUnsavedChanges），避免不必要的重新计算
- **事件处理优化：** 使用 `useCallback` 缓存事件处理函数，避免子组件不必要的重渲染
- **组件渲染优化：** 按钮组件使用 `React.memo` 优化，减少不必要的重渲染
- **状态初始化优化：** 使用 ref 或更精确的依赖项（如 `analysisStatus?.analysisId`）避免 useEffect 循环更新

---

## 9. 验收检查清单

### 9.1 前端检查项

- [ ] 状态管理正确实现，区分当前显示和已保存状态
- [ ] Update Analysis 按钮在 `hasNewVersion === true` 时可见且高亮
- [ ] Apply to Link 按钮在 `hasUnsavedChanges === true` 时可见
- [ ] Update Analysis 按钮点击后正确更新页面显示
- [ ] Apply to Link 按钮点击后正确更新 share link
- [ ] 新版本检测逻辑正确（比较当前显示 ID 与最新记录 ID）
- [ ] 按钮加载状态正确显示
- [ ] 成功/失败反馈正确显示（国际化）
- [ ] 错误提示清晰明确且支持国际化
- [ ] 非 ai-portrait 模板不显示这两个按钮
- [ ] 状态初始化逻辑正确（从 share link 或最新记录获取）

### 9.2 集成检查项

- [ ] Update Analysis 按钮能正确获取最新的 analysis 和 portrait 记录
- [ ] Apply to Link 按钮能正确调用 API 更新 share link
- [ ] 更新后的 share link 能正确访问并显示新的分析结果
- [ ] 状态更新后，按钮显示/隐藏逻辑正确
- [ ] 与其他功能（如 Share 按钮）无冲突

### 9.3 边界情况检查项

- [ ] 当前显示的 ID 与最新记录 ID 相同时，Update Analysis 按钮隐藏
- [ ] 当前显示的 ID 与已保存 ID 相同时，Apply to Link 按钮隐藏
- [ ] 最新记录不存在或未完成时，Update Analysis 按钮不可用或显示错误提示
- [ ] API 调用失败时，显示错误提示并允许重试
- [ ] Share link 不存在时，Apply to Link 会创建新的 share link
- [ ] 状态初始化时，如果 share link 不存在，使用最新记录作为初始值
- [ ] share link 存在但 ID 不完整时，视为无效并回退到最新记录
- [ ] hooks 数据尚未加载完成时，显示 loading 占位符
- [ ] 用户没有任何记录时，不显示按钮并显示引导提示
- [ ] 并发点击时，按钮正确禁用并只发送一次请求

### 9.4 国际化检查项

- [ ] 所有新增按钮文案支持国际化
- [ ] 所有错误提示支持国际化
- [ ] locale 文件已更新（en.json / zh.json）
- [ ] 中英文切换后 UI 显示正确

---

### 9.5 单元测试指导

#### 状态管理逻辑测试

- [ ] 测试状态初始化（有 share link 时）
- [ ] 测试状态初始化（无 share link 时）
- [ ] 测试状态初始化（share link ID 不完整时）
- [ ] 测试新版本检测（ID 相同/不同）
- [ ] 测试 hasUnsavedChanges 计算（当前 ID vs 已保存 ID）
- [ ] 测试 Update Analysis 后状态更新
- [ ] 测试 Apply to Link 后状态更新

#### 边界情况测试

- [ ] 最新 analysis 记录不存在
- [ ] 最新 portrait 记录不存在
- [ ] 最新记录状态不是 "done"
- [ ] API 调用网络错误
- [ ] API 调用权限错误
- [ ] 并发快速点击按钮
- [ ] hooks 数据尚未加载完成
- [ ] 用户没有任何历史记录

#### 集成测试

- [ ] Update Analysis 成功后页面内容正确更新
- [ ] Apply to Link 成功后 share link 数据正确更新
- [ ] 状态变化后按钮显示/隐藏逻辑正确
- [ ] 与其他功能（Share 按钮、背景切换）无冲突

---

## 10. 风险评估

| 风险                     | 可能性 | 影响 | 应对措施                                       |
| ------------------------ | ------ | ---- | ---------------------------------------------- |
| 状态管理逻辑复杂导致 bug | 中     | 中   | 充分测试状态流转，使用 TypeScript 确保类型安全 |
| 新版本检测逻辑不准确     | 中     | 低   | 完善检测逻辑，考虑边界情况                     |
| API 调用失败处理不当     | 低     | 中   | 实现完善的错误处理和重试机制                   |
| 与现有功能冲突           | 低     | 中   | 充分测试集成场景，确保不影响现有功能           |

---

## 11. 附录

### 11.1 实现参考

**自定义 Hook 封装建议：**

```typescript
// 建议封装为自定义 hook：src/client/hooks/use-ai-portrait-state.ts
function useAIPortraitState(
  templateType: string,
  shareLink: ShareLink | null,
  analysisStatus: AIAnalysisStatus | null,
  portraitStatus: AIPortraitStatus | null
) {
  const [state, setState] = useState<AIPortraitState>({
    currentAnalysisId: null,
    currentPortraitId: null,
    savedAnalysisId: null,
    savedPortraitId: null,
    hasUnsavedChanges: false,
    hasNewVersion: false,
  });

  const [isLoading, setIsLoading] = useState(false);

  // 状态初始化逻辑...
  // 新版本检测逻辑...
  // 操作函数：updateAnalysis, applyToLink...

  return {
    state,
    hasNewVersion: state.hasNewVersion,
    hasUnsavedChanges: state.hasUnsavedChanges,
    updateAnalysis,
    applyToLink,
    isLoading,
  };
}
```

**在 GitCard.tsx 中使用：**

```typescript
const {
  hasNewVersion,
  hasUnsavedChanges,
  updateAnalysis,
  applyToLink,
  isLoading,
} = useAIPortraitState(templateType, shareLink, analysisStatus, portraitStatus);

// 初始化状态（在自定义 hook 中）
useEffect(() => {
  if (templateType !== "ai-portrait") return;

  // 等待数据加载完成
  if (!analysisStatus || !portraitStatus) return;

  const hasValidShareLink = shareLink?.aiAnalysisId && shareLink?.aiPortraitId;

  if (hasValidShareLink) {
    // 从 share link 初始化
    setState({
      currentAnalysisId: shareLink.aiAnalysisId!,
      currentPortraitId: shareLink.aiPortraitId!,
      savedAnalysisId: shareLink.aiAnalysisId!,
      savedPortraitId: shareLink.aiPortraitId!,
      hasUnsavedChanges: false,
      hasNewVersion: false,
    });
  } else {
    // 从最新记录初始化
    const latestAnalysisId = analysisStatus?.analysisId;
    const latestPortraitId = portraitStatus?.portraitId;
    setState({
      currentAnalysisId: latestAnalysisId || null,
      currentPortraitId: latestPortraitId || null,
      savedAnalysisId: null,
      savedPortraitId: null,
      hasUnsavedChanges: false,
      hasNewVersion: false,
    });
  }
  // 注意：只在 analysisId 和 portraitId 变化时重新初始化
}, [
  templateType,
  shareLink?.aiAnalysisId,
  shareLink?.aiPortraitId,
  analysisStatus?.analysisId,
  portraitStatus?.portraitId,
]);

// 检测新版本（在自定义 hook 中）
const hasNewVersion = useMemo(() => {
  if (templateType !== "ai-portrait") return false;

  const latestAnalysisId = analysisStatus?.analysisId;
  const latestPortraitId = portraitStatus?.portraitId;

  // 确保最新记录状态为 "done"
  const analysisReady = analysisStatus?.status === "done";
  const portraitReady = portraitStatus?.status === "done";

  if (!analysisReady || !portraitReady) return false;

  return (
    (latestAnalysisId && latestAnalysisId !== state.currentAnalysisId) ||
    (latestPortraitId && latestPortraitId !== state.currentPortraitId)
  );
}, [
  templateType,
  analysisStatus?.analysisId,
  analysisStatus?.status,
  portraitStatus?.portraitId,
  portraitStatus?.status,
  state.currentAnalysisId,
  state.currentPortraitId,
]);

// Update Analysis 处理（在自定义 hook 中）
const updateAnalysis = useCallback(async () => {
  if (isLoading) return;

  const latestAnalysisId = analysisStatus?.analysisId;
  const latestPortraitId = portraitStatus?.portraitId;

  // 验证最新记录
  if (!latestAnalysisId) {
    toast.error(t("gitCard.error.noNewAnalysis"));
    return;
  }
  if (!latestPortraitId) {
    toast.error(t("gitCard.error.noNewPortrait"));
    return;
  }
  if (analysisStatus?.status !== "done" || portraitStatus?.status !== "done") {
    toast.error(t("gitCard.error.recordsNotReady"));
    return;
  }

  setIsLoading(true);

  try {
    setState((prev) => ({
      ...prev,
      currentAnalysisId: latestAnalysisId,
      currentPortraitId: latestPortraitId,
      hasUnsavedChanges:
        latestAnalysisId !== prev.savedAnalysisId ||
        latestPortraitId !== prev.savedPortraitId,
    }));

    toast.success(t("gitCard.analysisUpdated"));
  } finally {
    setIsLoading(false);
  }
}, [isLoading, analysisStatus, portraitStatus, t]);

// Apply to Link 处理（在自定义 hook 中）
const applyToLink = useCallback(async () => {
  if (isLoading) return;
  if (!state.hasUnsavedChanges) return;

  const { currentAnalysisId, currentPortraitId } = state;

  if (!currentAnalysisId || !currentPortraitId) {
    toast.error(t("gitCard.error.missingBoth"));
    return;
  }

  setIsLoading(true);

  try {
    await generateShareLink(
      templateType,
      null,
      currentAnalysisId,
      currentPortraitId
    );

    setState((prev) => ({
      ...prev,
      savedAnalysisId: currentAnalysisId,
      savedPortraitId: currentPortraitId,
      hasUnsavedChanges: false,
    }));

    toast.success(t("gitCard.appliedToLink"));
  } catch (error) {
    console.error("Apply to link failed:", error);
    toast.error(t("gitCard.error.applyFailed"));
  } finally {
    setIsLoading(false);
  }
}, [isLoading, state, templateType, t]);
```

### 11.2 术语表

| 术语              | 定义                                       |
| ----------------- | ------------------------------------------ |
| currentAnalysisId | 当前页面显示使用的 Analysis ID             |
| currentPortraitId | 当前页面显示使用的 Portrait ID             |
| savedAnalysisId   | Share link 中保存的 Analysis ID            |
| savedPortraitId   | Share link 中保存的 Portrait ID            |
| hasUnsavedChanges | 是否有未保存的更改（当前显示与已保存不同） |
| hasNewVersion     | 是否有新版本可用（最新记录与当前显示不同） |

### 11.3 变更记录

| 版本 | 日期       | 变更内容                                                                     |
| ---- | ---------- | ---------------------------------------------------------------------------- |
| 1.0  | 2025-12-27 | 初稿                                                                         |
| 1.1  | 2025-12-27 | 根据审查建议补充 UI 三态规则、错误场景、边界情况处理、单元测试指导和性能优化 |
