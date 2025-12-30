# Database Schema

| 版本 | 日期       | 更新内容 |
| ---- | ---------- | -------- |
| 1.0  | 2025-12-30 | 初始版本 |

GitPortrait v2 使用 Cloudflare D1 (SQLite) 作为数据库，通过 Drizzle ORM 进行数据访问。

## 概述

数据库包含以下主要模块：

- **用户认证**：用户表、会话表、账户表（Better Auth）
- **GitHub 数据**：贡献数据、扩展数据、更新日志
- **AI 功能**：AI 分析、AI 肖像、AI 描述
- **订阅系统**：订阅计划、用户订阅、支付记录
- **分享功能**：分享链接、PV 统计
- **用户设置**：用户偏好设置

## 表关系图

```mermaid
erDiagram
    users ||--o{ userBehaviors : has
    users ||--o| contributeDatas : has
    users ||--o| userSettings : has
    users ||--o| userSubscriptions : has
    users ||--o| userQuotas : has
    users ||--o{ shareLinks : creates
    users ||--o{ aiAnalyses : generates
    users ||--o{ aiPortraits : generates
    users ||--o| aiDescriptions : has
    users ||--o{ descriptionHistory : has
    users ||--o{ payments : makes
    users ||--o{ githubDataUpdateLogs : tracks
    users ||--o{ session : has
    users ||--o{ account : has

    contributeDatas ||--o{ githubDataUpdateLogs : versioned_by

    userSubscriptions }o--|| subscriptionPlans : uses
    userSubscriptions ||--o{ payments : generates
    userSubscriptions ||--o{ subscriptionLogs : logs

    shareLinks ||--o| shareLinkPvTotal : tracks
    shareLinks ||--o{ shareLinkPvDaily : aggregates
    shareLinks }o--o| aiAnalyses : references
    shareLinks }o--o| aiPortraits : references

    aiAnalyses ||--o{ aiPortraits : generates
    aiAnalyses ||--o{ aiGenerationRequests : tracks
    aiGenerationRequests ||--o{ aiModuleLogs : logs

    users {
        text id PK
        text github_id UK
        text username UK
        text email
        text avatar_url
        timestamp created_at
        timestamp updated_at
    }

    contributeDatas {
        text id PK
        text user_id FK
        text login
        integer commits
        integer pull_requests
        integer issues
        integer reviews
        text language_stats
        integer data_version
        text update_status
    }

    aiAnalyses {
        text id PK
        text user_id FK
        text status
        text analyzer_output
        text insight_text
        text portrait_text
        text writer_text
        timestamp created_at
    }

    aiPortraits {
        text id PK
        text user_id FK
        text analysis_id FK
        text tagline
        text image_url
        text status
        timestamp created_at
    }

    userSubscriptions {
        text id PK
        text user_id FK
        text plan_id FK
        text status
        text stripe_subscription_id
        integer current_period_start
        integer current_period_end
    }

    shareLinks {
        text id PK
        text user_id FK
        text link_token UK
        integer expires_at
        text template_type
        text ai_analysis_id FK
        text ai_portrait_id FK
    }
```

## 表结构说明

### 用户相关表

#### users

用户基础信息表，兼容 Better Auth 标准。

| 字段名 | 类型 | 约束 | 说明 |
| ------ | ---- | ---- | ---- |
| id | text | PK, NOT NULL | 用户唯一标识（UUID） |
| name | text | | Better Auth 标准字段 |
| email | text | | Better Auth 标准字段 |
| emailVerified | integer | | Better Auth 标准字段（boolean） |
| image | text | | Better Auth 标准字段 |
| githubId | text | NOT NULL, UNIQUE | GitHub 用户 ID |
| username | text | NOT NULL | GitHub 用户名 |
| displayName | text | | 显示名称 |
| avatarUrl | text | NOT NULL | 头像 URL |
| createdAt | integer | NOT NULL | 创建时间（timestamp） |
| updatedAt | integer | NOT NULL | 更新时间（timestamp） |

**索引：**
- `github_id` (UNIQUE) - 用于 GitHub OAuth 登录查询

