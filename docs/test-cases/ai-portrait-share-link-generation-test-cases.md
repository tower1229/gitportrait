# AI Portrait Share Link 生成功能测试用例

| 属性     | 值                           |
| -------- | ---------------------------- |
| 版本     | 1.0                          |
| 创建日期 | 2025-12-27                   |
| 关联 PRD | 2025-12-27-ai-portrait-share-link-generation-prd.md |
| 测试类型 | 功能测试、集成测试、边界测试 |

---

## 测试范围

本测试用例文档覆盖以下功能模块：

1. 数据库 Schema 扩展（新增 `aiAnalysisId` 和 `aiPortraitId` 字段）
2. API 参数验证与存储逻辑（`POST /api/share/create`）
3. Share Link 数据获取逻辑扩展（`GET /api/share/:token`）
4. 前端生成逻辑调整（GitCard 页面和 ShareButton 组件）
5. 类型定义更新
6. 国际化支持

---

## 1. 后端 API 测试用例

### 1.1 POST /api/share/create - AI Portrait 模板参数验证

#### TC-BE-001: AI Portrait 模板成功创建 Share Link（提供 aiAnalysisId 和 aiPortraitId）

**前置条件：**
- 用户已登录
- 用户已生成 AI Analysis（状态为 `done`）
- 用户已生成 AI Portrait（状态为 `done`）
- `aiAnalysisId` 和 `aiPortraitId` 都属于当前用户

**测试步骤：**
1. 调用 `POST /api/share/create`
2. 请求体：
   ```json
   {
     "templateType": "ai-portrait",
     "aiAnalysisId": "valid-analysis-id",
     "aiPortraitId": "valid-portrait-id"
   }
   ```

**预期结果：**
- HTTP 状态码：200
- 响应包含：
  - `shareLink`: 完整的分享链接 URL
  - `linkToken`: 链接 token
  - `expiresAt`: 过期时间（时间戳）
  - `exists`: false（新创建的链接）
  - `templateType`: "ai-portrait"
  - `aiAnalysisId`: "valid-analysis-id"
  - `aiPortraitId`: "valid-portrait-id"
- 数据库 `share_links` 表中新增一条记录，包含 `ai_analysis_id` 和 `ai_portrait_id`

---

#### TC-BE-002: AI Portrait 模板缺少 aiAnalysisId

**前置条件：**
- 用户已登录
- 用户已生成 AI Portrait

**测试步骤：**
1. 调用 `POST /api/share/create`
2. 请求体：
   ```json
   {
     "templateType": "ai-portrait",
     "aiPortraitId": "valid-portrait-id"
   }
   ```

**预期结果：**
- HTTP 状态码：400
- 错误信息：包含国际化错误提示（如 "AI Portrait template requires both aiAnalysisId and aiPortraitId"）

---

#### TC-BE-003: AI Portrait 模板缺少 aiPortraitId

**前置条件：**
- 用户已登录
- 用户已生成 AI Analysis

**测试步骤：**
1. 调用 `POST /api/share/create`
2. 请求体：
   ```json
   {
     "templateType": "ai-portrait",
     "aiAnalysisId": "valid-analysis-id"
   }
   ```

**预期结果：**
- HTTP 状态码：400
- 错误信息：包含国际化错误提示

---

#### TC-BE-004: AI Portrait 模板同时提供 backgroundId（互斥验证）

**前置条件：**
- 用户已登录
- 用户已生成 AI Analysis 和 AI Portrait

**测试步骤：**
1. 调用 `POST /api/share/create`
2. 请求体：
   ```json
   {
     "templateType": "ai-portrait",
     "aiAnalysisId": "valid-analysis-id",
     "aiPortraitId": "valid-portrait-id",
     "backgroundId": "some-background-id"
   }
   ```

**预期结果：**
- HTTP 状态码：400
- 错误信息：提示不能同时提供 `backgroundId` 和 `aiAnalysisId`

---

#### TC-BE-005: AI Portrait 模板提供的 aiAnalysisId 不存在

**前置条件：**
- 用户已登录

**测试步骤：**
1. 调用 `POST /api/share/create`
2. 请求体：
   ```json
   {
     "templateType": "ai-portrait",
     "aiAnalysisId": "non-existent-id",
     "aiPortraitId": "valid-portrait-id"
   }
   ```

**预期结果：**
- HTTP 状态码：403
- 错误信息：提示 Analysis 不存在或不属于当前用户

---

#### TC-BE-006: AI Portrait 模板提供的 aiPortraitId 不存在

**前置条件：**
- 用户已登录
- 用户已生成 AI Analysis

