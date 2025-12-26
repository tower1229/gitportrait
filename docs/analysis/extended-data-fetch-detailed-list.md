# Extended 数据获取详细清单

> 用于分析如何精简数据以提升性能并避免超时

## 📋 当前数据获取流程

### 整体流程

```
1. 获取用户仓库列表 (1次 API 调用)
2. 分类和筛选仓库
3. 获取仓库详细信息（包含 README 内容）
4. 获取 Commits 数据
5. 提取 README 信息
6. 获取技术栈文件
```

---

## 1️⃣ 获取用户仓库列表

**API 调用次数**: 1 次

**API**: `GET /users/{username}/repos?per_page=100&sort=pushed`

**用途**: 获取用户的所有仓库列表

**数据量**: 最多 100 个仓库（如果需要更多，需要分页）

**耗时**: ~500ms - 1s

---

## 2️⃣ 分类和筛选仓库

**API 调用次数**: 0 次（本地处理）

**处理逻辑**:

- 过滤已归档仓库
- 智能评分排序（或按推送时间排序）
- 分类为：
  - **Recent Repositories**: 最多 `5` 个（`MAX_RECENT_REPOSITORIES`，已优化）
  - **Popular Repositories**: 最多 `5` 个（`MAX_POPULAR_REPOSITORIES`，已优化）
  - 去重后最多 `10` 个唯一仓库（已优化，原为 20 个）

**耗时**: <100ms（本地计算）

---

## 3️⃣ 获取仓库详细信息（包含 README）

**API 调用次数**: 最多 `20` 次（每个仓库 1 次）

**API**: `GET /repos/{owner}/{repo}/readme`

**处理的仓库数量**: 最多 10 个（recent + popular，去重后，已优化，原为 20 个）

**延迟**: 每次请求间隔 `100ms`（`REQUEST_DELAY_MS`）

**数据包含**:

- 仓库基本信息（已在步骤 1 获取，这里主要是提取）
- README 内容（base64 编码）
- README 大小

**总耗时**:

- 10 次请求 × (平均 500ms + 100ms 延迟) ≈ **6 秒**（已优化，原为 12 秒）

**⚠️ 这是最耗时的步骤之一**

---

## 4️⃣ 获取 Commits 数据

**API 调用次数**: 最多 `2` 次（`MAX_COMMITS_TOTAL = 200`，每页 100 条，已优化，原为 5 次）

**API**: `GET /search/commits?q=author:{username}&sort=author-date&order=desc&per_page=100&page={page}`

**需要特殊 Header**: `Accept: application/vnd.github.cloak-preview+json`

**数据量**: 最多 `200` 个 commits（`MAX_COMMITS_TOTAL`，已优化，原为 500）

**延迟**:

- 第 1 页：无延迟
- 第 2 页及以后：每次间隔 `200ms`（`REQUEST_DELAY_MS * 2`）

**每个 Commit 包含**:

- sha
- message
- author (name, email, date)
- committer (name, email, date)
- repository (full_name)

**总耗时**:

- 2 次请求 × (平均 800ms + 200ms 延迟) ≈ **2 秒**（已优化，原为 5 秒）

**⚠️ 这是最耗时的步骤之一**

---

## 5️⃣ 提取 README 信息

**API 调用次数**: 0 次（从步骤 3 的数据中提取）

**处理逻辑**: 从已处理的仓库详情中提取 README 信息

**数据量**: 最多 `20` 个 README（对应 20 个仓库）

**耗时**: <50ms（本地处理）

---

## 6️⃣ 获取技术栈文件

**API 调用次数**: 最多 `20 + 200` 次

**处理的仓库数量**: 最多 `10` 个（`.slice(0, 10)`）

**第一步 - 获取仓库文件列表**:

- API: `GET /repos/{owner}/{repo}/contents`
- 次数: 最多 `10` 次（每个仓库 1 次）
- 延迟: 每次间隔 `200ms`

**第二步 - 获取技术栈文件内容**:

- API: `GET /repos/{owner}/{repo}/contents/{path}`（使用上一步返回的 `url` 字段）
- 次数: 每个仓库最多找到多个技术栈文件（平均每个仓库 1-3 个）
- 延迟: 每次间隔 `100ms`

**支持的技术栈文件类型** (18 种):

- `package.json` (Node.js/npm)
- `pyproject.toml` (Python)
- `requirements.txt` (Python)
- `Pipfile` (Python)
- `Cargo.toml` (Rust)
- `go.mod` (Go)
- `composer.json` (PHP)
- `pom.xml` (Java/Maven)
- `build.gradle` (Java/Gradle)
- `Gemfile` (Ruby)
- `pubspec.yaml` (Flutter/Dart)
- `mix.exs` (Elixir)
- `project.clj` (Clojure)
- `stack.yaml` (Haskell)
- `deno.json` (Deno)
- `bun.lockb` (Bun)

**估算总耗时**:

