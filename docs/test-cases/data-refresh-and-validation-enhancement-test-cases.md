# 测试用例：数据刷新与完整性验证增强

| Field   | Value                                    |
| ------- | ---------------------------------------- |
| PRD     | `data-refresh-and-validation-enhancement-prd.md` |
| Version | 1.0                                      |
| Date    | 2025-01-20                               |
| Scope   | 统一数据刷新 × 数据完整性检测 × 免费重试 × 前端反馈 |

---

## 1. 测试环境与前置条件

- **环境**：本地/Preview/Production
- **账号**：
  - **A（Free）**：无 Pro 订阅
  - **B（Pro）**：有有效 Pro 订阅
- **数据准备**：
  - 用户 A 和 B 各有至少一条 `contributeDatas` 记录
  - 用户 A 和 B 各有至少一条 `githubExtendedDatas` 记录（可选，用于测试缺失场景）
  - 用户 B 已进行过数据刷新（`lastFullUpdate` 有值）
  - 准备一些数据不完整的场景（如 `updateStatus` 为 "failed" 或关键字段为 null）

---

## 2. 用例编号规则

- `DRV-API-*`：API 接口测试
- `DRV-HOOK-*`：前端 Hook 测试
- `DRV-UI-*`：页面/UI/交互测试
- `DRV-INT-*`：集成测试
- `DRV-ERR-*`：异常场景测试
- `DRV-QUOTA-*`：配额相关测试

---

## 3. API 测试用例

### DRV-API-001 统一数据刷新 - 基础数据更新成功

- **前置**：Pro 用户 B，有刷新配额
- **步骤**：
  1. 调用 `POST /api/github/data`
  2. 等待响应返回
- **期望**：
  - 返回 200 状态码
  - `success: true`
  - `data.userData` 包含最新的基础数据
  - `data.dataVersionLabel` 已更新（格式：`Data-YYYYMMDD-HHmm`）
  - `metadata.extendedDataUpdated: "pending"`（表示已触发后台更新）
  - `metadata.extendedDataMessage` 包含提示信息
  - 数据库 `contributeDatas` 表的 `updateStatus` 为 "completed"
  - 数据库 `contributeDatas` 表的 `lastUpdated` 已更新

### DRV-API-002 统一数据刷新 - Extended 数据后台更新

- **前置**：Pro 用户 B，刚完成基础数据刷新
- **步骤**：
  1. 调用 `POST /api/github/data` 后立即返回
  2. 等待 5-10 秒
  3. 调用 `GET /api/github/data/validity` 检查 extended 数据状态
- **期望**：
  - 基础数据刷新立即返回（不等待 extended 数据）
  - 响应中 `metadata.extendedDataUpdated: "pending"`
  - 后续检查时，`extendedData.updateStatus` 从 "pending" 变为 "updating" 再变为 "completed"
  - 数据库 `githubExtendedDatas` 表的 `updateStatus` 最终为 "completed"

### DRV-API-003 统一数据刷新 - 配额检查（只检查一次）

- **前置**：Pro 用户 B，当天已刷新过一次
- **步骤**：
  1. 调用 `POST /api/github/data`
- **期望**：
  - 返回 429 状态码
  - 错误信息提示配额限制
  - 只调用一次 `assertManualRefreshAllowed`（通过日志验证）
  - 不更新基础数据，也不更新 extended 数据

### DRV-API-004 统一数据刷新 - Free 用户权限拒绝

- **前置**：Free 用户 A
- **步骤**：
  1. 调用 `POST /api/github/data`
- **期望**：
  - 返回 403 状态码
  - 错误信息提示需要 Pro 订阅
  - 不更新任何数据

### DRV-API-005 统一数据刷新 - 基础数据更新失败

- **前置**：Pro 用户 B，模拟基础数据更新失败（如 GitHub API 错误）
- **步骤**：
  1. 调用 `POST /api/github/data`
- **期望**：
  - 返回 500 状态码或错误响应
  - `success: false`
  - 错误信息明确
  - 不触发 extended 数据更新
  - 数据库 `contributeDatas` 表的 `updateStatus` 为 "failed"

