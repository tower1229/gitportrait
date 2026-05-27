# Extended 数据拆分 - 单元测试行为提取

## PHASE 1: 行为提取

从 PRD 和测试用例文档中提取的适合单元测试的行为（排除 UI、集成、E2E、性能、视觉需求）：

1. **fetchExtendedGitHubData 方法不再获取时间统计数据**
   - 行为：调用 `fetchExtendedGitHubData` 时，返回的 `extendedData.timeStats` 字段始终为空数组 `[]`
   - 测试范围：方法返回值验证

2. **fetchTimeStatsData 方法从核心数据读取仓库列表**
   - 行为：`fetchTimeStatsData` 从数据库读取 `recentRepositoriesData`，解析 JSON，转换为 `fetchTimeStats` 需要的格式
   - 测试范围：数据读取、JSON 解析、格式转换

3. **fetchTimeStatsData 在核心数据不存在时抛出错误**
   - 行为：当数据库中没有 `recentRepositoriesData` 时，抛出错误 "Core extended data not found"
   - 测试范围：错误处理

4. **fetchTimeStatsData 在用户不存在时抛出错误**
   - 行为：当用户不存在时，抛出错误 "User not found"
   - 测试范围：错误处理

5. **updateTimeStatsData（legacy）只更新 timeStats 相关字段**
   - 行为：`updateTimeStatsData` 执行时，只更新 `timeStatsData`、`timeStatsCount` 等字段，不更新 `fetchedAt` 和 `expiresAt`
   - 测试范围：数据库更新字段验证（legacy 路径，已 @deprecated）

6. **updateTimeStatsData（legacy）超时不污染 core updateStatus**
   - 行为：超时时抛出错误，且 **不** 将 core `updateStatus` 设为 `failed`
   - 测试范围：超时机制、错误处理

7. **saveExtendedData 保留现有的 timeStatsData**
   - 行为：当更新核心数据时，如果现有记录存在 `timeStatsData`，则保留原有值，不覆盖为空数组
   - 测试范围：数据保存逻辑

8. **saveExtendedData 在新记录时使用空数组**
   - 行为：当创建新记录时，如果不存在 `timeStatsData`，则使用空数组的 JSON 字符串
   - 测试范围：数据保存逻辑

9. **checkExtendedDataStatus 返回 coreDataValid**
   - 行为：`checkExtendedDataStatus` 返回 `coreDataValid` 字段，当核心数据完整且 `updateStatus === "completed"` 时为 `true`
   - 测试范围：状态检查逻辑

10. **checkExtendedDataStatus 返回 timeStatsValid 和 timeStatsExists**
    - 行为：`checkExtendedDataStatus` 返回 `timeStatsValid`（时间统计数据是否有效）和 `timeStatsExists`（时间统计数据是否存在）字段
    - 测试范围：状态检查逻辑

11. **checkExtendedDataStatus 向后兼容**
    - 行为：`checkExtendedDataStatus` 返回的 `valid` 字段仅检查核心数据，与 `coreDataValid` 保持一致（向后兼容）
    - 测试范围：向后兼容性

12. **API 端点检查核心数据是否存在**
    - 行为：`POST /api/github/extended/time-stats` 端点检查 `coreDataValid`，如果为 `false`，返回 400 错误码 `TIME_STATS_CORE_REQUIRED`
    - 测试范围：API 验证逻辑

13. **API 端点在 timeStats 已存在时返回 already_done/skipped**
    - 行为：已有较新 timeStats 时 POST（无 force）返回 200 + `already_done` 或 `skipped`，而非 400
    - 测试范围：API 成功/跳过流程

14. **API 端点成功触发多步 time stats 获取**
    - 行为：验证通过后调用 `startOrContinueTimeStatsFetch`，**不**调用 `markAsUpdating`，立即返回 `actionTaken` + `progress`
    - 测试范围：API 成功流程

15. **TimeStatsFetchOrchestrator 多步 job（v1.1 endpoint 分步）**
    - 行为：单 step 只 poll 一个 endpoint；persist merge；`ready_continue`；多轮 `retry_partial` 直到 aggregate ready 或 `maxTotalSteps`；finalize；stale 检测；失败时不写 core `updateStatus`
    - 测试文件：`src/__tests__/services/github/time-stats-multi-step.test.ts`, `src/__tests__/services/github/time-stats-job-utils.test.ts`

16. **GET /api/github/data/validity 透传 fetch 进度字段**
    - 行为：响应 `extendedData` 包含 `timeStatsFetchStatus`、`timeStatsFetchProgress`、`timeStatsActionRequired`
    - 测试文件：`src/__tests__/api/routes/github-data-validity-route.test.ts`