**测试步骤：**
1. 调用 `POST /api/share/create`
2. 请求体：
   ```json
   {
     "templateType": "ai-portrait",
     "aiAnalysisId": "valid-analysis-id",
     "aiPortraitId": "non-existent-id"
   }
   ```

**预期结果：**
- HTTP 状态码：403
- 错误信息：提示 Portrait 不存在或不属于当前用户

---

#### TC-BE-007: AI Portrait 模板提供的 aiAnalysisId 属于其他用户

**前置条件：**
- 用户 A 已登录
- 用户 B 拥有有效的 `aiAnalysisId` 和 `aiPortraitId`

**测试步骤：**
1. 以用户 A 身份调用 `POST /api/share/create`
2. 请求体使用用户 B 的 ID：
   ```json
   {
     "templateType": "ai-portrait",
     "aiAnalysisId": "user-b-analysis-id",
     "aiPortraitId": "user-b-portrait-id"
   }
   ```

**预期结果：**
- HTTP 状态码：403
- 错误信息：提示 Analysis 或 Portrait 不属于当前用户

---

#### TC-BE-008: 其他模板提供 aiAnalysisId（不允许）

**前置条件：**
- 用户已登录

**测试步骤：**
1. 调用 `POST /api/share/create`
2. 请求体：
   ```json
   {
     "templateType": "contribute",
     "aiAnalysisId": "valid-analysis-id",
     "aiPortraitId": "valid-portrait-id"
   }
   ```

**预期结果：**
- HTTP 状态码：400
- 错误信息：提示非 ai-portrait 模板不能提供 `aiAnalysisId` 或 `aiPortraitId`

---

#### TC-BE-009: AI Portrait 模板更新已存在的 Share Link

**前置条件：**
- 用户已登录
- 用户已存在该模板的 active share link（包含 `aiAnalysisId` 和 `aiPortraitId`）
- 用户已生成新的 AI Analysis 和 AI Portrait

**测试步骤：**
1. 调用 `POST /api/share/create`
2. 请求体：
   ```json
   {
     "templateType": "ai-portrait",
     "aiAnalysisId": "new-analysis-id",
     "aiPortraitId": "new-portrait-id",
     "forceUpdate": true
   }
   ```

**预期结果：**
- HTTP 状态码：200
- 响应中 `exists`: true
- 数据库记录中的 `ai_analysis_id` 和 `ai_portrait_id` 已更新为新值

---

### 1.2 GET /api/share/:token - Share Link 数据获取

#### TC-BE-010: 获取包含 AI Analysis 和 Portrait 数据的 Share Link

**前置条件：**
- Share link 存在且未过期
- Share link 的 `templateType` 为 "ai-portrait"
- Share link 包含有效的 `aiAnalysisId` 和 `aiPortraitId`
- 对应的 Analysis 和 Portrait 数据存在

**测试步骤：**
1. 调用 `GET /api/share/{token}`（无需认证）

**预期结果：**
- HTTP 状态码：200
- 响应包含：
  - `userData`: 用户数据
  - `multiDimensionScore`: 多维度评分
  - `templateType`: "ai-portrait"
  - `aiAnalysisId`: Analysis ID
  - `aiPortraitId`: Portrait ID
  - `analysisResult`: AI 分析结果（包含 `slogan`、`items` 等字段）
  - `portraitResult`: AI 画像结果（包含 `tagline`、`taglineZh`、`imageUrl`、`status` 等字段）
  - `expiresAt`: 过期时间
  - `linkToken`: 链接 token

---

#### TC-BE-011: 获取 Share Link 时 Analysis 数据不存在

**前置条件：**
- Share link 存在且未过期
- Share link 包含 `aiAnalysisId`，但对应的 Analysis 记录已被删除

**测试步骤：**
1. 调用 `GET /api/share/{token}`

**预期结果：**
- HTTP 状态码：200（不失败，但 `analysisResult` 为 `undefined`）
- 或返回适当的错误提示（根据实现决策）

---

#### TC-BE-012: 获取 Share Link 时 Portrait 数据不存在

**前置条件：**
- Share link 存在且未过期
- Share link 包含 `aiPortraitId`，但对应的 Portrait 记录已被删除

**测试步骤：**
1. 调用 `GET /api/share/{token}`

**预期结果：**
- HTTP 状态码：200（不失败，但 `portraitResult` 为 `undefined`）
- 或返回适当的错误提示（根据实现决策）

---

#### TC-BE-013: 传统模板 Share Link 仍然正常返回（向后兼容）