### DRV-API-006 数据完整性检测 - 数据完整场景

- **前置**：用户有完整的基础数据和 extended 数据
- **步骤**：
  1. 调用 `GET /api/github/data/validity`
- **期望**：
  - 返回 200 状态码
  - `success: true`
  - `data.basicData.exists: true`
  - `data.basicData.valid: true`
  - `data.basicData.updateStatus: "completed"`
  - `data.basicData.issues: []`（空数组）
  - `data.extendedData.exists: true`
  - `data.extendedData.valid: true`
  - `data.extendedData.updateStatus: "completed"`
  - `data.extendedData.issues: []`（空数组）
  - `data.isComplete: true`
  - `data.requiresRetry: false`

### DRV-API-007 数据完整性检测 - 基础数据缺失

- **前置**：用户没有 `contributeDatas` 记录
- **步骤**：
  1. 调用 `GET /api/github/data/validity`
- **期望**：
  - 返回 200 状态码
  - `data.basicData.exists: false`
  - `data.basicData.valid: false`
  - `data.basicData.issues` 包含 "数据不存在" 或类似描述
  - `data.isComplete: false`
  - `data.requiresRetry: true`

### DRV-API-008 数据完整性检测 - 基础数据更新状态异常

- **前置**：用户有 `contributeDatas` 记录，但 `updateStatus` 为 "failed"
- **步骤**：
  1. 调用 `GET /api/github/data/validity`
- **期望**：
  - 返回 200 状态码
  - `data.basicData.exists: true`
  - `data.basicData.valid: false`
  - `data.basicData.updateStatus: "failed"`
  - `data.basicData.issues` 包含 "更新状态异常" 或类似描述
  - `data.isComplete: false`

### DRV-API-009 数据完整性检测 - 基础数据关键字段缺失

- **前置**：用户有 `contributeDatas` 记录，但 `login` 字段为空或 `commits` 为 null
- **步骤**：
  1. 调用 `GET /api/github/data/validity`
- **期望**：
  - 返回 200 状态码
  - `data.basicData.exists: true`
  - `data.basicData.updateStatus: "completed"`
  - `data.basicData.valid: false`
  - `data.basicData.issues` 包含具体字段问题（如：["login 字段为空", "commits 字段为 null"]）
  - `data.isComplete: false`

### DRV-API-010 数据完整性检测 - Extended 数据缺失

- **前置**：用户没有 `githubExtendedDatas` 记录
- **步骤**：
  1. 调用 `GET /api/github/data/validity`
- **期望**：
  - 返回 200 状态码
  - `data.extendedData.exists: false`
  - `data.extendedData.valid: false`
  - `data.extendedData.issues` 包含 "数据不存在" 或类似描述
  - `data.isComplete: false`

### DRV-API-011 数据完整性检测 - Extended 数据关键字段为 null

- **前置**：用户有 `githubExtendedDatas` 记录，但 `recentRepositoriesData` 或 `commitsData` 为 null
- **步骤**：
  1. 调用 `GET /api/github/data/validity`
- **期望**：
  - 返回 200 状态码
  - `data.extendedData.exists: true`
  - `data.extendedData.updateStatus: "completed"`
  - `data.extendedData.valid: false`
  - `data.extendedData.issues` 包含具体字段问题（如：["recentRepositoriesData 字段为 null", "commitsData 字段为 null"]）
  - `data.isComplete: false`

### DRV-API-012 数据完整性检测 - Extended 数据更新中状态

- **前置**：用户有 `githubExtendedDatas` 记录，`updateStatus` 为 "updating"
- **步骤**：
  1. 调用 `GET /api/github/data/validity`
- **期望**：
  - 返回 200 状态码
  - `data.extendedData.exists: true`
  - `data.extendedData.updateStatus: "updating"`
  - `data.extendedData.valid: false`（更新中视为不完整）
  - `data.extendedData.issues` 可能包含 "数据正在更新中" 或类似描述
  - `data.isComplete: false`

### DRV-API-013 免费重试 - 数据不完整时成功修复

