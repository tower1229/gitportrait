# 智能仓库筛选优化方案

> 文档版本：v1.0
> 创建日期：2025-12-22
> 优先级：P0（立即实施）
> 预计工时：0.5 天

---

## 1. 背景与目标

### 1.1 现状分析

当前 `extended-fetch.ts` 中的仓库筛选策略过于简单：

```typescript
// 当前逻辑：简单按时间/Star排序后取前10
const sortedByTime = [...filteredRepos].sort(
  (a, b) => new Date(b.pushed_at).getTime() - new Date(a.pushed_at).getTime()
);
const sortedByStars = [...filteredRepos].sort(
  (a, b) => b.stargazers_count - a.stargazers_count
);
```

**存在的问题**：

| 问题类型   | 描述                           | 影响               |
| ---------- | ------------------------------ | ------------------ |
| 空仓库干扰 | Fork 但未修改的仓库可能被选中  | 降低分析质量       |
| 信息缺失   | 无描述、无 README 的仓库被选中 | AI 分析缺少输入    |
| 单一维度   | 仅依赖时间或 Star 单一指标     | 遗漏高价值仓库     |
| 低活跃仓库 | 很久不更新但有 Star 的项目干扰 | 不能反映当前技术栈 |

### 1.2 优化目标

1. **提升仓库质量**：筛选出最能代表用户技术能力的仓库
2. **增加 README 命中率**：从 ~60% 提升至 ~85%
3. **优化 AI 分析输入**：提供更丰富的上下文信息
4. **保持向后兼容**：不改变输出数据结构

---

## 2. 技术设计

### 2.1 智能评分模型

设计多维度评分函数，综合考虑以下因素：

```typescript
interface RepoScoreFactors {
  popularity: number; // 热度：Stars + Forks
  activity: number; // 活跃度：最近更新时间
  completeness: number; // 完整度：描述、README、Topics
  codeQuality: number; // 代码质量：有语言标记、非 Fork
  relevance: number; // 相关性：是否为原创仓库
}
```

### 2.2 评分公式

```
SmartScore = Σ(factor × weight)

其中：
- popularity_score = log10(stars + 1) × 3 + log10(forks + 1) × 1
- activity_score = max(0, 100 - daysSincePush × 0.5)
- completeness_score = (hasDescription ? 20 : 0)
                     + (hasREADME ? 30 : 0, 通过 size > 0 估算)
                     + (topicsCount × 5, 最高 25)
- codeQuality_score = (hasLanguage ? 15 : 0) + (!isFork ? 10 : 0)
- relevance_score = isOwner ? 20 : 0

Final Score = popularity_score × 0.25
            + activity_score × 0.25
            + completeness_score × 0.25
            + codeQuality_score × 0.15
            + relevance_score × 0.10
```

### 2.3 权重说明

| 因子                   | 权重 | 原因                   |
| ---------------------- | ---- | ---------------------- |
| 热度 (popularity)      | 25%  | 反映项目影响力和质量   |
| 活跃度 (activity)      | 25%  | 反映当前技术栈         |
| 完整度 (completeness)  | 25%  | 保证 AI 分析有足够输入 |
| 代码质量 (codeQuality) | 15%  | 过滤无效/Fork 仓库     |
| 相关性 (relevance)     | 10%  | 优先展示原创内容       |

---

## 3. 实现方案

### 3.1 新增评分函数

**文件**：`src/services/github/extended-fetch.ts`