**前置条件：**
- Share link 存在且未过期
- Share link 的 `templateType` 为 "contribute"
- Share link 包含 `backgroundId`（无 `aiAnalysisId` 和 `aiPortraitId`）

**测试步骤：**
1. 调用 `GET /api/share/{token}`

**预期结果：**
- HTTP 状态码：200
- 响应包含：
  - `templateType`: "contribute"
  - `backgroundId`: 背景图片 ID
  - 不包含 `aiAnalysisId`、`aiPortraitId`、`analysisResult`、`portraitResult`

---

## 2. 前端功能测试用例

### 2.1 GitCard 页面 - AI Portrait 模板初始化

#### TC-FE-001: 用户首次进入 AI Portrait 模板（无 Share Link）

**前置条件：**
- 用户已登录
- 用户已生成 AI Analysis（状态为 `done`）
- 用户已生成 AI Portrait（状态为 `done`）
- 用户尚未创建该模板的 Share Link

**测试步骤：**
1. 用户访问 `/git-card?template=ai-portrait`

**预期结果：**
- 页面正常加载
- 显示 AI Portrait 卡片内容（包括 Analysis 和 Portrait 数据）
- 自动调用 `POST /api/share/create` 创建 Share Link
- Share 按钮可用

---

#### TC-FE-002: 用户首次进入 AI Portrait 模板（缺少 Analysis）

**前置条件：**
- 用户已登录
- 用户未生成 AI Analysis 或 Analysis 状态不是 `done`

**测试步骤：**
1. 用户访问 `/git-card?template=ai-portrait`

**预期结果：**
- 页面显示国际化错误提示：`t("gitCard.error.missingAnalysis")`
- Share 按钮不可用或显示相应的错误提示

---

#### TC-FE-003: 用户首次进入 AI Portrait 模板（缺少 Portrait）

**前置条件：**
- 用户已登录
- 用户已生成 AI Analysis（状态为 `done`）
- 用户未生成 AI Portrait 或 Portrait 状态不是 `done`

**测试步骤：**
1. 用户访问 `/git-card?template=ai-portrait`

**预期结果：**
- 页面显示国际化错误提示：`t("gitCard.error.missingPortrait")`
- Share 按钮不可用或显示相应的错误提示

---

#### TC-FE-004: 用户首次进入 AI Portrait 模板（两者皆缺）

**前置条件：**
- 用户已登录
- 用户未生成 AI Analysis 和 AI Portrait

**测试步骤：**
1. 用户访问 `/git-card?template=ai-portrait`

**预期结果：**
- 页面显示国际化错误提示：`t("gitCard.error.missingBoth")`

---

#### TC-FE-005: 用户进入 AI Portrait 模板（已存在 Share Link）

**前置条件：**
- 用户已登录
- 用户已存在该模板的 Share Link（包含 `aiAnalysisId` 和 `aiPortraitId`）
- 对应的 Analysis 和 Portrait 数据存在

**测试步骤：**
1. 用户访问 `/git-card?template=ai-portrait`

**预期结果：**
- 页面使用 Share Link 中保存的 `aiAnalysisId` 和 `aiPortraitId` 加载数据
- 显示对应的 Analysis 和 Portrait 内容
- Share 按钮可用，显示已存在的 Share Link

---

#### TC-FE-006: 用户进入 AI Portrait 模板（Share Link 中的数据已被删除）

**前置条件：**
- 用户已登录
- 用户已存在该模板的 Share Link
- Share Link 中保存的 `aiAnalysisId` 或 `aiPortraitId` 对应的数据已被删除

**测试步骤：**
1. 用户访问 `/git-card?template=ai-portrait`

**预期结果：**
- 页面显示国际化错误提示，引导用户重新生成 Analysis 或 Portrait

---

### 2.2 GitCard 页面 - Update Analysis 和 Apply to Link 按钮

#### TC-FE-007: Update Analysis 按钮显示和功能

**前置条件：**
- 用户已登录
- 用户在 AI Portrait 模板页面
- 用户有新的 AI Analysis 和 AI Portrait 记录（与当前显示的不同）

**测试步骤：**
1. 检查页面上是否显示 "Update Analysis" 按钮
2. 点击 "Update Analysis" 按钮

**预期结果：**
- "Update Analysis" 按钮可见（当有新版本时高亮显示）
- 点击后，页面更新为显示最新的 Analysis 和 Portrait 数据
- 显示 Toast 提示：`t("gitCard.analysisUpdated")`
- "Apply to Link" 按钮出现（`hasUnsavedChanges = true`）

---

#### TC-FE-008: Apply to Link 按钮显示和功能