- **前置**：用户数据不完整（如基础数据 `valid: false`）
- **步骤**：
  1. 调用 `POST /api/github/data/retry`（不传参数，自动修复所有不完整数据）
  2. 等待修复完成
  3. 调用 `GET /api/github/data/validity` 验证修复结果
- **期望**：
  - 返回 200 状态码
  - `success: true`
  - `data.basicDataFixed: true`（如果基础数据被修复）
  - `data.extendedDataFixed: true`（如果 extended 数据被修复）
  - `data.beforeFix.basicDataValid: false`
  - `data.afterFix.basicDataValid: true`（如果基础数据被修复）
  - 后续验证时，`data.isComplete: true`
  - **不消耗刷新配额**（通过配额记录验证）

### DRV-API-014 免费重试 - 数据已完整时拒绝重试

- **前置**：用户数据已完整（`basicData.valid: true && extendedData.valid: true`）
- **步骤**：
  1. 调用 `POST /api/github/data/retry`
- **期望**：
  - 返回 400 状态码
  - `success: false`
  - `error: "Data is already complete. No retry needed."`
  - `data.basicData.valid: true`
  - `data.extendedData.valid: true`
  - 不更新任何数据

### DRV-API-015 免费重试 - 只修复基础数据

- **前置**：用户基础数据不完整，extended 数据完整
- **步骤**：
  1. 调用 `POST /api/github/data/retry`（不传参数）
- **期望**：
  - 返回 200 状态码
  - `data.basicDataFixed: true`
  - `data.extendedDataFixed: false`
  - 只调用 `userDataService.getUserCompleteData()`，不调用 `extendedService.forceUpdateExtendedData()`
  - 基础数据被修复，extended 数据保持不变

### DRV-API-016 免费重试 - 只修复 Extended 数据

- **前置**：用户基础数据完整，extended 数据不完整
- **步骤**：
  1. 调用 `POST /api/github/data/retry`（不传参数）
- **期望**：
  - 返回 200 状态码
  - `data.basicDataFixed: false`
  - `data.extendedDataFixed: true`
  - 不调用 `userDataService.getUserCompleteData()`，只调用 `extendedService.forceUpdateExtendedData()`
  - Extended 数据被修复，基础数据保持不变

### DRV-API-017 免费重试 - 指定修复类型（fixBasicData）

- **前置**：用户基础数据和 extended 数据都不完整
- **步骤**：
  1. 调用 `POST /api/github/data/retry`，请求体：`{ "fixBasicData": true }`
- **期望**：
  - 返回 200 状态码
  - `data.basicDataFixed: true`
  - `data.extendedDataFixed: false`
  - 只修复基础数据，不修复 extended 数据

### DRV-API-018 免费重试 - 指定修复类型（fixExtendedData）

- **前置**：用户基础数据和 extended 数据都不完整
- **步骤**：
  1. 调用 `POST /api/github/data/retry`，请求体：`{ "fixExtendedData": true }`
- **期望**：
  - 返回 200 状态码
  - `data.basicDataFixed: false`
  - `data.extendedDataFixed: true`
  - 只修复 extended 数据，不修复基础数据

### DRV-API-019 免费重试 - Free 用户可用

- **前置**：Free 用户 A，数据不完整
- **步骤**：
  1. 调用 `POST /api/github/data/retry`
- **期望**：
  - 返回 200 状态码（不检查 Pro 权限）
  - 数据修复成功
  - 不消耗刷新配额

### DRV-API-020 免费重试 - 修复失败处理

- **前置**：用户数据不完整，模拟修复失败（如 GitHub API 错误）
- **步骤**：
  1. 调用 `POST /api/github/data/retry`
- **期望**：
  - 返回 500 状态码或错误响应
  - `success: false`
  - 错误信息明确
  - `data.beforeFix` 包含修复前的状态
  - `data.afterFix` 可能不存在或显示失败状态

---

## 4. 前端 Hook 测试用例

### DRV-HOOK-001 useDataValidity - 初始加载

- **前置**：用户登录，进入 Settings 页面
- **步骤**：
  1. 页面加载时自动调用 `useDataValidity` hook
