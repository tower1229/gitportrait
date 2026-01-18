# 用户数据资产清单

> **文档版本**: 1.0
> **更新日期**: 2025-01-XX
> **数据来源**: 代码逻辑分析

本文档详细列出了 GitPortrait 项目中所有可获取的用户数据资产，按模块分类，包含数据名称、介绍和示例。

---

## 目录

- [一、GitHub 原始数据](#一github-原始数据)
  - [1.1 基础用户信息](#11-基础用户信息)
  - [1.2 贡献统计数据](#12-贡献统计数据)
  - [1.3 扩展数据](#13-扩展数据)
- [二、多维评分数据](#二多维评分数据)
- [三、AI 分析数据](#三ai-分析数据)
  - [3.1 Analyzer 分析项](#31-analyzer-分析项)
  - [3.2 AI 生成内容](#32-ai-生成内容)
- [四、AI 画像数据](#四ai-画像数据)

---

## 一、GitHub 原始数据

### 1.1 基础用户信息

#### 数据名称: `GitHubUserData`

**数据介绍**: 从 GitHub REST API `/users/{username}` 获取的基础用户信息，包含个人资料和账号统计。

**存储位置**: `contribute_datas` 表

**数据字段**:

| 字段名             | 类型   | 介绍                       | 示例                                                  |
| ------------------ | ------ | -------------------------- | ----------------------------------------------------- |
| `github_id`        | number | GitHub 用户唯一标识符      | `12345678`                                            |
| `login`            | string | GitHub 用户名              | `"octocat"`                                           |
| `name`             | string | 用户显示名称               | `"The Octocat"`                                       |
| `avatar_url`       | string | 头像图片 URL               | `"https://github.com/images/error/octocat_happy.gif"` |
| `bio`              | string | 个人简介                   | `"GitHub's mascot"`                                   |
| `blog`             | string | 个人网站 URL               | `"https://github.blog"`                               |
| `location`         | string | 地理位置                   | `"San Francisco"`                                     |
| `twitter_username` | string | Twitter 用户名             | `"octocat"`                                           |
| `public_repos`     | number | 公开仓库数量               | `8`                                                   |
| `followers`        | number | 粉丝数量                   | `1000`                                                |
| `following`        | number | 关注数量                   | `50`                                                  |
| `created_at`       | number | 账号创建时间（毫秒时间戳） | `1283889600000`                                       |

**完整示例**:

```json
{
  "github_id": 12345678,
  "login": "octocat",
  "name": "The Octocat",
  "avatar_url": "https://github.com/images/error/octocat_happy.gif",
  "bio": "GitHub's mascot",
  "blog": "https://github.blog",
  "location": "San Francisco",
  "twitter_username": "octocat",
  "public_repos": 8,
  "followers": 1000,
  "following": 50,
  "created_at": 1283889600000
}
```

---

### 1.2 贡献统计数据

#### 数据名称: `GitHubContributionsData`

**数据介绍**: 通过 GitHub GraphQL API 获取的用户贡献统计数据，包含提交、PR、Issue、Review 等活动的量化指标。

**存储位置**: `contribute_datas` 表

**数据字段**:

| 字段名               | 类型                 | 介绍                           | 示例       |
| -------------------- | -------------------- | ------------------------------ | ---------- |
| `total_stars`        | number               | 所有仓库获得的总 Star 数       | `1250`     |
| `contribution_score` | number               | 综合贡献分数（用于排行榜优化） | `850`      |
| `commits`            | number               | 提交总数（最近 10 年）         | `2340`     |
| `pull_requests`      | number               | Pull Request 总数              | `156`      |
| `issues`             | number               | Issue 创建总数                 | `89`       |
| `reviews`            | number               | 代码审查总数                   | `234`      |
| `total_forks`        | number               | 所有仓库获得的总 Fork 数       | `320`      |
| `contributed_repos`  | number               | 贡献过的仓库数（过去 1 年）    | `45`       |
| `language_stats`     | LanguageStatsSummary | 编程语言统计详情               | 见下方示例 |

**完整示例**:

```json
{
  "total_stars": 1250,
  "contribution_score": 850,
  "commits": 2340,
  "pull_requests": 156,
  "issues": 89,
  "reviews": 234,
  "total_forks": 320,
  "contributed_repos": 45,
  "language_stats": {
    "totalLanguages": 5,
    "totalBytes": 1250000,
    "analyzedRepos": 8,
    "languages": [
      {
        "language": "TypeScript",
        "totalBytes": 800000,
        "repoCount": 6,
        "primaryRepoCount": 4,
        "percentageByBytes": 64.0,
        "percentageByRepos": 75.0,
        "languageRank": 1,
        "repos": [
          {
            "name": "my-app",
            "bytes": 500000,
            "isPrimary": true,
            "createdAt": 1609459200000,
            "updatedAt": 1704067200000
          }
        ]
      }
    ],
    "primaryLanguage": {
      "language": "TypeScript",
      "totalBytes": 800000,
      "repoCount": 6
    },
    "metadata": {
      "analysisVersion": "v4.1",
      "lastUpdated": 1704067200000,
      "cacheExpiry": 1704153600000
    }
  }
}
```

---

### 1.3 扩展数据

#### 数据名称: `GitHubExtendedData`

**数据介绍**: 通过 GitHub REST API 和 GraphQL API 获取的详细扩展数据，用于 AI 分析和高级功能展示。包含仓库详情、提交历史、README 内容、技术栈文件和时间分布统计。

**存储位置**: `github_extended_datas` 表

**数据字段**:

| 字段名                | 类型                   | 介绍                        | 示例            |
| --------------------- | ---------------------- | --------------------------- | --------------- |
| `fetchedAt`           | number                 | 数据获取时间戳（毫秒）      | `1704067200000` |
| `username`            | string                 | GitHub 用户名               | `"octocat"`     |
| `recentRepositories`  | RepositoryDetailData[] | 最近更新的仓库（最多 5 个） | 见下方示例      |
| `popularRepositories` | RepositoryDetailData[] | 最受欢迎的仓库（最多 5 个） | 见下方示例      |
| `commits`             | CommitDetailData[]     | 提交详情列表（最多 200 条） | 见下方示例      |
| `readmes`             | ReadmeDetailData[]     | README 文件内容列表         | 见下方示例      |
| `techStackFiles`      | TechStackFileData[]    | 技术栈文件内容列表          | 见下方示例      |
| `timeStats`           | TimeStatsData[]        | 时间分布统计数据（可选）    | 见下方示例      |

#### 1.3.1 仓库详情数据

**数据名称**: `RepositoryDetailData`

**数据介绍**: 单个仓库的详细信息，包括元数据、统计信息和内容标识。

**示例**:

```json
{
  "name": "my-awesome-project",
  "fullName": "octocat/my-awesome-project",
  "description": "An awesome project that does awesome things",
  "private": false,
  "language": "TypeScript",
  "stargazersCount": 150,
  "forksCount": 25,
  "createdAt": "2023-01-15T10:30:00Z",
  "updatedAt": "2024-12-20T14:20:00Z",
  "pushedAt": "2024-12-20T14:15:00Z",
  "size": 10240,
  "defaultBranch": "main",
  "topics": ["typescript", "react", "web"],
  "hasReadme": true,
  "readmeContent": "# My Awesome Project\n\nThis is an awesome project...",
  "readmeSize": 2048
}
```

#### 1.3.2 提交详情数据

**数据名称**: `CommitDetailData`

**数据介绍**: 单个提交的详细信息，包括 SHA、消息、作者、时间戳和代码变更量。

**示例**:

```json
{
  "sha": "6dcb09b5b57875f334f61aebed695e2e4193db5e",
  "message": "Fix typo in README",
  "author": {
    "name": "Octocat",
    "email": "octocat@github.com",
    "date": "2024-12-20T10:30:00Z"
  },
  "committer": {
    "name": "Octocat",
    "email": "octocat@github.com",
    "date": "2024-12-20T10:30:00Z"
  },
  "repository": "octocat/my-awesome-project",
  "additions": 5,
  "deletions": 2,
  "changedFiles": 1
}
```

#### 1.3.3 README 数据

**数据名称**: `ReadmeDetailData`

**数据介绍**: README 文件的完整内容，Base64 编码存储。

**示例**:

```json
{
  "repository": "octocat/my-awesome-project",
  "name": "README.md",
  "path": "README.md",
  "content": "IyBNeSBBd2Vzb21lIFByb2plY3QKClRoaXMgaXMgYW4gYXdlc29tZSBwcm9qZWN0...",
  "size": 2048,
  "encoding": "base64",
  "sha": "abc123def456",
  "downloadUrl": "https://raw.githubusercontent.com/octocat/my-awesome-project/main/README.md"
}
```

#### 1.3.4 技术栈文件数据

**数据名称**: `TechStackFileData`

**数据介绍**: 技术栈配置文件的内容，如 `package.json`、`Cargo.toml`、`go.mod` 等，Base64 编码存储。

**示例**:

```json
{
  "repository": "octocat/my-awesome-project",
  "name": "package.json",
  "fileType": "package.json",
  "path": "package.json",
  "content": "eyJuYW1lIjogIm15LWF3ZXNvbWUtcHJvamVjdCIsICJ2ZXJzaW9uIjogIjEuMC4wIn0=",
  "size": 1024,
  "encoding": "base64",
  "sha": "def456ghi789",
  "downloadUrl": "https://raw.githubusercontent.com/octocat/my-awesome-project/main/package.json"
}
```

#### 1.3.5 时间统计数据

**数据名称**: `TimeStatsData`

**数据介绍**: 仓库的提交时间分布统计，包括每小时提交分布（punchCard）、每周提交活动（commitActivity）和贡献者统计（contributors）。

**示例**:

```json
{
  "repository": "octocat/my-awesome-project",
  "punchCard": [
    [0, 0, 5],
    [0, 1, 3],
    [1, 14, 10],
    [1, 15, 15]
  ],
  "commitActivity": [
    {
      "week": 1704067200,
      "days": [0, 5, 10, 8, 12, 6, 3],
      "total": 44
    }
  ],
  "contributors": [
    {
      "author": {
        "login": "octocat",
        "id": 12345678,
        "avatarUrl": "https://github.com/images/error/octocat_happy.gif"
      },
      "total": 234,
      "weeks": [
        {
          "w": 1704067200,
          "a": 500,
          "d": 100,
          "c": 10
        }
      ]
    }
  ]
}
```

---

## 二、多维评分数据

#### 数据名称: `MultiDimensionScore`

**数据介绍**: 基于 GitHub 数据计算的四维度评分结果，用于评估开发者的综合能力。包含代码提交、协作交流、开源影响和学习探索四个维度的评分。

**计算服务**: `src/services/github/score.ts`

**数据字段**:

| 字段名               | 类型   | 介绍                       | 示例            |
| -------------------- | ------ | -------------------------- | --------------- |
| `commitScore`        | number | 代码提交型评分 (0-100)     | `85.5`          |
| `collaborationScore` | number | 协作交流型评分 (0-100)     | `72.3`          |
| `influenceScore`     | number | 开源影响型评分 (0-100)     | `90.2`          |
| `explorationScore`   | number | 学习探索型评分 (0-100)     | `68.7`          |
| `totalScore`         | number | 综合得分（四维度加权平均） | `79.2`          |
| `overallGrade`       | string | 综合等级                   | `"A"`           |
| `bestDimension`      | string | 最佳维度名称               | `"influence"`   |
| `bestDimensionScore` | number | 最佳维度得分               | `90.2`          |
| `dataVersion`        | string | 数据版本标识               | `"v4.2"`        |
| `calculatedAt`       | number | 评分计算时间（毫秒时间戳） | `1704067200000` |

**完整示例**:

```json
{
  "commitScore": 85.5,
  "collaborationScore": 72.3,
  "influenceScore": 90.2,
  "explorationScore": 68.7,
  "totalScore": 79.2,
  "overallGrade": "A",
  "bestDimension": "influence",
  "bestDimensionScore": 90.2,
  "dataVersion": "v4.2",
  "calculatedAt": 1704067200000
}
```

**评分算法说明**:

- **代码提交型评分**: 基于提交数量、贡献仓库数、账号成熟度等计算
- **协作交流型评分**: 基于 PR、Review、Issue、关注关系等计算
- **开源影响型评分**: 基于 Stars、Forks、粉丝数、账号创建时间等计算
- **学习探索型评分**: 基于语言多样性、公开仓库数、关注数等计算

---

## 三、AI 分析数据

### 3.1 Analyzer 分析项

#### 数据名称: `AnalysisItem[]`

**数据介绍**: AI 分析器生成的多维结构化分析结果，包含 19 项分析项（18 项算法分析 + 1 项 LLM 分析）。

**存储位置**: `ai_analyses.analyzer_output` 字段（JSON 格式）

**数据结构**:

```typescript
interface AnalysisItem {
  name: string; // 分析项名称
  value: string; // 分析结果值
  source: string; // 数据源描述
  usedLLM: boolean; // 是否使用了 LLM
  rawData?: any; // 原始数据（可选）
  metadata?: {
    // 元数据（可选）
    processingTime: number;
    dataCompleteness: number;
    error?: string;
  };
}
```

#### 3.1.1 算法分析项（18 项）

##### 1. commit_density（提交密度）

**数据介绍**: 计算每日、每周、每月的提交密度。

**数据来源**: `events, repos.commits`

**示例**:

```json
{
  "name": "commit_density",
  "value": "2.5 PerDay, 17.5 PerWeek, 75 PerMonth",
  "source": "events, repos.commits",
  "usedLLM": false
}
```

##### 2. commit_consistency（提交一致性）

**数据介绍**: 分析提交的连续性和周期性模式。

**数据来源**: `events.timestamp`

**示例**:

```json
{
  "name": "commit_consistency",
  "value": "streak: consistent daily activity",
  "source": "events.timestamp",
  "usedLLM": false
}
```

**可能值**: `"random"`, `"streak: x days"`, `"seasonal"`

##### 3. commit_activity_type（提交活动类型）

**数据介绍**: 分析活跃月份数量和提交分布密度，判断活动类型。

**数据来源**: `extendedData.commits`

**示例**:

```json
{
  "name": "commit_activity_type",
  "value": "steady_output",
  "source": "extendedData.commits",
  "usedLLM": false
}
```

**可能值**: `"steady_output"`, `"burst_active"`, `"early_productive"`, `"sporadic_updates"`

##### 4. active_hours（活跃时间）

**数据介绍**: 统计活跃时间分布，展示具体的活跃时间段和总活跃时长。

**数据来源**: `events.timestamp`（通过 `extendedData.timeStats` 中的 `punchCard` 数据聚合）

**示例**:

```json
{
  "name": "active_hours",
  "value": "peak: 14:00-16:00, active: 8hrs",
  "source": "events.timestamp",
  "usedLLM": false
}
```

**可能值**:

- `"inactive"` - 无活跃数据（`hours.length === 0` 或所有小时计数为 0）
- `"peak: {hour}:00-{hour+2}:00, active: {activeHours}hrs"` - 工作时间段（peakHour 在 9-17 之间）或其他时段（18-21 或 3-8）
  - 示例：`"peak: 14:00-16:00, active: 8hrs"`、`"peak: 20:00-22:00, active: 5hrs"`
- `"night: {hour}:00-{(hour+4)%24}:00, active: {activeHours}hrs"` - 夜间时段（peakHour >= 22 或 <= 2）
  - 示例：`"night: 22:00-2:00, active: 4hrs"`、`"night: 1:00-5:00, active: 3hrs"`
- `"analysis_failed"` - 分析失败（当 `analyzeActiveHours` 函数抛出异常时）

**实现逻辑**（参考 `src/services/ai-analysis/analyzers/algorithm-analyzers.ts:211-240`）:

1. 从 `extendedData.timeStats` 聚合所有仓库的 `punchCard` 数据，统计每小时提交数
2. 按提交数降序排序，取最高的小时作为 `peakHour`
3. 计算活跃小时数（提交数 > peakHour 提交数的 30% 的小时数）
4. 根据 `peakHour` 判断时段：
   - 9-17：工作时间段，返回 `peak:` 格式
   - 22-2：夜间时段，返回 `night:` 格式（结束时间使用 `(peakHour + 4) % 24` 计算）
   - 其他（3-8, 18-21）：返回 `peak:` 格式

##### 5. weekend_dev（周末开发）

**数据介绍**: 分析周六日提交频率占比。

**数据来源**: `events.date`

**示例**:

```json
{
  "name": "weekend_dev",
  "value": "yes",
  "source": "events.date",
  "usedLLM": false
}
```

**可能值**: `"yes"`, `"no"`, `"only_weekends"`

##### 6. long_pause_gaps（长间隔）

**数据介绍**: 计算最近一次提交与前一次的间隔是否异常长。

**数据来源**: `events[].timestamp`

**示例**:

```json
{
  "name": "long_pause_gaps",
  "value": "occasional",
  "source": "events[].timestamp",
  "usedLLM": false
}
```

**可能值**: `"no_gap"`, `"occasional"`, `"huge_gap"`

##### 7. language_diversity（语言多样性）

**数据介绍**: 统计出现过的编程语言种类数量。

**数据来源**: `repos[].language`

**示例**:

```json
{
  "name": "language_diversity",
  "value": "multi:5",
  "source": "repos[].language",
  "usedLLM": false
}
```

**可能值**: `"mono"`, `"multi:3"`, `"multi:5"`, `"chaotic"`

##### 8. experimental_ratio（实验性项目比例）

**数据介绍**: 计算含 experimental、test、sandbox 等关键词的项目比例。

**数据来源**: `repo name, description, tags`

**示例**:

```json
{
  "name": "experimental_ratio",
  "value": "moderate",
  "source": "repo name, description, tags",
  "usedLLM": false
}
```

**可能值**: `"low"`, `"moderate"`, `"high"`

##### 9. star_to_follower_ratio（Star/Follower 比率）

**数据介绍**: 计算总 star 与粉丝比，评估影响力结构。

**数据来源**: `user.followers, total stars`

**示例**:

```json
{
  "name": "star_to_follower_ratio",
  "value": "popular",
  "source": "user.followers, total stars (repos[].stargazers_count)",
  "usedLLM": false
}
```

**可能值**: `"stealthy"`, `"popular"`, `"asymmetrical"`

##### 10. project_type（项目类型）

**数据介绍**: 基于规则引擎和信号聚合进行运行时计算，识别主要项目类型。

**数据来源**: `extendedData.techStackFiles, languageStats`（运行时计算）

**示例**:

```json
{
  "name": "project_type",
  "value": "[\"web_application\", \"api_service\"]",
  "source": "extendedData.techStackFiles, languageStats (运行时计算)",
  "usedLLM": false
}
```

**可能值**: `["web_application"]`, `["mobile_application"]`, `["library_framework"]`, `["cli_tool"]`, `["api_service"]`, `["data_science"]`, `["machine_learning"]`, `["game_development"]`, `["blockchain"]`, `["iot_embedded"]`, `["devops_infrastructure"]`, `["documentation"]`, `["educational"]`, `["experimental"]`

##### 11. tech_stack_list（技术栈列表）

**数据介绍**: 基于规则引擎信号聚合，直接使用架构信号识别技术栈。

**数据来源**: `extendedData.techStackFiles`（运行时计算 + KV 缓存）

**示例**:

```json
{
  "name": "tech_stack_list",
  "value": "[\"React\", \"TypeScript\", \"Node.js\", \"Vite\"]",
  "source": "extendedData.techStackFiles (运行时计算 + KV缓存)",
  "usedLLM": false
}
```

##### 12. open_source_contribution（开源贡献）

**数据介绍**: 计算具体的开源贡献指标，提供量化的贡献数据。

**数据来源**: `userData.totalStars, userData.publicRepos, userData.pullRequests, extendedData.commits`

**示例**:

```json
{
  "name": "open_source_contribution",
  "value": "123★ 42repos 56PRs, impact_score: 75, level: 4",
  "source": "userData.totalStars, userData.publicRepos, userData.pullRequests, extendedData.commits",
  "usedLLM": false
}
```

##### 13. max_consecutive_days（最大连续提交天数）

**数据介绍**: 计算最大连续提交天数。

**数据来源**: `extendedData.commits`

**示例**:

```json
{
  "name": "max_consecutive_days",
  "value": "45",
  "source": "extendedData.commits",
  "usedLLM": false
}
```

##### 14. top_repositories（顶级仓库）

**数据介绍**: 统计累计提交最多的前三个仓库。

**数据来源**: `extendedData.commits`

**示例**:

```json
{
  "name": "top_repositories",
  "value": "[{\"repository\": \"octocat/my-app\", \"commits\": 234}, {\"repository\": \"octocat/lib\", \"commits\": 156}]",
  "source": "extendedData.commits",
  "usedLLM": false
}
```

##### 15. longest_break（最长休息期）

**数据介绍**: 计算最长休息期（天数）。

**数据来源**: `extendedData.commits`

**示例**:

```json
{
  "name": "longest_break",
  "value": "30",
  "source": "extendedData.commits",
  "usedLLM": false
}
```

##### 16. total_lines_of_code（总代码行数）

**数据介绍**: 累计代码量统计（添加、删除、净增行数）。

**数据来源**: `extendedData.timeStats`

**示例**:

```json
{
  "name": "total_lines_of_code",
  "value": "{\"added\": 158432, \"deleted\": 42156, \"net\": 116276}",
  "source": "extendedData.timeStats",
  "usedLLM": false
}
```

**注意**: 如果缺少时间统计数据，返回 `"requires_time_stats"`

##### 17. weekly_code_trend（周代码趋势）

**数据介绍**: 52 周代码行数趋势。

**数据来源**: `extendedData.timeStats`

**示例**:

```json
{
  "name": "weekly_code_trend",
  "value": "[{\"week\": \"2024-01-07\", \"added\": 1523, \"deleted\": 342, \"net\": 1181}, ...]",
  "source": "extendedData.timeStats",
  "usedLLM": false
}
```

##### 18. monthly_code_stats（月度代码统计）

**数据介绍**: 最近 12 个月每月代码量统计。

**数据来源**: `extendedData.timeStats`

**示例**:

```json
{
  "name": "monthly_code_stats",
  "value": "[{\"month\": \"2024-01\", \"added\": 12345, \"deleted\": 3456, \"net\": 8889}, ...]",
  "source": "extendedData.timeStats",
  "usedLLM": false
}
```

##### 19. busiest_day（最繁忙的一天）

**数据介绍**: 最繁忙的一天（提交次数最多）。

**数据来源**: `extendedData.timeStats`

**示例**:

```json
{
  "name": "busiest_day",
  "value": "{\"date\": \"2024-03-15\", \"commits\": 47}",
  "source": "extendedData.timeStats",
  "usedLLM": false
}
```

#### 3.1.2 LLM 分析项（1 项）

##### personality_analysis（人格分析）

**数据介绍**: 使用两阶段 LLM 分析 README 内容，提取人格特质和整体印象。

**数据来源**: `extendedData.readmes`

**示例**:

```json
{
  "name": "personality_analysis",
  "value": "{\"traits\": [\"detail-oriented\", \"collaborative\", \"innovative\"], \"overall\": \"A detail-oriented developer who values collaboration and innovation.\"}",
  "source": "extendedData.readmes",
  "usedLLM": true,
  "metadata": {
    "processingTime": 3500,
    "dataCompleteness": 1,
    "readmeCount": 5,
    "clueCount": 12
  }
}
```

**注意**:

- 如果 README 数据不足，返回 `"insufficient_data"`
- 如果分析失败，返回 `"llm_analysis_failed"`

---

### 3.2 AI 生成内容

#### 数据名称: `AnalysisResult`

**数据介绍**: AI 分析流水线的完整输出，包含四个阶段的生成结果。

**存储位置**: `ai_analyses` 表

**数据字段**:

| 字段名                | 类型           | 介绍                           | 示例                                  |
| --------------------- | -------------- | ------------------------------ | ------------------------------------- |
| `analyzerOutput`      | AnalysisItem[] | 多维结构化分析结果（19 项）    | 见上方示例                            |
| `insightText`         | string         | 洞见分析文本                   | `"开发者展现出持续稳定的输出模式..."` |
| `portraitText`        | string         | 凝视画像文本                   | `"这是一位专注于前端技术的开发者..."` |
| `writerText`          | string         | Writer 生成的原始文案          | `"代码诗人，用 TypeScript 编织梦想"`  |
| `finalText`           | string         | 最终文案（与 writerText 相同） | `"代码诗人，用 TypeScript 编织梦想"`  |
| `pipelineVersion`     | string         | Pipeline 版本标识              | `"analysis_v1"`                       |
| `processingTime`      | number         | 总处理时间（毫秒）             | `45000`                               |
| `analysisDataVersion` | string         | 分析使用的数据版本标签         | `"Data-20241220-1430"`                |

**完整示例**:

```json
{
  "analyzerOutput": [
    {
      "name": "commit_density",
      "value": "2.5 PerDay, 17.5 PerWeek, 75 PerMonth",
      "source": "events, repos.commits",
      "usedLLM": false
    }
    // ... 其他 18 项
  ],
  "insightText": "开发者展现出持续稳定的输出模式，在 TypeScript 和 React 领域深耕，同时保持对新技术的探索热情。提交活动主要集中在工作日的下午时段，显示出良好的工作节奏。",
  "portraitText": "这是一位专注于前端技术的开发者，擅长使用现代 Web 技术栈构建用户界面。代码风格严谨，注重代码质量和可维护性。在开源社区中积极参与，通过 PR 和 Issue 与社区保持良好互动。",
  "writerText": "代码诗人，用 TypeScript 编织梦想",
  "finalText": "代码诗人，用 TypeScript 编织梦想",
  "pipelineVersion": "analysis_v1",
  "processingTime": 45000,
  "analysisDataVersion": "Data-20241220-1430"
}
```

---

## 四、AI 画像数据

#### 数据名称: `PortraitData`

**数据介绍**: AI 生成的用户画像数据，包含标语、图片和角色信息。

**存储位置**: `ai_portraits` 表

**数据字段**:

| 字段名       | 类型           | 介绍                           | 示例                                          |
| ------------ | -------------- | ------------------------------ | --------------------------------------------- |
| `id`         | string         | 画像 ID                        | `"550e8400-e29b-41d4-a716-446655440000"`      |
| `userId`     | string         | 用户 ID                        | `"user-123"`                                  |
| `analysisId` | string         | 关联的分析 ID（可选）          | `"analysis-456"`                              |
| `tagline`    | string         | 英文标语                       | `"Code Poet, Weaving Dreams with TypeScript"` |
| `movieWork`  | string         | 影视/小说名称（原始 LLM 输出） | `"The Matrix"`                                |
| `movieRole`  | string         | 角色名称（原始 LLM 输出）      | `"Neo"`                                       |
| `imageUrl`   | string         | 图片 URL（生成完成后）         | `"https://r2.example.com/portraits/xxx.png"`  |
| `locale`     | string         | 用户语言偏好                   | `"en"`                                        |
| `status`     | PortraitStatus | 图片生成状态                   | `"done"`                                      |

**完整示例**:

```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "userId": "user-123",
  "analysisId": "analysis-456",
  "tagline": "Code Poet, Weaving Dreams with TypeScript",
  "movieWork": "The Matrix",
  "movieRole": "Neo",
  "imageUrl": "https://r2.example.com/portraits/550e8400-e29b-41d4-a716-446655440000.png",
  "locale": "en",
  "status": "done",
  "createdAt": 1704067200000,
  "updatedAt": 1704067300000
}
```

**状态说明**:

| 状态                | 说明                   |
| ------------------- | ---------------------- |
| `not_generated`     | 未生成                 |
| `ready_prompt`      | 提示词已准备好         |
| `generating_prompt` | 正在生成提示词         |
| `generating_image`  | 正在生成图片           |
| `ready_image`       | 图片生成完成，等待上传 |
| `uploading`         | 正在上传               |
| `done`              | 完成                   |
| `failed`            | 失败                   |

---

## 数据关系图

```
GitHub API
    │
    ├── GitHubUserData (基础信息)
    │   └── contribute_datas 表
    │
    ├── GitHubContributionsData (贡献统计)
    │   └── contribute_datas 表
    │
    └── GitHubExtendedData (扩展数据)
        └── github_extended_datas 表
            ├── recentRepositories
            ├── popularRepositories
            ├── commits
            ├── readmes
            ├── techStackFiles
            └── timeStats

计算处理
    │
    ├── MultiDimensionScore (多维评分)
    │   └── 运行时计算
    │
    └── AI Analysis Pipeline
        ├── Analyzer (19 项分析)
        │   └── ai_analyses.analyzer_output
        ├── Insight (洞见文本)
        │   └── ai_analyses.insight_text
        ├── Gaze (画像文本)
        │   └── ai_analyses.portrait_text
        └── Writer (最终文案)
            └── ai_analyses.final_text

AI Portrait
    └── ai_portraits 表
        ├── tagline
        ├── imageUrl
        └── movieWork/movieRole
```

---

## 数据获取流程

1. **GitHub 基础数据**: 用户登录时自动获取，存储在 `contribute_datas` 表
2. **GitHub 扩展数据**: 首次登录或手动刷新时获取，存储在 `github_extended_datas` 表
3. **多维评分**: 基于基础数据实时计算，不存储
4. **AI 分析**: 用户手动触发，存储在 `ai_analyses` 表
5. **AI 画像**: 用户手动触发，存储在 `ai_portraits` 表

---

## 相关文档

- [GitHub Integration](./github-integration.md) - GitHub 数据获取详细说明
- [AI Analysis System](./ai-analysis-system.md) - AI 分析系统设计文档
- [Database Schema](../architecture/database-schema.md) - 数据库表结构
- [API Reference](../api/api-reference.md) - API 接口文档