**关系：**
- 一对多：`userBehaviors`, `shareLinks`, `contributeDatas`, `payments`, `descriptionHistory`, `aiAnalyses`, `aiPortraits`, `githubDataUpdateLogs`, `session`, `account`
- 一对一：`userSubscriptions`, `aiDescriptions`, `userSettings`, `userQuotas`

#### userSettings

用户设置表，存储用户偏好配置。

| 字段名 | 类型 | 约束 | 说明 |
| ------ | ---- | ---- | ---- |
| userId | text | PK, FK → users.id | 用户 ID |
| leaderboardVisible | integer | NOT NULL, DEFAULT true | 是否在排行榜中显示 |
| defaultTemplateType | text | | 默认模板类型 |
| defaultBackgroundId | text | | 默认背景图片 ID |
| includeAiTaglineByDefault | integer | NOT NULL, DEFAULT true | 默认包含 AI 标签 |
| locale | text | NOT NULL, DEFAULT 'en' | 语言偏好（en/zh） |
| createdAt | integer | NOT NULL | 创建时间 |
| updatedAt | integer | NOT NULL | 更新时间 |

**关系：**
- 多对一：`users`

#### userQuotas

用户配额管理表，跟踪 AI 功能使用配额。

| 字段名 | 类型 | 约束 | 说明 |
| ------ | ---- | ---- | ---- |
| userId | text | PK, FK → users.id | 用户 ID |
| imageGenLifetimeUsed | integer | NOT NULL, DEFAULT 0 | 图片生成终身使用次数（免费用户） |
| imageGenMonthlyUsed | integer | NOT NULL, DEFAULT 0 | 图片生成月度使用次数（Pro 用户） |
| imageGenPeriodStart | integer | | 月度配额周期开始时间（Unix timestamp ms） |
| briefGenLastAt | integer | | Pro 用户上次手动触发 AI Brief 的时间 |
| dataRefreshLastAt | integer | | Pro 用户上次手动刷新数据的时间 |
| aiAnalysisLifetimeUsed | integer | NOT NULL, DEFAULT 0 | AI 分析终身使用次数（免费用户） |
| aiAnalysisMonthlyUsed | integer | NOT NULL, DEFAULT 0 | AI 分析月度使用次数（Pro 用户） |
| aiAnalysisPeriodStart | integer | | AI 分析月度配额周期开始时间 |
| updatedAt | integer | NOT NULL | 更新时间 |

**关系：**
- 多对一：`users`

### GitHub 数据表

#### contributeDatas

GitHub 贡献数据表，存储用户的基本贡献统计。

| 字段名 | 类型 | 约束 | 说明 |
| ------ | ---- | ---- | ---- |
| id | text | PK, NOT NULL | 记录 ID（UUID） |
| userId | text | NOT NULL, UNIQUE, FK → users.id | 用户 ID |
| login | text | NOT NULL | GitHub 登录名 |
| name | text | | 显示名称 |
| avatarUrl | text | NOT NULL | 头像 URL |
| bio | text | | 个人简介 |
| blog | text | | 博客 URL |
| location | text | | 位置 |
| twitterUsername | text | | Twitter 用户名 |
| publicRepos | integer | NOT NULL | 公开仓库数 |
| followers | integer | NOT NULL | 粉丝数 |
| following | integer | NOT NULL | 关注数 |
| userCreatedAt | integer | NOT NULL | GitHub 账户创建时间 |
| totalStars | integer | NOT NULL | 总星标数 |
| contributionScore | integer | NOT NULL | 贡献分数 |
| commits | integer | NOT NULL | 提交数 |
| pullRequests | integer | NOT NULL | PR 数 |
| issues | integer | NOT NULL | Issue 数 |
| reviews | integer | NOT NULL | 代码审查数 |
| totalForks | integer | NOT NULL, DEFAULT 0 | 总 Fork 数 |
| contributedRepos | integer | NOT NULL, DEFAULT 0 | 贡献的仓库数 |
| languageStats | text | | 语言统计数据（JSON 格式） |
| dataVersion | integer | NOT NULL, DEFAULT 1 | 数据版本号 |
| lastFullUpdate | integer | NOT NULL, DEFAULT 0 | 上次完整更新时间 |
| updateStatus | text | NOT NULL, DEFAULT 'completed' | 更新状态（pending/updating/completed/failed） |
| dataVersionLabel | text | | 数据版本标签（格式：Data-YYYYMMDD-HHmm） |
| lastUpdated | integer | NOT NULL | 最后更新时间 |
| recordCreatedAt | integer | NOT NULL | 记录创建时间 |