- **期望**：
  - Hook 自动触发 API 请求 `GET /api/github/data/validity`
  - 返回数据完整性状态
  - `isLoading` 初始为 `true`，请求完成后为 `false`
  - `error` 为 `null`（成功时）

### DRV-HOOK-002 useDataValidity - SWR 配置正确

- **前置**：使用 `useDataValidity` hook
- **步骤**：
  1. 观察 SWR 行为
- **期望**：
  - `revalidateOnFocus: false`（焦点切换时不重复检测）
  - `refreshInterval: 0`（不自动刷新）
  - 仅在页面加载时自动获取一次

### DRV-HOOK-003 useDataValidity - 刷新后自动重新检测

- **前置**：用户完成数据刷新
- **步骤**：
  1. 调用 `POST /api/github/data` 刷新数据
  2. 刷新完成后，调用 `mutate()` 重新检测
- **期望**：
  - Hook 自动重新调用 API
  - 返回最新的数据完整性状态
  - `isComplete` 可能从 `false` 变为 `true`

### DRV-HOOK-004 useDataValidity - 重试后自动重新检测

- **前置**：用户完成重试修复
- **步骤**：
  1. 调用 `POST /api/github/data/retry` 修复数据
  2. 修复完成后，调用 `mutate()` 重新检测
- **期望**：
  - Hook 自动重新调用 API
  - 返回最新的数据完整性状态
  - `isComplete` 从 `false` 变为 `true`

### DRV-HOOK-005 useDataValidity - API 错误处理

- **前置**：模拟 API 调用失败
- **步骤**：
  1. Hook 调用 API 时返回错误
- **期望**：
  - `error` 包含错误信息
  - `isLoading: false`
  - 数据状态为 `null` 或默认值

---

## 5. UI 测试用例

### DRV-UI-001 刷新按钮 - Loading 状态显示

- **前置**：Pro 用户 B，有刷新配额
- **步骤**：
  1. 点击刷新按钮
  2. 观察按钮状态
- **期望**：
  - 按钮立即显示 loading 图标
  - 按钮文案变为 "更新中..." 或类似
  - 按钮处于禁用状态（不可点击）
  - 等待基础数据更新完成（不等待 extended 数据）

### DRV-UI-002 刷新按钮 - 更新完成后恢复正常

- **前置**：Pro 用户 B，正在刷新数据
- **步骤**：
  1. 等待刷新完成
- **期望**：
  - Loading 状态消失
  - 按钮文案恢复正常（如 "刷新"）
  - 按钮恢复可用状态
  - 显示成功提示（Toast："数据更新成功"）

### DRV-UI-003 刷新按钮 - 更新失败处理

- **前置**：Pro 用户 B，模拟刷新失败
- **步骤**：
  1. 点击刷新按钮
  2. 等待错误响应
- **期望**：
  - Loading 状态消失
  - 按钮恢复正常
  - 显示错误提示（Toast：错误信息）
  - 用户可以看到具体错误原因

### DRV-UI-004 刷新按钮 - Extended 数据后台更新提示

- **前置**：Pro 用户 B，刷新数据后
- **步骤**：
  1. 刷新完成后，观察页面提示
- **期望**：
  - 显示提示信息："扩展数据正在后台更新，可能需要几分钟"
  - 提示信息清晰明确
  - 用户可以通过数据完整性检测查看更新状态

### DRV-UI-005 数据完整性状态 - 正常状态显示

- **前置**：用户数据完整
- **步骤**：
  1. 进入 Settings 页面
- **期望**：
  - 显示数据完整性状态（如绿色图标或 "数据完整"）
  - 不显示重试按钮
  - 状态信息清晰

### DRV-UI-006 数据完整性状态 - 不健全状态显示

- **前置**：用户数据不完整
- **步骤**：
  1. 进入 Settings 页面
- **期望**：
  - 显示数据不健全提示（如橙色或红色图标）
  - 显示具体问题描述（基于 `issues` 数组）
  - 显示重试按钮
  - 提示信息明确，用户能理解问题

### DRV-UI-007 数据不健全提示 - 问题描述展示

- **前置**：用户数据不完整，有多个问题
- **步骤**：
  1. 查看数据不健全提示