```typescript
// ==================== Smart Repository Scoring ====================

/**
 * 仓库质量评分权重配置
 */
const SCORE_WEIGHTS = {
  popularity: 0.25,
  activity: 0.25,
  completeness: 0.25,
  codeQuality: 0.15,
  relevance: 0.1,
} as const;

/**
 * 计算仓库智能评分
 * @param repo GitHub 仓库对象
 * @param username 当前用户名（用于判断是否为 owner）
 * @returns 0-100 的评分
 */
function calculateRepoSmartScore(repo: any, username: string): number {
  if (!repo || !repo.full_name) return 0;

  // 1. 热度评分 (0-25)
  const stars = repo.stargazers_count || 0;
  const forks = repo.forks_count || 0;
  const popularityScore = Math.min(
    25,
    Math.log10(stars + 1) * 8 + Math.log10(forks + 1) * 3
  );

  // 2. 活跃度评分 (0-25)
  const daysSincePush = repo.pushed_at
    ? (Date.now() - new Date(repo.pushed_at).getTime()) / (1000 * 60 * 60 * 24)
    : 365;
  const activityScore = Math.max(0, Math.min(25, 25 - daysSincePush * 0.1));

  // 3. 完整度评分 (0-25)
  const hasDescription = !!repo.description && repo.description.length > 10;
  const hasTopics = Array.isArray(repo.topics) && repo.topics.length > 0;
  const hasLanguage = !!repo.language;
  const repoSize = repo.size || 0;
  const likelyHasReadme = repoSize > 1; // 大于 1KB 很可能有 README

  const completenessScore =
    (hasDescription ? 8 : 0) +
    (likelyHasReadme ? 10 : 0) +
    (hasTopics ? Math.min(7, repo.topics.length * 2) : 0);

  // 4. 代码质量评分 (0-15)
  const isFork = repo.fork === true;
  const codeQualityScore = (hasLanguage ? 10 : 0) + (!isFork ? 5 : 0);

  // 5. 相关性评分 (0-10)
  const isOwner = repo.full_name
    ?.toLowerCase()
    .startsWith(username.toLowerCase() + "/");
  const relevanceScore = isOwner ? 10 : 0;

  // 加权总分
  const totalScore =
    (popularityScore * SCORE_WEIGHTS.popularity) / 0.25 +
    (activityScore * SCORE_WEIGHTS.activity) / 0.25 +
    (completenessScore * SCORE_WEIGHTS.completeness) / 0.25 +
    (codeQualityScore * SCORE_WEIGHTS.codeQuality) / 0.15 +
    (relevanceScore * SCORE_WEIGHTS.relevance) / 0.1;

  return Math.round(totalScore * 10) / 10; // 保留一位小数
}

/**
 * 智能筛选仓库
 * @param repos 原始仓库列表
 * @param username 用户名
 * @param maxCount 最大返回数量
 * @returns 评分排序后的仓库列表
 */
function smartFilterRepositories(
  repos: any[],
  username: string,
  maxCount: number
): any[] {
  return repos
    .map((repo) => ({
      ...repo,
      _smartScore: calculateRepoSmartScore(repo, username),
    }))
    .sort((a, b) => b._smartScore - a._smartScore)
    .slice(0, maxCount);
}
```

### 3.2 修改现有方法

**修改 `fetchAndCategorizeRepositories` 方法**：