**索引：**
- `user_id` (UNIQUE) - 确保每个用户只有一条记录

**枚举值说明：**
- `updateStatus`:
  - `pending` - 等待更新
  - `updating` - 更新中
  - `completed` - 已完成
  - `failed` - 更新失败

**关系：**
- 多对一：`users`
- 一对多：`githubDataUpdateLogs`

#### githubExtendedDatas

GitHub 扩展数据表，存储用于 AI 分析的扩展数据。

| 字段名 | 类型 | 约束 | 说明 |
| ------ | ---- | ---- | ---- |
| id | text | PK | 记录 ID（UUID） |
| userId | text | NOT NULL, FK → users.id | 用户 ID |
| recentRepositoriesData | text | | 最近更新的仓库数据（JSON） |
| popularRepositoriesData | text | | 最受欢迎的仓库数据（JSON） |
| commitsData | text | | Commit 信息（JSON） |
| readmeData | text | | README 内容（JSON） |
| techStackFilesData | text | | 技术栈文件内容（JSON） |
| timeStatsData | text | | 时间分布统计（JSON） |
| dataVersion | text | NOT NULL, DEFAULT '1.0.0' | 数据版本 |
| fetchedAt | integer | NOT NULL | 数据获取时间戳 |
| expiresAt | integer | NOT NULL | 数据过期时间戳 |
| updateStatus | text | NOT NULL, DEFAULT 'completed' | 更新状态 |
| errorMessage | text | | 错误信息 |
| repositoriesCount | integer | NOT NULL, DEFAULT 0 | 仓库数量统计 |
| commitsCount | integer | NOT NULL, DEFAULT 0 | Commit 数量统计 |
| readmesCount | integer | NOT NULL, DEFAULT 0 | README 数量统计 |
| techStackFilesCount | integer | NOT NULL, DEFAULT 0 | 技术栈文件数量统计 |
| timeStatsCount | integer | NOT NULL, DEFAULT 0 | 时间统计数量 |
| commitSyncState | text | | Commit 增量同步状态（JSON） |
| timeStatsSyncState | text | | Time Stats 增量同步状态（JSON） |
| createdAt | integer | NOT NULL | 创建时间 |
| updatedAt | integer | NOT NULL | 更新时间 |

**关系：**
- 多对一：`users`

#### githubDataUpdateLogs

GitHub 数据更新日志表，记录每次数据刷新的历史。

| 字段名 | 类型 | 约束 | 说明 |
| ------ | ---- | ---- | ---- |
| id | text | PK, NOT NULL | 日志 ID（UUID） |
| userId | text | NOT NULL, FK → users.id | 用户 ID |
| versionLabel | text | NOT NULL | 版本标签（格式：Data-YYYYMMDD-HHmm） |
| triggerType | text | NOT NULL | 触发类型（auto/manual） |
| status | text | NOT NULL | 状态（success/failed） |
| errorMessage | text | | 错误详情（如果失败） |
| createdAt | integer | NOT NULL | 创建时间 |

**枚举值说明：**
- `triggerType`: `auto` - 自动触发, `manual` - 手动触发
- `status`: `success` - 成功, `failed` - 失败

**关系：**
- 多对一：`users`, `contributeDatas`

### AI 功能表

#### aiAnalyses

AI 分析结果表，存储 4 阶段 AI 分析流水线的输出。

| 字段名 | 类型 | 约束 | 说明 |
| ------ | ---- | ---- | ---- |
| id | text | PK, NOT NULL | 分析 ID（UUID） |
| userId | text | NOT NULL, FK → users.id | 用户 ID |
| status | text | NOT NULL, DEFAULT 'idle' | 分析状态 |
| stage | text | | 当前阶段 |
| analyzerOutput | text | | Analyzer 输出（JSON：AnalysisItem 数组） |
| insightText | text | | Insight 分析文本 |
| portraitText | text | | Gaze 分析文本（角色画像） |
| writerText | text | | Writer 生成文本 |
| finalText | text | | 最终文本（与 writerText 相同） |
| pipelineVersion | text | | 流水线版本标识 |
| processingTime | integer | | 总处理时间（毫秒） |
| analysisDataVersion | text | | 用于分析的数据版本标签 |
| errorMessage | text | | 错误信息 |
| createdAt | integer | NOT NULL | 创建时间 |
| updatedAt | integer | NOT NULL | 更新时间 |