- **期望**：
  - 显示所有问题（如："基础数据更新状态异常"、"extended 数据 recentRepositoriesData 字段为 null"）
  - 问题描述清晰易懂
  - 用户可以理解需要修复什么

### DRV-UI-008 重试按钮 - 可见性（数据不健全时）

- **前置**：用户数据不完整
- **步骤**：
  1. 进入 Settings 页面
- **期望**：
  - 重试按钮可见
  - 按钮文案清晰（如 "重试修复"）
  - 所有用户（Free 和 Pro）都能看到

### DRV-UI-009 重试按钮 - 可见性（数据完整时）

- **前置**：用户数据完整
- **步骤**：
  1. 进入 Settings 页面
- **期望**：
  - 重试按钮不可见或隐藏
  - 不显示重试相关 UI

### DRV-UI-010 重试按钮 - Loading 状态

- **前置**：用户数据不完整，点击重试
- **步骤**：
  1. 点击重试按钮
  2. 观察按钮状态
- **期望**：
  - 按钮立即显示 loading 图标
  - 按钮文案变为 "重试中..." 或类似
  - 按钮处于禁用状态

### DRV-UI-011 重试按钮 - 修复完成后状态

- **前置**：用户正在重试修复
- **步骤**：
  1. 等待修复完成
- **期望**：
  - Loading 状态消失
  - 按钮恢复正常或隐藏（如果数据已完整）
  - 显示成功提示（Toast："数据修复成功"）
  - 数据完整性状态更新为正常

### DRV-UI-012 重试按钮 - 修复失败处理

- **前置**：用户数据不完整，模拟重试失败
- **步骤**：
  1. 点击重试按钮
  2. 等待错误响应
- **期望**：
  - Loading 状态消失
  - 按钮恢复正常
  - 显示错误提示（Toast：错误信息）

### DRV-UI-013 重试按钮 - 数据已完整时拒绝提示

- **前置**：用户数据已完整，但尝试重试（边界情况）
- **步骤**：
  1. 如果重试按钮仍然可见（异常情况），点击重试
- **期望**：
  - 显示错误提示（Toast："数据已完整，无需重试"）
  - 不执行修复操作

### DRV-UI-014 数据完整性检测 - Loading 状态（可选）

- **前置**：页面正在检测数据完整性
- **步骤**：
  1. 观察状态区域
- **期望**：
  - 状态区域可能显示 loading 图标（如果实现）
  - 检测完成后显示结果

### DRV-UI-015 数据完整性检测 - 错误状态显示

- **前置**：数据完整性检测 API 调用失败
- **步骤**：
  1. 观察状态区域
- **期望**：
  - 显示错误图标或提示
  - 错误信息清晰
  - 用户可以重试检测

---

## 6. 集成测试用例

### DRV-INT-001 完整刷新流程 - 基础数据 + Extended 数据

- **前置**：Pro 用户 B，有刷新配额
- **步骤**：
  1. 点击刷新按钮
  2. 等待基础数据更新完成
  3. 等待 extended 数据后台更新完成（通过轮询检测）
  4. 检查数据完整性
- **期望**：
  - 刷新按钮显示 loading，等待基础数据完成
  - 基础数据更新成功，版本标签更新
  - Extended 数据在后台更新，最终状态为 "completed"
  - 数据完整性检测显示 `isComplete: true`
  - 只消耗一次刷新配额

### DRV-INT-002 数据不健全检测与修复流程

- **前置**：用户数据不完整
- **步骤**：
  1. 进入 Settings 页面
  2. 系统自动检测数据完整性
  3. 显示数据不健全提示和重试按钮
  4. 点击重试按钮
  5. 等待修复完成
  6. 系统自动重新检测
- **期望**：
  - 页面加载时自动检测数据完整性
  - 正确显示数据不健全提示和问题描述
  - 重试按钮可见且可用
  - 点击重试后，数据被修复
  - 修复完成后，提示消失，状态更新为正常
  - 不消耗刷新配额

### DRV-INT-003 刷新后自动检测数据完整性

