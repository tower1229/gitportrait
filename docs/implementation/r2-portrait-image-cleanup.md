# R2 AI 肖像图片定时清理机制

## 概述

定期扫描清理孤立 R2 文件的机制，用于自动检测和删除 R2 存储中不存在对应数据库记录的 AI 肖像图片文件，防止存储空间浪费。

**创建日期**: 2025-01-01
**维护者**: 开发团队
**状态**: ✅ 已实现并修复

## 功能说明

### 核心功能

1. **扫描 R2 文件**: 扫描所有 `ai-portraits/` 前缀的图片文件
2. **提取 portraitId**: 从 R2 key 路径或 customMetadata 中提取 portraitId
3. **数据库比对**: 批量查询数据库，找出不存在的 portraitId（孤立文件）
4. **批量删除**: 删除孤立的 R2 文件，释放存储空间

### R2 路径格式

```
ai-portraits/{userId}/{year}/{month}/{portraitId}.{ext}
```

示例：
```
ai-portraits/user-123/2025/01/550e8400-e29b-41d4-a716-446655440000.png
```

## 实现细节

### 文件位置

- **清理服务**: `src/services/portrait/portrait-image-cleanup.ts`
- **定时任务**: `src/worker/index.ts` (scheduled handler)
- **管理 API**: `src/api/routes/portrait.ts` (`POST /api/ai/portrait/admin`)

### 核心函数

```typescript
export async function cleanupOrphanedPortraitImages(
  db: D1DatabaseLike,
  r2: R2BucketLike,
  cursor?: string,
  config?: CleanupConfig
): Promise<CleanupResult>
```

### 清理流程

```
1. 扫描 R2 文件
   └─> 使用 R2.list() 扫描 ai-portraits/ 前缀
   └─> 支持分页（cursor）处理大量文件
   └─> 默认每次扫描 500 个文件

2. 提取 portraitId
   └─> 优先从 customMetadata 获取（如果存在）
   └─> 否则从路径解析：ai-portraits/{userId}/{year}/{month}/{portraitId}.{ext}
   └─> 验证 UUID 格式（8-4-4-4-12）

3. 批量查询数据库
   └─> 使用 IN 查询检查 portraitId 是否存在
   └─> 分批查询（每批最多 999 个，避免 SQLite 参数限制）
   └─> 找出不存在的 portraitId（孤立文件）

4. 批量删除
   └─> 使用 R2.delete() 批量删除孤立文件
   └─> 支持分批删除（默认每批 100 个）
   └─> 批量失败时自动降级为逐个删除
```

### 性能优化

1. **批量操作**
   - 批量查询数据库（避免 N+1 查询）
   - 批量删除 R2 文件（R2 支持数组参数）
   - SQLite IN 查询分批处理（每批最多 999 个）

2. **分页处理**
   - 每次扫描限制 500 个文件（可配置）
   - 使用 cursor 支持分页继续扫描

3. **超时控制**
   - 必须在 30 秒内完成（Cloudflare Workers 限制）
   - 分批处理，避免单次操作超时

### 配置参数

```typescript
interface CleanupConfig {
  /** 每次扫描的最大文件数（默认 500） */
  maxScanPerRun?: number;
  /** 批量删除的最大文件数（默认 100） */
  batchDeleteSize?: number;
  /** 是否启用详细日志（默认 false） */
  verbose?: boolean;
}
```

## 使用方法

### 自动清理（定时任务）

清理任务会在每天 UTC 00:00 自动执行，与 share link 清理任务一起运行。

**Cron 配置** (`wrangler.jsonc`):

```jsonc
{
  "triggers": {
    "crons": ["0 0 * * *"]  // 每天 UTC 00:00
  }
}
```

**执行位置**: `src/worker/index.ts` 的 `scheduled` handler

### 手动触发清理

#### 1. 查看统计信息（无需认证）

```bash
curl -X POST "https://your-domain.com/api/ai/portrait/admin" \
  -H "Content-Type: application/json" \
  -d '{"action": "stats"}'
```

**响应**:

```json
{
  "success": true,
  "stats": {
    "r2Available": true,
    "cleanupEnabled": true,
    "defaultConfig": {
      "maxScanPerRun": 500,
      "batchDeleteSize": 100
    }
  },
  "timestamp": 1704067200000
}
```