**枚举值说明：**
- `status`: `idle` - 空闲, `generating` - 生成中, `analyzer` - Analyzer 阶段, `insight` - Insight 阶段, `gaze` - Gaze 阶段, `writer` - Writer 阶段, `done` - 完成, `failed` - 失败
- `stage`: `analyzer`, `insight`, `gaze`, `writer`

**关系：**
- 多对一：`users`
- 一对多：`aiPortraits`, `shareLinks`

#### aiPortraits

AI 肖像表，存储图片生成相关数据。

| 字段名 | 类型 | 约束 | 说明 |
| ------ | ---- | ---- | ---- |
| id | text | PK, NOT NULL | 肖像 ID（UUID） |
| userId | text | NOT NULL, FK → users.id | 用户 ID |
| analysisId | text | FK → aiAnalyses.id | 关联的分析 ID（可选） |
| tagline | text | NOT NULL | 标语（双语内容 - 英文） |
| movieWork | text | | 影视/小说名称（LLM 原始输出） |
| movieRole | text | | 角色名称 |
| imageUrl | text | | 图片 URL（生成前为 null） |
| locale | text | NOT NULL, DEFAULT 'en' | 生成时的用户语言偏好 |
| status | text | NOT NULL, DEFAULT 'not_generated' | 图片生成状态 |
| errorMessage | text | | 错误信息 |
| imageGenerationStartedAt | integer | | 图片生成开始时间（用于超时检测） |
| createdAt | integer | NOT NULL | 创建时间 |
| updatedAt | integer | NOT NULL | 更新时间 |

**枚举值说明：**
- `status`: `not_generated` - 未生成, `ready_prompt` - 准备提示词, `generating_prompt` - 生成提示词中, `generating_image` - 生成图片中, `uploading` - 上传中, `done` - 完成, `failed` - 失败

**关系：**
- 多对一：`users`, `aiAnalyses`
- 一对多：`shareLinks`

#### aiDescriptions

AI 描述表，存储 AI 生成的用户描述。

| 字段名 | 类型 | 约束 | 说明 |
| ------ | ---- | ---- | ---- |
| id | text | PK, NOT NULL | 描述 ID（UUID） |
| userId | text | NOT NULL, UNIQUE, FK → users.id | 用户 ID |
| generatedDescription | text | NOT NULL | AI 生成的描述内容 |
| descriptionStyle | text | NOT NULL | 描述风格 |
| dataSnapshot | text | NOT NULL | 生成时的数据快照（JSON 格式的 GitHub 数据） |
| promptUsed | text | NOT NULL | 使用的提示词 |
| aiModelVersion | text | NOT NULL, DEFAULT 'doubao-pro-128k' | AI 模型版本 |
| customDescription | text | | 用户自定义内容 |
| isCustomApplied | integer | NOT NULL, DEFAULT false | 是否应用了自定义内容 |
| generatedAt | integer | NOT NULL | 生成时间 |
| updatedAt | integer | NOT NULL | 更新时间 |
| expiresAt | integer | NOT NULL | 描述过期时间 |

**枚举值说明：**
- `descriptionStyle`: `technical-expert` - 技术专家, `community-builder` - 社区建设者, `innovation-pioneer` - 创新先锋, `learning-enthusiast` - 学习爱好者

**关系：**
- 多对一：`users`

#### descriptionHistory

描述生成历史表，记录所有描述版本的历史。

| 字段名 | 类型 | 约束 | 说明 |
| ------ | ---- | ---- | ---- |
| id | text | PK, NOT NULL | 历史记录 ID（UUID） |
| userId | text | NOT NULL, FK → users.id | 用户 ID |
| descriptionContent | text | NOT NULL | 描述内容 |
| generationType | text | NOT NULL | 生成类型 |
| style | text | | 风格 |
| createdAt | integer | NOT NULL | 创建时间 |