- **前置**：Pro 用户 B，数据可能不完整
- **步骤**：
  1. 点击刷新按钮
  2. 刷新完成后，系统自动重新检测数据完整性
- **期望**：
  - 刷新完成后，`useDataValidity` hook 自动调用 `mutate()`
  - 数据完整性状态更新
  - 如果数据已完整，重试按钮隐藏
  - 如果数据仍不完整，显示重试按钮

### DRV-INT-004 重试后自动检测数据完整性

- **前置**：用户数据不完整
- **步骤**：
  1. 点击重试按钮
  2. 修复完成后，系统自动重新检测数据完整性
- **期望**：
  - 修复完成后，`useDataValidity` hook 自动调用 `mutate()`
  - 数据完整性状态更新为正常
  - 重试按钮隐藏

### DRV-INT-005 配额检查流程 - 刷新消耗配额，重试不消耗

- **前置**：Pro 用户 B，当天还有刷新配额
- **步骤**：
  1. 记录当前配额状态
  2. 调用 `POST /api/github/data` 刷新数据
  3. 记录刷新后配额状态
  4. 如果数据不完整，调用 `POST /api/github/data/retry` 重试
  5. 记录重试后配额状态
- **期望**：
  - 刷新消耗一次配额（`dataRefreshLastAt` 更新）
  - 重试不消耗配额（`dataRefreshLastAt` 不变）
  - 配额检查逻辑正确

### DRV-INT-006 资源优化 - 只修复有问题的数据

- **前置**：用户基础数据不完整，extended 数据完整
- **步骤**：
  1. 调用 `POST /api/github/data/retry`（不传参数）
  2. 观察 API 调用日志
- **期望**：
  - 只调用 `userDataService.getUserCompleteData()`
  - 不调用 `extendedService.forceUpdateExtendedData()`
  - 基础数据被修复，extended 数据保持不变
  - 节省资源，不重复请求

---

## 7. 异常场景测试用例

### DRV-ERR-001 统一刷新 - Extended 数据更新超时

- **前置**：Pro 用户 B，extended 数据更新需要超过 30 秒
- **步骤**：
  1. 调用 `POST /api/github/data`
  2. 观察 extended 数据更新状态
- **期望**：
  - 基础数据更新立即返回
  - Extended 数据在后台更新，即使超时也不影响响应
  - 前端可以通过数据完整性检测接口查看状态
  - 如果更新失败，`updateStatus` 为 "failed"，`errorMessage` 有记录

### DRV-ERR-002 统一刷新 - Extended 数据更新失败

- **前置**：Pro 用户 B，模拟 extended 数据更新失败（如 GitHub API 错误）
- **步骤**：
  1. 调用 `POST /api/github/data`
  2. 等待 extended 数据更新完成（或失败）
  3. 检查数据完整性
- **期望**：
  - 基础数据更新成功
  - Extended 数据更新失败，`updateStatus` 为 "failed"
  - 数据库 `errorMessage` 字段有错误记录
  - 数据完整性检测显示 `extendedData.valid: false`
  - 前端显示重试按钮

### DRV-ERR-003 数据完整性检测 - 数据库查询失败

- **前置**：模拟数据库连接失败
- **步骤**：
  1. 调用 `GET /api/github/data/validity`
- **期望**：
  - 返回 500 状态码或错误响应
  - 错误信息明确
  - 前端正确处理错误，显示错误提示

### DRV-ERR-004 免费重试 - 修复部分成功

- **前置**：用户基础数据和 extended 数据都不完整
- **步骤**：
  1. 调用 `POST /api/github/data/retry`
  2. 模拟基础数据修复成功，extended 数据修复失败
- **期望**：
  - 返回部分成功响应
  - `data.basicDataFixed: true`
  - `data.extendedDataFixed: false`
  - 错误信息明确说明 extended 数据修复失败
  - 前端显示部分成功提示

### DRV-ERR-005 免费重试 - 连续调用防滥用

- **前置**：用户数据已完整
- **步骤**：
  1. 连续多次调用 `POST /api/github/data/retry`