**前置条件：**
- 用户已登录
- 用户在 AI Portrait 模板页面
- 用户点击了 "Update Analysis"，当前显示的数据与 Share Link 中保存的不同（`hasUnsavedChanges = true`）

**测试步骤：**
1. 检查页面上是否显示 "Apply to Link" 按钮
2. 点击 "Apply to Link" 按钮

**预期结果：**
- "Apply to Link" 按钮可见（当有未保存更改时）
- 点击后，调用 `POST /api/share/create` 更新 Share Link 的 `aiAnalysisId` 和 `aiPortraitId`
- 更新成功后，显示 Toast 提示：`t("gitCard.appliedToLink")`
- "Apply to Link" 按钮隐藏（`hasUnsavedChanges = false`）

---

#### TC-FE-009: Change Background 和 Apply Background 按钮隐藏

**前置条件：**
- 用户已登录
- 用户在 AI Portrait 模板页面

**测试步骤：**
1. 检查页面上是否显示 "Change Background" 和 "Apply Background" 按钮

**预期结果：**
- "Change Background" 和 "Apply Background" 按钮不可见（仅在非 ai-portrait 模板显示）

---

#### TC-FE-010: 非 AI Portrait 模板不显示 Update Analysis 和 Apply to Link

**前置条件：**
- 用户已登录
- 用户在非 AI Portrait 模板页面（如 "contribute"）

**测试步骤：**
1. 检查页面上是否显示 "Update Analysis" 和 "Apply to Link" 按钮

**预期结果：**
- "Update Analysis" 和 "Apply to Link" 按钮不可见
- "Change Background" 和 "Apply Background" 按钮正常显示

---

### 2.3 ShareButton 组件

#### TC-FE-011: AI Portrait 模板生成 Share Link

**前置条件：**
- 用户已登录
- 用户在 AI Portrait 模板页面
- 用户已生成 AI Analysis 和 AI Portrait

**测试步骤：**
1. 点击 Share 按钮
2. 点击 "Copy Link" 或 "Generate Link"

**预期结果：**
- Share Link 成功生成
- 包含正确的 `aiAnalysisId` 和 `aiPortraitId`
- 可以成功复制和访问 Share Link

---

#### TC-FE-012: AI Portrait 模板 Share Link 生成失败（缺少数据）

**前置条件：**
- 用户已登录
- 用户在 AI Portrait 模板页面
- 用户未生成 AI Analysis 或 AI Portrait

**测试步骤：**
1. 点击 Share 按钮

**预期结果：**
- 显示国际化错误提示（`t("gitCard.error.missingAnalysis")` 等）
- Share Link 未生成

---

### 2.4 SharedCard 页面

#### TC-FE-013: 访问 AI Portrait Share Link

**前置条件：**
- Share Link 存在且未过期
- Share Link 包含有效的 `aiAnalysisId` 和 `aiPortraitId`

**测试步骤：**
1. 访问 Share Link URL（`/shared/{token}`）

**预期结果：**
- 页面正常加载（无需登录）
- 显示完整的 AI Portrait 卡片内容：
  - 用户基本信息（头像、名称、统计数据）
  - AI 分析结果（Slogan、Multi-Item Analysis）
  - AI 画像图片（来自 `portraitResult.imageUrl`）
- 页面底部显示 "Generate Mine" CTA 按钮（国际化文案：`t("sharedCard.generateMine")`）

---

#### TC-FE-014: 访问传统模板 Share Link（向后兼容）

**前置条件：**
- Share Link 存在且未过期
- Share Link 的 `templateType` 为 "contribute"
- Share Link 包含 `backgroundId`

**测试步骤：**
1. 访问 Share Link URL

**预期结果：**
- 页面正常加载
- 显示传统模板的卡片内容（不包含 AI Analysis 和 Portrait 数据）

---

## 3. 国际化测试用例

### 3.1 国际化文案显示

#### TC-I18N-001: 所有新增按钮和错误提示支持国际化

**前置条件：**
- 用户已登录
- 系统支持语言切换（中文/英文）

**测试步骤：**
1. 切换到中文语言
2. 检查所有新增的 UI 元素和错误提示
3. 切换到英文语言
4. 再次检查所有新增的 UI 元素和错误提示

**预期结果：**
- 所有新增的按钮、错误提示、Toast 消息都显示对应的国际化文案
- 中文和英文切换后，文案正确显示

**需要验证的国际化 Key：**
- `gitCard.updateAnalysis`
- `gitCard.applyToLink`
- `gitCard.analysisUpdated`
- `gitCard.appliedToLink`
- `gitCard.newVersionAvailable`
- `gitCard.error.missingAnalysis`
- `gitCard.error.missingPortrait`
- `gitCard.error.missingBoth`
- `share.error.aiPortraitRequiresBoth`
- `share.error.invalidParams`
- `share.error.notOwned`
- `sharedCard.generateMine`