```typescript
private async fetchAndCategorizeRepositories(
  username: string,
  repos: any[]
): Promise<{
  recentRepos: RepositoryDetailData[];
  popularRepos: RepositoryDetailData[];
}> {
  if (repos.length === 0) {
    return { recentRepos: [], popularRepos: [] };
  }

  // Step 1: 基础过滤（已归档、无名称）
  const filteredRepos = repos.filter((repo) =>
    this.repositoryTracker.shouldProcessRepository(repo)
  );

  // Step 2: 智能评分排序 (新增)
  const scoredRepos = smartFilterRepositories(
    filteredRepos,
    username,
    DATA_FETCH_CONSTANTS.MAX_RECENT_REPOSITORIES +
    DATA_FETCH_CONSTANTS.MAX_POPULAR_REPOSITORIES
  );

  console.log(`📊 [SmartFilter] Top 5 repos by score:`);
  scoredRepos.slice(0, 5).forEach((repo, i) => {
    console.log(`   ${i + 1}. ${repo.name}: ${repo._smartScore} points`);
  });

  // Step 3: 分类 - 前10为"最近"，后10为"热门"（保持原有语义）
  const recentRepoIds = new Set(
    scoredRepos
      .slice(0, DATA_FETCH_CONSTANTS.MAX_RECENT_REPOSITORIES)
      .map((repo) => repo.full_name)
  );

  const popularRepoIds = new Set(
    scoredRepos
      .slice(DATA_FETCH_CONSTANTS.MAX_RECENT_REPOSITORIES,
             DATA_FETCH_CONSTANTS.MAX_RECENT_REPOSITORIES +
             DATA_FETCH_CONSTANTS.MAX_POPULAR_REPOSITORIES)
      .map((repo) => repo.full_name)
  );

  // 后续处理保持不变...
  const uniqueRepoIds = new Set<string>();
  recentRepoIds.forEach((id) => uniqueRepoIds.add(id));
  popularRepoIds.forEach((id) => uniqueRepoIds.add(id));

  const uniqueRepos = Array.from(uniqueRepoIds)
    .map((id) => scoredRepos.find((repo: any) => repo.full_name === id))
    .filter((repo): repo is any => repo !== undefined);

  // Process repository details
  const repoDetailsMap = new Map<string, RepositoryDetailData>();

  for (const repo of uniqueRepos) {
    const repoDetail = await this.processRepositoryDetail(repo);
    if (repoDetail) {
      repoDetailsMap.set(repo.full_name, repoDetail);
      this.repositoryTracker.markRepositoryProcessed(repo.full_name);
    }
  }

  // Categorize results - 使用评分排序的顺序
  const recentRepos = scoredRepos
    .slice(0, DATA_FETCH_CONSTANTS.MAX_RECENT_REPOSITORIES)
    .map((repo) => repoDetailsMap.get(repo.full_name))
    .filter(Boolean) as RepositoryDetailData[];

  const popularRepos = scoredRepos
    .slice(DATA_FETCH_CONSTANTS.MAX_RECENT_REPOSITORIES,
           DATA_FETCH_CONSTANTS.MAX_RECENT_REPOSITORIES +
           DATA_FETCH_CONSTANTS.MAX_POPULAR_REPOSITORIES)
    .map((repo) => repoDetailsMap.get(repo.full_name))
    .filter(Boolean) as RepositoryDetailData[];

  return { recentRepos, popularRepos };
}
```

---

## 4. 配置化支持（可选）

为了支持未来调优，可将权重配置外置：

**文件**：`src/shared/constants/github-extended-cache.ts`

```typescript
/**
 * 智能仓库筛选配置
 */
export const SMART_FILTER_CONFIG = {
  /** 是否启用智能筛选 */
  enabled: true,

  /** 评分权重配置 */
  weights: {
    popularity: 0.25,
    activity: 0.25,
    completeness: 0.25,
    codeQuality: 0.15,
    relevance: 0.1,
  },

  /** 活跃度衰减系数（每天扣多少分） */
  activityDecayPerDay: 0.1,

  /** 描述最小长度（低于此值视为无描述） */
  minDescriptionLength: 10,
} as const;
```

---

## 5. 测试方案

### 5.1 单元测试

**文件**：`src/__tests__/services/github/smart-filter.test.ts`