- **期望**：
  - 每次调用都返回 400 错误
  - 错误信息："Data is already complete. No retry needed."
  - 不执行任何修复操作
  - 不消耗配额

### DRV-ERR-006 前端 Hook - 网络错误处理

- **前置**：模拟网络断开
- **步骤**：
  1. 使用 `useDataValidity` hook
  2. 触发 API 请求
- **期望**：
  - Hook 正确处理网络错误
  - `error` 包含错误信息
  - 用户可以重试

### DRV-ERR-007 前端 UI - 并发操作处理

- **前置**：用户正在刷新数据
- **步骤**：
  1. 在刷新过程中，尝试点击重试按钮（如果可见）
- **期望**：
  - 重试按钮在刷新过程中应该不可见或禁用
  - 或者显示明确提示："数据正在刷新中，请稍后再试"
  - 避免并发操作导致的状态混乱

---

## 8. 边界条件测试用例

### DRV-BOUND-001 数据完整性检测 - 空 issues 数组

- **前置**：用户数据完整，所有字段都正常
- **步骤**：
  1. 调用 `GET /api/github/data/validity`
- **期望**：
  - `basicData.issues: []`（空数组，不是 null 或 undefined）
  - `extendedData.issues: []`（空数组，不是 null 或 undefined）

### DRV-BOUND-002 数据完整性检测 - 多个 issues

- **前置**：用户数据有多个问题（如多个字段为 null）
- **步骤**：
  1. 调用 `GET /api/github/data/validity`
- **期望**：
  - `issues` 数组包含所有问题描述
  - 每个问题描述清晰明确
  - 前端可以正确展示所有问题

### DRV-BOUND-003 免费重试 - 不传参数时的行为

- **前置**：用户基础数据和 extended 数据都不完整
- **步骤**：
  1. 调用 `POST /api/github/data/retry`，不传请求体
- **期望**：
  - 自动修复所有不完整的数据
  - `data.basicDataFixed: true`
  - `data.extendedDataFixed: true`

### DRV-BOUND-004 免费重试 - 同时指定 fixBasicData 和 fixExtendedData

- **前置**：用户基础数据和 extended 数据都不完整
- **步骤**：
  1. 调用 `POST /api/github/data/retry`，请求体：`{ "fixBasicData": true, "fixExtendedData": true }`
- **期望**：
  - 同时修复基础数据和 extended 数据
  - `data.basicDataFixed: true`
  - `data.extendedDataFixed: true`

### DRV-BOUND-005 统一刷新 - 首次刷新（无历史数据）

- **前置**：新用户，没有任何数据
- **步骤**：
  1. 调用 `POST /api/github/data`
- **期望**：
  - 成功创建基础数据记录
  - 成功创建 extended 数据记录
  - 数据完整性检测显示 `isComplete: true`

---

## 9. 性能测试用例

### DRV-PERF-001 数据完整性检测 - 响应时间

- **前置**：用户有完整数据
- **步骤**：
  1. 调用 `GET /api/github/data/validity`
  2. 测量响应时间
- **期望**：
  - 响应时间 < 500ms（只查询数据库，不做复杂计算）
  - 性能影响小

### DRV-PERF-002 统一刷新 - 基础数据响应时间

- **前置**：Pro 用户 B
- **步骤**：
  1. 调用 `POST /api/github/data`
  2. 测量基础数据更新响应时间
- **期望**：
  - 基础数据更新响应时间合理（取决于 GitHub API）
  - 不等待 extended 数据，立即返回

### DRV-PERF-003 免费重试 - 响应时间

- **前置**：用户数据不完整
- **步骤**：
  1. 调用 `POST /api/github/data/retry`
  2. 测量响应时间
- **期望**：
  - 响应时间合理（取决于需要修复的数据类型和 GitHub API）
  - 只修复有问题的数据，不重复请求已完整的数据

---

## 10. 回归测试用例

### DRV-REG-001 现有刷新功能不受影响

- **前置**：Pro 用户 B
- **步骤**：
  1. 调用 `POST /api/github/data`（现有接口）
  2. 验证基础数据更新
- **期望**：
  - 基础数据更新功能正常
  - 响应格式兼容（新增字段不影响现有功能）
  - 配额检查逻辑不变