#### 2. 执行清理（需要认证）

```bash
curl -X POST "https://your-domain.com/api/ai/portrait/admin" \
  -H "Content-Type: application/json" \
  -d '{
    "action": "cleanup",
    "refreshToken": "your-admin-token",
    "cursor": null,
    "maxScanPerRun": 500,
    "batchDeleteSize": 100
  }'
```

**参数说明**:

- `action`: 必须为 `"cleanup"`
- `refreshToken`: 管理令牌（从环境变量 `REFRESH_CACHE_TOKEN` 获取）
- `cursor`: 可选，分页游标（用于继续上次的扫描）
- `maxScanPerRun`: 可选，每次扫描的最大文件数（默认 500）
- `batchDeleteSize`: 可选，批量删除的大小（默认 100）

**响应**:

```json
{
  "success": true,
  "message": "Cleanup completed",
  "result": {
    "scanned": 1250,
    "orphaned": 15,
    "deleted": 15,
    "failed": 0,
    "freedSpace": 15728640,
    "duration": 2345,
    "processedAt": "2025-01-01T00:00:00.000Z",
    "errors": [],
    "hasMore": true,
    "nextCursor": "eyJjdXJzb3IiOiI..."
  }
}
```

**分页处理**:

如果 `hasMore` 为 `true`，表示还有更多文件需要处理。可以使用 `nextCursor` 继续清理：

```bash
curl -X POST "https://your-domain.com/api/ai/portrait/admin" \
  -H "Content-Type: application/json" \
  -d '{
    "action": "cleanup",
    "refreshToken": "your-admin-token",
    "cursor": "eyJjdXJzb3IiOiI..."
  }'
```

## 关键实现细节

### 1. SQLite 参数限制处理

SQLite 的 `IN` 查询有参数数量限制（通常是 999 个），实现中已处理：

```typescript
const SQLITE_IN_LIMIT = 999;

// 分批查询，避免超过 SQLite 参数限制
for (let i = 0; i < portraitIds.length; i += SQLITE_IN_LIMIT) {
  const batch = portraitIds.slice(i, i + SQLITE_IN_LIMIT);
  const existingPortraits = await drizzleDb
    .select({ id: aiPortraits.id })
    .from(aiPortraits)
    .where(inArray(aiPortraits.id, batch));
  // ...
}
```

### 2. 路径格式验证

严格验证 R2 key 路径格式，防止误操作：

```typescript
// 验证路径格式：必须是 5 个部分
if (parts.length !== 5 || parts[0] !== "ai-portraits") {
  console.warn(`Invalid path format: ${obj.key}`);
  continue;
}

// 验证 UUID 格式（8-4-4-4-12）
if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(portraitId)) {
  console.warn(`Invalid portraitId format: ${portraitId}`);
  continue;
}
```

### 3. customMetadata 优先

优先从 customMetadata 获取 portraitId，提高可靠性：

```typescript
// 优先从 customMetadata 获取
const portraitIdFromMetadata = obj.customMetadata?.portraitId;
if (portraitIdFromMetadata) {
  portraitId = portraitIdFromMetadata;
} else {
  // 从路径解析
  portraitId = extractFromPath(obj.key);
}
```

### 4. 批量删除降级策略

批量删除失败时自动降级为逐个删除：

```typescript
try {
  await r2.delete(batch); // 批量删除
  result.deleted += batch.length;
} catch (error) {
  // 批量失败，逐个删除
  for (const key of batch) {
    try {
      await r2.delete(key);
      result.deleted++;
    } catch (singleError) {
      result.failed++;
      result.errors.push(`Failed to delete ${key}: ${singleError}`);
    }
  }
}
```

## 错误处理

### 常见错误

1. **R2 不可用**
   ```json
   {
     "success": false,
     "error": "R2 bucket not available"
   }
   ```

2. **未授权**
   ```json
   {
     "success": false,
     "error": "Unauthorized"
   }
   ```

3. **批量删除失败**
   - 如果批量删除失败，会自动降级为逐个删除
   - 错误信息会记录在 `result.errors` 中

### 日志

清理过程会输出详细日志（如果 `verbose: true`）：

```
[PortraitImageCleanup] Starting cleanup, cursor: none
[PortraitImageCleanup] Scanned 500 files, hasMore: true
[PortraitImageCleanup] Found 15 orphaned files
[PortraitImageCleanup] Cleanup completed: scanned=500, orphaned=15, deleted=15, failed=0, duration=2345ms
```