- 5 次 contents API × (平均 400ms + 200ms 延迟) ≈ **3 秒**（已优化，原为 6 秒）
- 假设每个仓库找到 2 个技术栈文件 × 5 仓库 × (平均 300ms + 100ms 延迟) ≈ **4 秒**（已优化，原为 8 秒）
- **总计约 7 秒**（已优化，原为 14 秒）

**⚠️ 这是最耗时的步骤**

---

## 📊 总耗时估算

| 步骤                   | API 调用次数 | 预估耗时   | 说明                  |
| ---------------------- | ------------ | ---------- | --------------------- |
| 1. 获取仓库列表        | 1            | ~1s        | 必需                  |
| 2. 分类筛选            | 0            | <100ms     | 本地处理              |
| 3. 获取仓库详情+README | 10           | ~6s        | ⚠️ 已优化（原为 12s） |
| 4. 获取 Commits        | 2            | ~2s        | ⚠️ 已优化（原为 5s）  |
| 5. 提取 README         | 0            | <50ms      | 本地处理              |
| 6. 获取技术栈文件      | 15-20        | ~7s        | ⚠️ 已优化（原为 14s） |
| **总计**               | **28-33 次** | **~16 秒** | **✅ 在 28 秒限制内** |

---

## ⚙️ 当前配置参数（已优化）

```typescript
EXTENDED_FETCH_CONFIG = {
  maxRecentRepositories: 5, // 最近仓库数（已优化，原为 10）
  maxPopularRepositories: 5, // 热门仓库数（已优化，原为 10）
  maxCommitsTotal: 200, // 最大 commits 数（已优化，原为 500）
  maxTimeStatsRepos: 5, // 时间统计仓库数（已拆分）
  includeReadme: true, // 是否包含 README
  includeTechStackFiles: true, // 是否包含技术栈文件
  includeTimeStats: true, // 是否包含时间统计（已拆分）
  requestDelay: 100, // 请求延迟（毫秒）
  cacheValidityHours: 720, // 缓存有效期（30天）
};
```

---

## 💡 精简建议

### 方案 A: 减少数据量（推荐）

1. **减少仓库数量**

   - `maxRecentRepositories`: 10 → 5
   - `maxPopularRepositories`: 10 → 5
   - **节省**: 减少 10 次 README API 调用，节省约 **6 秒**

2. **减少 Commits 数量**

   - `maxCommitsTotal`: 500 → 200
   - **节省**: 减少 3 次 API 调用，节省约 **3 秒**

3. **减少技术栈文件处理**
   - 处理的仓库数: 10 → 5
   - **节省**: 减少 5 次 contents API + 约 10 次文件 API，节省约 **7 秒**

**预计节省**: 约 **16 秒**，总耗时降至 **~16 秒**

### 方案 B: 移除非必需数据

1. **移除 README 内容获取**

   - 设置为 `includeReadme: false`
   - 或仅在需要时获取（按需获取）
   - **节省**: 减少 20 次 API 调用，节省约 **12 秒**

2. **移除技术栈文件获取**
   - 设置为 `includeTechStackFiles: false`
   - 或仅在需要时获取（按需获取）
   - **节省**: 减少 30-40 次 API 调用，节省约 **14 秒**

**预计节省**: 约 **26 秒**，总耗时降至 **~6 秒**

### 方案 C: 组合方案（平衡）

1. **减少仓库数量**: 10 → 5（每个类别）
2. **减少 Commits**: 500 → 200
3. **减少技术栈文件处理**: 10 → 5 个仓库
4. **保留 README**: 但只获取前 5 个仓库的 README

**预计节省**: 约 **20 秒**，总耗时降至 **~12 秒**

---

## 🎯 推荐方案

**建议采用方案 C（组合方案）**，原因：

1. ✅ 在 28 秒限制内有足够的时间余量（12 秒 + 约 6 秒余量 = 18 秒）
2. ✅ 保留核心数据（README、技术栈文件）
3. ✅ 数据量仍然足够进行 AI 分析
4. ✅ 最小化改动，易于实现

### 具体配置调整建议

```typescript
EXTENDED_FETCH_CONFIG = {
  maxRecentRepositories: 5,         // 10 → 5
  maxPopularRepositories: 5,        // 10 → 5
  maxCommitsTotal: 200,             // 500 → 200
  maxTimeStatsRepos: 5,             // 保持不变（已拆分）
  includeReadme: true,              // 保持不变
  includeTechStackFiles: true,      // 保持不变
  includeTimeStats: false,          // 已拆分，保持 false
  requestDelay: 100,                // 保持不变
  cacheValidityHours: 720,          // 保持不变
}

// 在 fetchTechStackFiles 中
const reposToProcess = repos
  .filter(...)
  .slice(0, 5);  // 10 → 5
```

---

## 📝 备注

1. **Time Stats 已拆分**: 时间统计数据已单独获取，不在主流程中，此处不考虑
2. **请求延迟**: 当前 `requestDelay: 100ms` 是必要的，避免触发 GitHub API 速率限制
3. **缓存策略**: 数据缓存 30 天，减少重复获取
4. **错误处理**: 各个步骤都有错误处理，失败不会导致整体失败