### DRV-REG-002 现有 Extended 数据获取不受影响

- **前置**：用户有 extended 数据
- **步骤**：
  1. 调用 `GET /api/github/extended`（现有接口）
  2. 调用 `GET /api/github/extended/status`（现有接口）
- **期望**：
  - 现有接口功能正常
  - 响应格式不变
  - 不影响现有功能

### DRV-REG-003 Settings 页面其他功能不受影响

- **前置**：用户登录
- **步骤**：
  1. 进入 Settings 页面
  2. 验证其他功能模块
- **期望**：
  - 其他功能模块正常
  - 新增功能不影响现有 UI
  - 页面布局合理

---

## 11. 测试数据准备

### 11.1 正常数据

- 用户 A（Free）：有完整的基础数据和 extended 数据
- 用户 B（Pro）：有完整的基础数据和 extended 数据，有刷新配额

### 11.2 异常数据

- 用户 C：没有 `contributeDatas` 记录
- 用户 D：有 `contributeDatas` 记录，但 `updateStatus` 为 "failed"
- 用户 E：有 `contributeDatas` 记录，但 `login` 字段为空
- 用户 F：没有 `githubExtendedDatas` 记录
- 用户 G：有 `githubExtendedDatas` 记录，但 `recentRepositoriesData` 为 null
- 用户 H：有 `githubExtendedDatas` 记录，但 `updateStatus` 为 "updating"

### 11.3 配额数据

- 用户 I（Pro）：当天已刷新过一次（配额已用）
- 用户 J（Pro）：当天未刷新（有配额）

---

## 12. 测试执行计划

### 12.1 测试阶段

1. **单元测试**：API 接口、Service 方法、Hook 逻辑
2. **集成测试**：完整流程、数据流、配额检查
3. **UI 测试**：页面交互、状态展示、错误处理
4. **回归测试**：现有功能不受影响

### 12.2 测试优先级

- **P0（必须）**：所有 API 测试用例、核心 UI 测试用例、集成测试用例
- **P1（重要）**：异常场景测试用例、边界条件测试用例
- **P2（可选）**：性能测试用例、回归测试用例

### 12.3 测试环境

- **开发环境**：本地开发，用于快速验证
- **预览环境**：Preview 部署，用于集成测试
- **生产环境**：Production 部署，用于最终验证（谨慎）

---

## 13. 验收标准

### 13.1 功能验收

- [ ] 所有 P0 测试用例通过
- [ ] 所有 P1 测试用例通过
- [ ] 数据刷新流程完整（基础数据 + extended 数据）
- [ ] 数据完整性检测准确
- [ ] 免费重试机制可用
- [ ] 前端反馈完善

### 13.2 性能验收

- [ ] 数据完整性检测响应时间 < 500ms
- [ ] 统一刷新基础数据响应时间合理
- [ ] 免费重试响应时间合理

### 13.3 用户体验验收

- [ ] 刷新按钮 loading 状态清晰
- [ ] 数据不健全提示明确
- [ ] 重试按钮可用且不消耗配额
- [ ] 错误提示友好

---

## 14. 已知问题与限制

### 14.1 技术限制

- Extended 数据更新采用后台异步模式，不等待完成（避免 waitUntil 30 秒超时）
- 前端需要通过轮询数据完整性检测接口来查看 extended 数据更新状态

### 14.2 设计决策

- 不检查数据时效性（过期时间），因为数据本身有自动刷新机制
- 免费重试接口严格检查数据完整性，防止滥用
- 只修复不完整的数据，节省资源

---

## 15. 附录

### 15.1 相关文档

- PRD：`docs/prd/data-refresh-and-validation-enhancement-prd.md`
- API 规范：见 PRD 第 7 节
- UI 规范：见 PRD 第 6 节

### 15.2 测试工具

- API 测试：Postman / curl / 自动化测试脚本
- UI 测试：浏览器开发者工具 / 自动化测试框架
- 数据库检查：D1 数据库查询工具

---

**文档版本：** 1.0
**最后更新：** 2025-01-20
**维护者：** [待补充]