## 监控建议

### 关键指标

1. **扫描文件数** (`scanned`)
   - 监控 R2 中 AI 图片的总数趋势

2. **孤立文件数** (`orphaned`)
   - 如果持续增长，说明可能存在数据不一致问题

3. **删除成功率** (`deleted / orphaned`)
   - 应该接近 100%，如果失败率高需要检查 R2 权限

4. **处理时间** (`duration`)
   - 应该 < 30 秒，如果接近限制需要调整 `maxScanPerRun`

5. **释放空间** (`freedSpace`)
   - 监控存储空间释放情况

### 告警建议

- 孤立文件数 > 100：可能存在数据同步问题
- 删除失败率 > 10%：需要检查 R2 权限和网络
- 处理时间 > 25 秒：需要减少 `maxScanPerRun` 或增加 cron 频率

## 故障排查

### 问题：清理没有删除任何文件

**可能原因**:
1. 所有文件都有对应的数据库记录（正常情况）
2. R2 路径格式不匹配
3. portraitId 提取逻辑有误

**排查步骤**:
1. 检查 R2 中是否有 `ai-portraits/` 前缀的文件
2. 检查文件路径格式是否正确
3. 查看详细日志（`verbose: true`）
4. 手动触发清理并检查响应

### 问题：删除失败率高

**可能原因**:
1. R2 权限不足
2. 网络问题
3. 文件已被删除

**排查步骤**:
1. 检查 R2 bucket 的权限配置
2. 查看 `result.errors` 中的具体错误信息
3. 检查 R2 存储状态

### 问题：处理超时

**可能原因**:
1. 文件数量过多
2. `maxScanPerRun` 设置过大

**解决方案**:
1. 减少 `maxScanPerRun`（如 300）
2. 使用分页继续处理（`cursor`）
3. 增加 cron 执行频率（如每天两次）

### 问题：定时任务没有执行

**可能原因**:
1. Cron 配置错误
2. Worker 部署问题
3. R2 绑定未配置

**排查步骤**:
1. 检查 `wrangler.jsonc` 中的 cron 配置
2. 检查 Worker 部署日志
3. 检查环境变量和绑定配置

## 安全考虑

1. **认证机制**
   - 清理操作需要 `REFRESH_CACHE_TOKEN` 认证
   - 统计查询无需认证（只读操作）

2. **数据安全**
   - 清理前会验证文件是否真的孤立（数据库查询）
   - 删除操作不可逆，需要谨慎操作

3. **性能影响**
   - 清理操作会扫描 R2 和查询数据库
   - 建议在低峰期执行（默认 UTC 00:00）

## 已知限制

1. **SQLite 参数限制**
   - 已通过分批查询解决（每批最多 999 个）

2. **Cloudflare Workers 超时**
   - 必须在 30 秒内完成
   - 通过分页和批量操作优化

3. **分页处理**
   - 如果文件很多，需要多次运行才能清理完
   - 可以通过 cursor 继续上次的扫描

## 未来优化

1. **增量清理**
   - 只扫描最近修改的文件
   - 使用 R2 的 `uploaded` 时间戳过滤

2. **并行处理**
   - 使用 Cloudflare Workers 的 `waitUntil` 并行处理多个批次

3. **清理策略**
   - 支持基于时间的清理（如删除 90 天前的文件）
   - 支持基于用户配额的清理（如 Free 用户最多保留 10 张）

4. **监控集成**
   - 集成 Cloudflare Analytics
   - 发送清理报告到监控系统

## 相关文档

- **实现代码**: `src/services/portrait/portrait-image-cleanup.ts`
- **定时任务**: `src/worker/index.ts`
- **管理 API**: `src/api/routes/portrait.ts`
- **清理脚本**: `scripts/cleanup-portrait-images.ts`
- **类型定义**: `src/shared/types/platform/bindings.ts`

## 更新日志

- **2025-01-01**: 初始实现
  - 实现核心清理功能
  - 添加定时任务集成
  - 添加管理 API 端点
  - 修复 SQLite 参数限制问题
  - 添加路径格式验证
  - 支持 customMetadata 优先提取
  - 添加存储空间统计