```typescript
import {
  calculateRepoSmartScore,
  smartFilterRepositories,
} from "../../../services/github/extended-fetch";

describe("Repository Smart Filtering", () => {
  const mockUsername = "testuser";

  describe("calculateRepoSmartScore", () => {
    it("should return 0 for null/undefined repo", () => {
      expect(calculateRepoSmartScore(null, mockUsername)).toBe(0);
      expect(calculateRepoSmartScore(undefined, mockUsername)).toBe(0);
    });

    it("should give higher score to repos with more stars", () => {
      const lowStars = { full_name: "user/repo1", stargazers_count: 10 };
      const highStars = { full_name: "user/repo2", stargazers_count: 1000 };

      expect(calculateRepoSmartScore(highStars, mockUsername)).toBeGreaterThan(
        calculateRepoSmartScore(lowStars, mockUsername)
      );
    });

    it("should give higher score to recently pushed repos", () => {
      const oldRepo = {
        full_name: "user/repo1",
        pushed_at: new Date(
          Date.now() - 365 * 24 * 60 * 60 * 1000
        ).toISOString(),
      };
      const newRepo = {
        full_name: "user/repo2",
        pushed_at: new Date().toISOString(),
      };

      expect(calculateRepoSmartScore(newRepo, mockUsername)).toBeGreaterThan(
        calculateRepoSmartScore(oldRepo, mockUsername)
      );
    });

    it("should give higher score to repos with description and topics", () => {
      const emptyRepo = { full_name: "user/repo1" };
      const richRepo = {
        full_name: "user/repo2",
        description: "A comprehensive project description",
        topics: ["typescript", "react", "testing"],
        language: "TypeScript",
        size: 1000,
      };

      expect(calculateRepoSmartScore(richRepo, mockUsername)).toBeGreaterThan(
        calculateRepoSmartScore(emptyRepo, mockUsername)
      );
    });

    it("should penalize forked repos", () => {
      const original = {
        full_name: "user/repo1",
        fork: false,
        language: "JavaScript",
      };
      const forked = {
        full_name: "user/repo2",
        fork: true,
        language: "JavaScript",
      };

      expect(calculateRepoSmartScore(original, mockUsername)).toBeGreaterThan(
        calculateRepoSmartScore(forked, mockUsername)
      );
    });

    it("should give bonus to repos owned by user", () => {
      const ownedRepo = { full_name: "testuser/myproject" };
      const otherRepo = { full_name: "otheruser/project" };

      expect(calculateRepoSmartScore(ownedRepo, mockUsername)).toBeGreaterThan(
        calculateRepoSmartScore(otherRepo, mockUsername)
      );
    });
  });

  describe("smartFilterRepositories", () => {
    it("should return repos sorted by smart score", () => {
      const repos = [
        { full_name: "user/low", stargazers_count: 1 },
        {
          full_name: "user/high",
          stargazers_count: 100,
          description: "Great project",
        },
        { full_name: "user/mid", stargazers_count: 50 },
      ];

      const filtered = smartFilterRepositories(repos, "user", 3);

      expect(filtered[0].full_name).toBe("user/high");
      expect(filtered[2].full_name).toBe("user/low");
    });

    it("should limit results to maxCount", () => {
      const repos = Array.from({ length: 20 }, (_, i) => ({
        full_name: `user/repo${i}`,
        stargazers_count: i * 10,
      }));

      const filtered = smartFilterRepositories(repos, "user", 5);

      expect(filtered.length).toBe(5);
    });
  });
});
```

### 5.2 集成测试

**手动测试步骤**：

1. 登录测试账号
2. 触发扩展数据更新：`POST /api/github/extended`
3. 检查日志输出，确认 `[SmartFilter] Top 5 repos by score` 日志
4. 对比筛选结果与预期（高 Star、有描述的仓库应排在前面）

### 5.3 验收标准

| 指标           | 目标值 | 验证方式                                                           |
| -------------- | ------ | ------------------------------------------------------------------ |
| README 命中率  | ≥ 80%  | 检查 `readmes.length / (recentRepos.length + popularRepos.length)` |
| 空描述仓库占比 | ≤ 20%  | 统计无描述仓库数量                                                 |
| Fork 仓库占比  | ≤ 10%  | 统计 fork 属性为 true 的数量                                       |
| 性能影响       | < 50ms | 测量 smartFilterRepositories 执行时间                              |

---

## 6. 部署与回滚

### 6.1 发布策略

1. **开发环境验证**：完成单元测试和集成测试
2. **灰度发布**：先对内部用户启用
3. **全量发布**：确认无问题后全量

### 6.2 回滚方案

如需紧急回滚，可通过配置开关快速禁用：

```typescript
// 在 SMART_FILTER_CONFIG 中设置
enabled: false;
```

然后代码逻辑自动降级为原有排序策略。

---

## 7. 变更文件清单

| 文件路径                                             | 变更类型 | 说明                       |
| ---------------------------------------------------- | -------- | -------------------------- |
| `src/services/github/extended-fetch.ts`              | 修改     | 新增评分函数，修改筛选逻辑 |
| `src/shared/constants/github-extended-cache.ts`      | 修改     | 新增 SMART_FILTER_CONFIG   |
| `src/__tests__/services/github/smart-filter.test.ts` | 新增     | 单元测试                   |
| `docs/implementation/smart-repository-filtering.md`  | 新增     | 本文档                     |

---

## 8. 后续优化方向

1. **机器学习优化**：收集用户行为数据，动态调整权重
2. **个性化评分**：根据用户技术栈偏好调整相关性权重
3. **时间敏感评分**：对于时间序列展示，增加时间维度权重
4. **A/B 测试**：对比原策略和新策略对 AI 分析质量的影响