**枚举值说明：**
- `generationType`: `ai-generated` - AI 生成, `user-customized` - 用户自定义, `fallback` - 回退

**关系：**
- 多对一：`users`

#### aiGenerationRequests

AI 生成请求表，跟踪 AI 描述生成请求的状态。

| 字段名 | 类型 | 约束 | 说明 |
| ------ | ---- | ---- | ---- |
| id | text | PK, NOT NULL | 请求 ID（UUID） |
| userId | text | NOT NULL, FK → users.id | 用户 ID |
| preferredStyle | text | | 偏好风格 |
| contextType | text | | 上下文类型 |
| streamResponse | integer | DEFAULT false | 是否流式响应 |
| forceRegenerate | integer | DEFAULT false | 是否强制重新生成 |
| status | text | NOT NULL, DEFAULT 'pending' | 状态 |
| currentStep | text | | 当前步骤 |
| progressPercentage | integer | DEFAULT 0 | 进度百分比 |
| stepTimings | text | | 步骤耗时（JSON） |
| startedAt | integer | NOT NULL | 开始时间 |
| completedAt | integer | | 完成时间 |
| errorMessage | text | | 错误信息 |
| retryCount | integer | DEFAULT 0 | 重试次数 |
| createdAt | integer | NOT NULL | 创建时间 |

**枚举值说明：**
- `status`: `pending` - 等待中, `processing` - 处理中, `completed` - 已完成, `failed` - 失败
- `currentStep`: `analyzer`, `strategist`, `writer`, `critic`

**关系：**
- 多对一：`users`
- 一对多：`aiModuleLogs`

#### aiModuleLogs

AI 模块处理日志表，记录每个模块的处理详情。

| 字段名 | 类型 | 约束 | 说明 |
| ------ | ---- | ---- | ---- |
| id | text | PK, NOT NULL | 日志 ID（UUID） |
| requestId | text | NOT NULL, FK → aiGenerationRequests.id | 请求 ID |
| moduleName | text | NOT NULL | 模块名称 |
| inputData | text | NOT NULL | 输入数据（JSON） |
| outputData | text | | 输出数据（JSON） |
| promptUsed | text | | 使用的提示词 |
| status | text | NOT NULL | 状态 |
| processingTime | integer | | 处理时间（毫秒） |
| tokenUsage | text | | Token 使用量（JSON） |
| modelVersion | text | | 模型版本 |
| errorCode | text | | 错误码 |
| errorMessage | text | | 错误信息 |
| qualityScore | real | | 质量分数（0-1） |
| createdAt | integer | NOT NULL | 创建时间 |

**枚举值说明：**
- `moduleName`: `analyzer`, `strategist`, `writer`, `critic`
- `status`: `success` - 成功, `failed` - 失败, `retrying` - 重试中

**关系：**
- 多对一：`aiGenerationRequests`

### 订阅系统表

#### subscriptionPlans

订阅计划表，定义可用的订阅计划。

| 字段名 | 类型 | 约束 | 说明 |
| ------ | ---- | ---- | ---- |
| id | text | PK, NOT NULL | 计划 ID |
| name | text | NOT NULL | 计划名称 |
| description | text | NOT NULL | 计划描述 |
| price | integer | NOT NULL | 价格（单位：分） |
| currency | text | NOT NULL, DEFAULT 'USD' | 货币 |
| interval | text | NOT NULL | 计费周期（month/year） |
| features | text | NOT NULL | 功能列表（JSON 数组） |
| isActive | integer | NOT NULL, DEFAULT true | 是否激活 |
| stripePriceId | text | | Stripe 价格 ID |
| stripeProductId | text | | Stripe 产品 ID |
| createdAt | integer | NOT NULL | 创建时间 |
| updatedAt | integer | NOT NULL | 更新时间 |

**关系：**
- 一对多：`userSubscriptions`

#### userSubscriptions

用户订阅表，存储用户的订阅信息。