---

## 4. 数据库迁移测试用例

### 4.1 数据库 Schema 扩展

#### TC-DB-001: 数据库迁移成功执行

**前置条件：**
- 数据库包含现有的 `share_links` 表
- 表中有现有数据

**测试步骤：**
1. 执行数据库迁移脚本
2. 验证表结构

**预期结果：**
- 迁移成功执行
- `share_links` 表新增 `ai_analysis_id` 和 `ai_portrait_id` 字段
- 现有数据不受影响（字段值为 `NULL`）
- 外键约束正确设置

---

#### TC-DB-002: 数据库迁移回滚

**前置条件：**
- 已执行迁移脚本

**测试步骤：**
1. 执行迁移回滚

**预期结果：**
- 回滚成功
- 表结构恢复到迁移前的状态

---

## 5. 集成测试用例

### 5.1 完整流程测试

#### TC-INT-001: 完整 AI Portrait Share Link 生成和访问流程

**前置条件：**
- 用户已登录
- 用户已生成 AI Analysis 和 AI Portrait

**测试步骤：**
1. 用户访问 `/git-card?template=ai-portrait`
2. 页面自动加载最新的 Analysis 和 Portrait 数据
3. 页面自动创建 Share Link
4. 用户点击 Share 按钮
5. 用户复制 Share Link
6. 在新标签页中访问 Share Link（无需登录）

**预期结果：**
- 所有步骤执行成功
- Share Link 可以正常访问
- SharedCard 页面显示完整的 AI Portrait 卡片内容

---

#### TC-INT-002: Update Analysis 和 Apply to Link 完整流程

**前置条件：**
- 用户已登录
- 用户在 AI Portrait 模板页面
- 用户已有 Share Link
- 用户生成了新的 AI Analysis 和 AI Portrait

**测试步骤：**
1. 用户点击 "Update Analysis" 按钮
2. 页面更新为显示最新的数据
3. "Apply to Link" 按钮出现
4. 用户点击 "Apply to Link" 按钮
5. Share Link 更新成功
6. 用户访问更新后的 Share Link

**预期结果：**
- 所有步骤执行成功
- Share Link 中的 `aiAnalysisId` 和 `aiPortraitId` 已更新为新值
- 访问 Share Link 显示最新的数据

---

## 6. 边界情况测试用例

### 6.1 边界条件

#### TC-EDGE-001: Share Link 中的 Analysis ID 对应数据已被删除

**前置条件：**
- Share Link 存在且未过期
- Share Link 包含 `aiAnalysisId`，但对应的 Analysis 记录已被删除

**测试步骤：**
1. 访问 Share Link

**预期结果：**
- 页面显示适当的错误提示（国际化）
- 或优雅降级（不显示 Analysis 数据，但显示其他内容）

---

#### TC-EDGE-002: Share Link 中的 Portrait ID 对应数据已被删除

**前置条件：**
- Share Link 存在且未过期
- Share Link 包含 `aiPortraitId`，但对应的 Portrait 记录已被删除

**测试步骤：**
1. 访问 Share Link

**预期结果：**
- 页面显示适当的错误提示（国际化）
- 或优雅降级（不显示 Portrait 图片，但显示其他内容）

---

#### TC-EDGE-003: Share Link 过期

**前置条件：**
- Share Link 已过期

**测试步骤：**
1. 访问过期的 Share Link

**预期结果：**
- HTTP 状态码：410
- 错误信息：提示 Share Link 已过期

---

## 7. 性能测试用例

### 7.1 性能考虑

#### TC-PERF-001: Share Link 生成性能

**测试步骤：**
1. 并发创建多个 AI Portrait Share Links（同一用户）
2. 测量响应时间

**预期结果：**
- 响应时间在可接受范围内（< 2秒）
- 无并发冲突

---

## 8. 测试执行记录

| 测试用例 ID | 测试状态 | 执行日期 | 执行人 | 备注 |
| ----------- | -------- | -------- | ------ | ---- |
| TC-BE-001   | 待执行   | -        | -      | -    |
| TC-BE-002   | 待执行   | -        | -      | -    |
| ...         | ...      | ...      | ...    | ...  |

---

## 9. 已知问题和限制

- 无

---

## 10. 测试覆盖率目标

- 功能测试覆盖率：100%
- 边界测试覆盖率：100%
- 集成测试覆盖率：核心流程 100%
- 国际化测试覆盖率：100%