| 字段名 | 类型 | 约束 | 说明 |
| ------ | ---- | ---- | ---- |
| id | text | PK, NOT NULL | 订阅 ID |
| userId | text | NOT NULL, FK → users.id | 用户 ID |
| planId | text | NOT NULL, FK → subscriptionPlans.id | 计划 ID |
| status | text | NOT NULL | 订阅状态 |
| priceId | text | NOT NULL | Stripe 价格 ID |
| stripeSubscriptionId | text | | Stripe 订阅 ID |
| stripeCustomerId | text | | Stripe 客户 ID |
| currentPeriodStart | integer | NOT NULL | 当前周期开始时间 |
| currentPeriodEnd | integer | NOT NULL | 当前周期结束时间 |
| cancelAt | integer | | 取消时间 |
| canceledAt | integer | | 已取消时间 |
| cancelAtPeriodEnd | integer | NOT NULL, DEFAULT true | 是否在周期结束时取消 |
| createdAt | integer | NOT NULL | 创建时间 |
| updatedAt | integer | NOT NULL | 更新时间 |

**枚举值说明：**
- `status`: `active` - 激活, `canceled` - 已取消, `past_due` - 逾期, `trialing` - 试用中

**关系：**
- 多对一：`users`, `subscriptionPlans`
- 一对多：`payments`, `subscriptionLogs`

#### payments

支付记录表，记录所有支付交易。

| 字段名 | 类型 | 约束 | 说明 |
| ------ | ---- | ---- | ---- |
| id | text | PK, NOT NULL | 支付 ID |
| userId | text | NOT NULL, FK → users.id | 用户 ID |
| subscriptionId | text | FK → userSubscriptions.id | 订阅 ID（可选） |
| amount | integer | NOT NULL | 金额（单位：分） |
| currency | text | NOT NULL, DEFAULT 'USD' | 货币 |
| status | text | NOT NULL | 支付状态 |
| paymentMethod | text | | 支付方式 |
| receiptUrl | text | | 收据 URL |
| createdAt | integer | NOT NULL | 创建时间 |

**枚举值说明：**
- `status`: `succeeded` - 成功, `pending` - 待处理, `failed` - 失败, `refunded` - 已退款

**关系：**
- 多对一：`users`, `userSubscriptions`

#### subscriptionLogs

订阅日志表，记录订阅状态变更历史。

| 字段名 | 类型 | 约束 | 说明 |
| ------ | ---- | ---- | ---- |
| id | text | PK, NOT NULL | 日志 ID |
| subscriptionId | text | NOT NULL, FK → userSubscriptions.id | 订阅 ID |
| userId | text | NOT NULL, FK → users.id | 用户 ID |
| fromStatus | text | NOT NULL | 原状态 |
| toStatus | text | NOT NULL | 新状态 |
| reason | text | | 变更原因 |
| metadata | text | | 元数据（JSON） |
| timestamp | integer | NOT NULL | 时间戳 |
| createdAt | integer | NOT NULL | 创建时间 |

**关系：**
- 多对一：`userSubscriptions`, `users`

### 分享功能表

#### shareLinks

分享链接表，存储用户生成的分享卡片链接。

| 字段名 | 类型 | 约束 | 说明 |
| ------ | ---- | ---- | ---- |
| id | text | PK, NOT NULL | 链接 ID（UUID） |
| userId | text | NOT NULL, FK → users.id | 用户 ID |
| linkToken | text | NOT NULL, UNIQUE | 链接令牌 |
| createdAt | integer | NOT NULL | 创建时间 |
| expiresAt | integer | NOT NULL | 过期时间 |
| isActive | integer | NOT NULL, DEFAULT true | 是否激活 |
| templateType | text | NOT NULL, DEFAULT 'contribute' | 模板类型 |
| backgroundId | text | | 背景图片 ID |
| backgroundUpdatedAt | integer | | 背景更新时间 |
| aiAnalysisId | text | FK → aiAnalyses.id | AI 分析 ID（可选） |
| aiPortraitId | text | FK → aiPortraits.id | AI 肖像 ID（可选） |

**索引：**
- `link_token` (UNIQUE) - 用于快速查找分享链接

**枚举值说明：**
- `templateType`: `contribute` - 贡献卡片, `statistics` - 统计卡片, `dimension` - 维度卡片, `activity` - 活动卡片, `flomo` - Flomo 卡片, `ai-portrait` - AI 肖像卡片

**关系：**
- 多对一：`users`, `aiAnalyses`, `aiPortraits`
- 一对一：`shareLinkPvTotal`
- 一对多：`shareLinkPvDaily`

#### shareLinkPvDaily

分享链接按日 PV 统计表，按日期聚合访问量。

| 字段名 | 类型 | 约束 | 说明 |
| ------ | ---- | ---- | ---- |
| id | text | PK, NOT NULL | 记录 ID（UUID） |
| userId | text | NOT NULL, FK → users.id | 用户 ID |
| linkId | text | NOT NULL, FK → shareLinks.id | 链接 ID |
| dateUtc | text | NOT NULL | UTC 日期（格式：YYYY-MM-DD） |
| pvCount | integer | NOT NULL, DEFAULT 0 | PV 数量 |
| createdAt | integer | NOT NULL | 创建时间 |

**关系：**
- 多对一：`users`, `shareLinks`

#### shareLinkPvTotal

分享链接累计 PV 统计表，存储总访问量。

| 字段名 | 类型 | 约束 | 说明 |
| ------ | ---- | ---- | ---- |
| linkId | text | PK, FK → shareLinks.id | 链接 ID |
| userId | text | NOT NULL, FK → users.id | 用户 ID |
| pvTotal | integer | NOT NULL, DEFAULT 0 | 总 PV 数 |
| updatedAt | integer | NOT NULL | 更新时间 |

**关系：**
- 多对一：`users`, `shareLinks`

### Better Auth 认证表

#### session

会话表，存储用户会话信息（Better Auth）。

| 字段名 | 类型 | 约束 | 说明 |
| ------ | ---- | ---- | ---- |
| id | text | PK | 会话 ID |
| expiresAt | integer | NOT NULL | 过期时间（timestamp） |
| token | text | NOT NULL, UNIQUE | 会话令牌 |
| createdAt | integer | NOT NULL | 创建时间（timestamp） |
| updatedAt | integer | NOT NULL | 更新时间（timestamp） |
| ipAddress | text | | IP 地址 |
| userAgent | text | | 用户代理 |
| userId | text | NOT NULL, FK → users.id | 用户 ID |

**索引：**
- `token` (UNIQUE) - 用于会话验证

**关系：**
- 多对一：`users`

#### account

账户表，存储 OAuth 提供商账户信息（Better Auth）。

| 字段名 | 类型 | 约束 | 说明 |
| ------ | ---- | ---- | ---- |
| id | text | PK | 账户 ID |
| accountId | text | NOT NULL | 提供商账户 ID |
| providerId | text | NOT NULL | 提供商 ID（如 'github'） |
| userId | text | NOT NULL, FK → users.id | 用户 ID |
| accessToken | text | | 访问令牌 |
| refreshToken | text | | 刷新令牌 |
| idToken | text | | ID 令牌 |
| accessTokenExpiresAt | integer | | 访问令牌过期时间（timestamp） |
| refreshTokenExpiresAt | integer | | 刷新令牌过期时间（timestamp） |
| scope | text | | OAuth 作用域 |
| password | text | | 密码（如果使用密码登录） |
| createdAt | integer | NOT NULL | 创建时间（timestamp） |
| updatedAt | integer | NOT NULL | 更新时间（timestamp） |

**关系：**
- 多对一：`users`

#### verification

验证表，存储邮箱验证、密码重置等验证信息（Better Auth）。

| 字段名 | 类型 | 约束 | 说明 |
| ------ | ---- | ---- | ---- |
| id | text | PK | 验证 ID |
| identifier | text | NOT NULL | 标识符（邮箱等） |
| value | text | NOT NULL | 验证值（验证码等） |
| expiresAt | integer | NOT NULL | 过期时间（timestamp） |
| createdAt | integer | | 创建时间（timestamp） |
| updatedAt | integer | | 更新时间（timestamp） |

### 其他表

#### userBehaviors

用户行为表，记录用户操作行为（用于分析）。

| 字段名 | 类型 | 约束 | 说明 |
| ------ | ---- | ---- | ---- |
| id | text | PK, NOT NULL | 行为 ID（UUID） |
| userId | text | NOT NULL, FK → users.id | 用户 ID |
| actionType | text | NOT NULL | 操作类型 |
| actionData | blob | | 操作数据（JSON） |
| performedAt | integer | NOT NULL | 执行时间 |

**关系：**
- 多对一：`users`

## 索引说明

### 唯一索引

| 索引名 | 表名 | 字段 | 用途 |
| ------ | ---- | ---- | ---- |
| users_github_id_unique | users | github_id | GitHub OAuth 登录查询 |
| users_username_unique | users | username | 用户名查询 |
| contribute_datas_user_id_unique | contribute_datas | user_id | 确保每个用户只有一条贡献数据 |
| share_links_link_token_unique | share_links | link_token | 分享链接快速查找 |
| session_token_unique | session | token | 会话验证 |
| ai_descriptions_user_id_unique | ai_descriptions | user_id | 确保每个用户只有一条描述 |

### 外键索引

所有外键字段都会自动创建索引，用于：
- 快速关联查询
- 级联删除/更新操作
- 数据完整性约束

## 数据字典

### 关键字段说明

#### updateStatus（更新状态）

用于 `contributeDatas` 和 `githubExtendedDatas` 表：

- `pending` - 等待更新：数据已标记需要更新，等待处理
- `updating` - 更新中：正在从 GitHub API 获取数据
- `completed` - 已完成：数据更新成功
- `failed` - 更新失败：更新过程中出现错误

#### status（状态字段）

不同表的状态字段含义不同：

**aiAnalyses.status:**
- `idle` - 空闲：未开始分析
- `generating` - 生成中：分析正在进行
- `analyzer` - Analyzer 阶段
- `insight` - Insight 阶段
- `gaze` - Gaze 阶段
- `writer` - Writer 阶段
- `done` - 完成：分析完成
- `failed` - 失败：分析失败

**aiPortraits.status:**
- `not_generated` - 未生成：尚未开始生成
- `ready_prompt` - 准备提示词：准备生成提示词
- `generating_prompt` - 生成提示词中：正在生成提示词
- `generating_image` - 生成图片中：正在生成图片
- `uploading` - 上传中：正在上传图片到 R2
- `done` - 完成：图片生成并上传完成
- `failed` - 失败：生成或上传失败

**userSubscriptions.status:**
- `active` - 激活：订阅处于激活状态
- `canceled` - 已取消：订阅已取消
- `past_due` - 逾期：支付逾期
- `trialing` - 试用中：处于试用期

#### locale（语言偏好）

用于 `userSettings` 和 `aiPortraits` 表：

- `en` - 英语（默认）
- `zh` - 中文

#### templateType（模板类型）

用于 `shareLinks` 表：

- `contribute` - 贡献卡片：显示贡献统计
- `statistics` - 统计卡片：显示详细统计
- `dimension` - 维度卡片：显示多维度分析
- `activity` - 活动卡片：显示活动时间分布
- `flomo` - Flomo 卡片：Flomo 风格卡片
- `ai-portrait` - AI 肖像卡片：显示 AI 生成的肖像

### 时间戳字段

所有时间戳字段使用 Unix 时间戳（毫秒），除非特别说明：

- `createdAt` - 记录创建时间
- `updatedAt` - 记录最后更新时间
- `expiresAt` - 过期时间
- `lastUpdated` - 最后更新时间（部分表使用）

Better Auth 相关表（`session`, `account`, `verification`）使用 Drizzle 的 `timestamp` 模式，存储为 `Date` 对象。

## 相关文档

- [Backend Architecture](./backend.md) - 后端架构说明
- [Data Flow](./data-flow.md) - 数据流说明
- [Auth System Implementation](../implementation/auth-system.md) - 认证系统实现
- [GitHub Integration](../implementation/github-integration.md) - GitHub 集成实现
- [AI Analysis System](../implementation/ai-analysis-system.md) - AI 分析系统实现
- [AI Portrait System](../implementation/ai-portrait-system.md) - AI 肖像系统实现
- [Subscription System](../implementation/subscription-system.md) - 订阅系统实现

