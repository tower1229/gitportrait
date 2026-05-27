# Environment Variables

| 版本 | 日期       | 更新内容 |
| ---- | ---------- | -------- |
| 1.0  | 2025-12-30 | 初始版本 |

GitPortrait v2 的环境变量配置指南。所有环境变量在 `src/shared/types/platform/bindings.ts` 中定义。

## 概述

环境变量分为以下几类：

- **必需变量**：应用运行必需，缺少会导致启动失败
- **可选变量**：功能增强，不配置也能基本运行
- **Cloudflare Bindings**：由 Cloudflare Workers 自动注入（DB, KV, R2, ASSETS）

## 变量分类

### 必需变量

以下变量是应用运行所必需的：

| 变量名 | 类型 | 说明 |
| ------ | ---- | ---- |
| `APP_URL` | string | 应用 URL（必须与 GitHub OAuth callback 匹配） |
| `BETTER_AUTH_SECRET` | string | Better Auth 会话加密密钥 |
| `GITHUB_ID` | string | GitHub OAuth Client ID |
| `GITHUB_SECRET` | string | GitHub OAuth Client Secret |
| `GITHUB_TOKENS` | string | GitHub Personal Access Token（逗号分隔，用于 API 限流） |
| `R2_PUBLIC_URL` | string | R2 公共访问 URL |

### 可选变量

以下变量用于功能增强，不配置也能基本运行：

| 变量名 | 类型 | 默认值 | 说明 |
| ------ | ---- | ------ | ---- |
| `STRIPE_SECRET_KEY` | string | - | Stripe 密钥（订阅功能） |
| `STRIPE_WEBHOOK_SECRET` | string | - | Stripe Webhook 密钥 |
| `PEXELS_API_KEY` | string | - | Pexels API 密钥（背景图片） |
| `PIXABAY_API_KEY` | string | - | Pixabay API 密钥（背景图片） |
| `UNSPLASH_ACCESS_KEY` | string | - | Unsplash API 密钥（背景图片） |
| `OPENROUTER_API_KEY` | string | - | OpenRouter API 密钥（**仅生图**，可选） |
| `AI_GATEWAY_API_KEY` | string | - | Vercel AI Gateway API 密钥（**仅生图**，备选） |
| `DEEPSEEK_API_KEY` | string | - | DeepSeek API 密钥（**文本 LLM**，Analysis + Prompt 必填） |
| `AI_BRIEF_PROVIDER` | string | `deepseek` | 文本 LLM 提供商（`deepseek` / 遗留 `openrouter` / `aigateway`） |
| `AI_MODEL_PRO` | string | `deepseek-v4-pro` | Pro 阶段模型（Insight/Gaze/Writer） |
| `AI_MODEL_FLASH` | string | `deepseek-v4-flash` | Flash 阶段模型（人格分析、Prompt JSON） |
| `AI_BRIEF_MODEL` | string | - | 遗留默认模型（DeepSeek 迁移后优先用 `AI_MODEL_*`） |
| `IMAGE_MODEL` | string | `google/gemini-2.5-flash-image` | 图片生成模型 |
| `IMAGE_GENERATION_TIMEOUT` | string | - | 图片生成超时时间（毫秒） |
| `REFRESH_CACHE_TOKEN` | string | - | 缓存刷新/管理员操作令牌 |
| `TOKEN_ENCRYPTION_KEY` | string | `BETTER_AUTH_SECRET` | OAuth access/refresh token 静态加密密钥（AES-GCM） |

## 变量详细说明

### 核心配置

#### APP_URL

**类型：** string
**必需：** 是
**说明：** 应用的完整 URL，用于 OAuth 回调和会话管理

**配置示例：**
```bash
# 本地开发
APP_URL=http://localhost:3000

# 生产环境
APP_URL=https://gitportrait.refined-x.workers.dev
```

**注意事项：**
- 必须与 GitHub OAuth App 的 callback URL 匹配
- 本地开发时，前端运行在 3000 端口，API 运行在 8787 端口
- 生产环境应使用完整的 HTTPS URL

#### BETTER_AUTH_SECRET

**类型：** string
**必需：** 是
**说明：** Better Auth 用于加密会话的密钥

**生成方式：**
```bash
openssl rand -base64 32
```

**配置示例：**
```bash
BETTER_AUTH_SECRET=your-generated-secret-key-here
```

**注意事项：**
- 必须使用强随机密钥
- 生产环境必须使用不同的密钥
- 密钥泄露会导致会话安全问题

#### TOKEN_ENCRYPTION_KEY

**类型：** string  
**必需：** 否（未设置时回退到 `BETTER_AUTH_SECRET`）  
**说明：** GitHub OAuth access/refresh token 在 D1 中静态加密时使用的密钥材料。实现为 AES-GCM，存储格式前缀 `enc:v1:`。

**配置示例：**

```bash
# 可选：与会话密钥分离（推荐生产环境单独配置）
TOKEN_ENCRYPTION_KEY=your-token-encryption-key
openssl rand -base64 32
```

**注意事项：**

- 未配置时使用 `BETTER_AUTH_SECRET` 的 SHA-256 摘要作为 AES 密钥
- 更换密钥后已加密 token 需用户重新 OAuth 登录才能解密
- 与会话 cookie 加密（Better Auth）相互独立

### GitHub OAuth

#### GITHUB_ID

**类型：** string
**必需：** 是
**说明：** GitHub OAuth App 的 Client ID

**获取方式：**
1. 访问 [GitHub Developer Settings](https://github.com/settings/developers)
2. 创建新的 OAuth App
3. 复制 Client ID

**配置示例：**
```bash
GITHUB_ID=your_github_oauth_client_id
```

#### GITHUB_SECRET

**类型：** string
**必需：** 是
**说明：** GitHub OAuth App 的 Client Secret

**获取方式：**
1. 在 GitHub OAuth App 设置页面复制 Client Secret

**配置示例：**
```bash
GITHUB_SECRET=your_github_oauth_client_secret
```

**注意事项：**
- 不要将 Client Secret 提交到代码仓库
- 生产环境使用不同的 OAuth App

#### GITHUB_TOKENS

**类型：** string
**必需：** 是
**说明：** GitHub Personal Access Token，用于 API 调用（逗号分隔，支持多个 token 轮换）

**获取方式：**
1. 访问 [GitHub Personal Access Tokens](https://github.com/settings/tokens)
2. 创建新的 token，权限包括：`read:user`, `user:email`, `repo`（如果需要私有仓库数据）
3. 可以创建多个 token 并用逗号分隔，系统会自动轮换使用

**配置示例：**
```bash
# 单个 token
GITHUB_TOKENS=ghp_your_personal_access_token

# 多个 token（轮换使用）
GITHUB_TOKENS=ghp_token1,ghp_token2,ghp_token3
```

**注意事项：**
- 多个 token 可以提高 API 限流容量
- Token 需要定期更新（GitHub token 有效期）
- 不要将 token 提交到代码仓库

### R2 配置

#### R2_PUBLIC_URL

**类型：** string
**必需：** 是
**说明：** R2 存储桶的公共访问 URL

**获取方式：**
1. 在 Cloudflare Dashboard 中创建 R2 存储桶
2. 配置公共访问域名
3. 复制公共 URL

**配置示例：**
```bash
R2_PUBLIC_URL=https://pub-7fc4aeafd81144928c2b7700b70025da.r2.dev
```

### Stripe（可选）

#### STRIPE_SECRET_KEY

**类型：** string
**必需：** 否
**说明：** Stripe API 密钥（用于订阅功能）

**获取方式：**
1. 在 [Stripe Dashboard](https://dashboard.stripe.com/apikeys) 获取 API 密钥
2. 开发环境使用测试密钥（`sk_test_...`）
3. 生产环境使用生产密钥（`sk_live_...`）

**配置示例：**
```bash
# 测试环境
STRIPE_SECRET_KEY=sk_test_your_stripe_secret_key

# 生产环境
STRIPE_SECRET_KEY=sk_live_your_stripe_secret_key
```

#### STRIPE_WEBHOOK_SECRET

**类型：** string
**必需：** 否
**说明：** Stripe Webhook 签名密钥（用于验证 webhook 请求）

**获取方式：**
1. 在 Stripe Dashboard 中创建 Webhook
2. 复制 Webhook 签名密钥（`whsec_...`）

**配置示例：**
```bash
STRIPE_WEBHOOK_SECRET=whsec_your_webhook_secret
```

### 图片提供商（可选）

#### PEXELS_API_KEY

**类型：** string
**必需：** 否
**说明：** Pexels API 密钥（用于背景图片搜索）

**获取方式：**
1. 访问 [Pexels API](https://www.pexels.com/api/)
2. 注册账号并获取 API 密钥

**配置示例：**
```bash
PEXELS_API_KEY=your_pexels_api_key
```

#### PIXABAY_API_KEY

**类型：** string
**必需：** 否
**说明：** Pixabay API 密钥（用于背景图片搜索）

**获取方式：**
1. 访问 [Pixabay API](https://pixabay.com/api/docs/)
2. 注册账号并获取 API 密钥

**配置示例：**
```bash
PIXABAY_API_KEY=your_pixabay_api_key
```

#### UNSPLASH_ACCESS_KEY

**类型：** string
**必需：** 否
**说明：** Unsplash API Access Key（用于背景图片搜索）

**获取方式：**
1. 访问 [Unsplash Developers](https://unsplash.com/developers)
2. 创建应用并获取 Access Key

**配置示例：**
```bash
UNSPLASH_ACCESS_KEY=your_unsplash_access_key
```

**注意事项：**
- 至少配置一个图片提供商的 API 密钥才能使用背景图片功能
- 多个提供商可以同时配置，系统会按优先级使用

### AI 服务（可选）

#### OPENROUTER_API_KEY

**类型：** string
**必需：** 否
**说明：** OpenRouter API 密钥（推荐，支持 300+ 模型，智能路由）

**获取方式：**
1. 访问 [OpenRouter](https://openrouter.ai/)
2. 注册账号并获取 API 密钥

**配置示例：**
```bash
OPENROUTER_API_KEY=your_openrouter_api_key
```

**优先级：**
- 如果配置了 `OPENROUTER_API_KEY`，优先使用 OpenRouter
- 否则使用 `AI_GATEWAY_API_KEY`（如果配置）

#### AI_GATEWAY_API_KEY

**类型：** string
**必需：** 否
**说明：** Vercel AI Gateway API 密钥（OpenAI 兼容，备选方案）

**配置示例：**
```bash
AI_GATEWAY_API_KEY=your_ai_gateway_api_key
```

**优先级：**
- 仅在未配置 `OPENROUTER_API_KEY` 时使用

#### DEEPSEEK_API_KEY

**类型：** string（Secret）
**必需：** 是（生产环境文本 LLM）
**说明：** DeepSeek 直连 API 密钥，用于 Analysis 全 pipeline 与 Portrait Prompt 生成

**配置示例：**
```bash
DEEPSEEK_API_KEY=your_deepseek_api_key
wrangler secret put DEEPSEEK_API_KEY
```

#### AI_MODEL_PRO / AI_MODEL_FLASH

**类型：** string
**默认值：** `deepseek-v4-pro` / `deepseek-v4-flash`
**说明：** Pro 阶段（Insight/Gaze/Writer）与 Flash 阶段（人格分析、Prompt JSON）模型 ID

#### AI_BRIEF_MODEL

**类型：** string
**必需：** 否
**说明：** 遗留默认模型字段；DeepSeek 迁移后请使用 `AI_MODEL_PRO` / `AI_MODEL_FLASH`

#### AI_BRIEF_PROVIDER

**类型：** string
**必需：** 否
**默认值：** `deepseek`
**说明：** 文本 LLM 提供商

**可选值：**
- `deepseek` - DeepSeek 直连（生产默认）
- `openrouter` / `aigateway` - 遗留文本 provider（开发对比用，生产不使用）

#### IMAGE_MODEL

**类型：** string
**必需：** 否
**默认值：** `google/gemini-2.5-flash-image`
**说明：** AI 图片生成使用的模型

**配置示例：**
```bash
IMAGE_MODEL=google/gemini-2.5-flash-image
```

**注意事项：**
- 图片生成使用 OpenRouter 或 AI Gateway 提供的 Gemini 模型
- 提供商优先级：OpenRouter > AI Gateway

#### IMAGE_GENERATION_TIMEOUT

**类型：** string
**必需：** 否
**说明：** 图片生成超时时间（毫秒）

**配置示例：**
```bash
IMAGE_GENERATION_TIMEOUT=30000
```

**注意事项：**
- 默认超时时间由服务层决定
- 设置过短可能导致生成失败

### 管理员功能（可选）

#### REFRESH_CACHE_TOKEN

**类型：** string
**必需：** 否
**说明：** 缓存刷新和管理员操作的令牌

**用途：**
- 手动触发缓存刷新
- 管理员操作验证

**配置示例：**
```bash
REFRESH_CACHE_TOKEN=your_admin_token_here
```

**生成方式：**
```bash
openssl rand -base64 32
```

## 配置方式

### 本地开发（.dev.vars）

在项目根目录创建 `.dev.vars` 文件：

```bash
# 核心配置
APP_URL=http://localhost:3000
BETTER_AUTH_SECRET=your-secret-key-here
# TOKEN_ENCRYPTION_KEY=optional-separate-key-for-oauth-tokens
R2_PUBLIC_URL=https://pub-xxx.r2.dev

# GitHub OAuth
GITHUB_ID=your-github-oauth-app-id
GITHUB_SECRET=your-github-oauth-app-secret
GITHUB_TOKENS=ghp_your_personal_access_token

# Stripe（可选）
STRIPE_SECRET_KEY=sk_test_your_stripe_secret_key
STRIPE_WEBHOOK_SECRET=whsec_your_webhook_secret

# 图片提供商（可选，至少配置一个）
PEXELS_API_KEY=your_pexels_api_key
PIXABAY_API_KEY=your_pixabay_api_key
UNSPLASH_ACCESS_KEY=your_unsplash_access_key

# AI 服务（可选，至少配置一个）
OPENROUTER_API_KEY=your_openrouter_api_key
AI_GATEWAY_API_KEY=your_ai_gateway_api_key

# AI 配置（可选）
AI_BRIEF_MODEL=openai/gpt-4.1-mini
AI_BRIEF_PROVIDER=openrouter
IMAGE_MODEL=google/gemini-2.5-flash-image
IMAGE_GENERATION_TIMEOUT=30000

# 管理员功能（可选）
REFRESH_CACHE_TOKEN=your_admin_token
```

**注意事项：**
- `.dev.vars` 文件不应提交到代码仓库（已在 `.gitignore` 中）
- Wrangler 会自动读取 `.dev.vars` 文件

### 生产环境（Cloudflare Secrets）

使用 Wrangler CLI 设置 secrets：

```bash
# 登录 Cloudflare
wrangler login

# 设置必需变量
wrangler secret put APP_URL
wrangler secret put BETTER_AUTH_SECRET
wrangler secret put GITHUB_ID
wrangler secret put GITHUB_SECRET
wrangler secret put GITHUB_TOKENS
wrangler secret put R2_PUBLIC_URL

# 设置可选变量（根据需要）
wrangler secret put STRIPE_SECRET_KEY
wrangler secret put STRIPE_WEBHOOK_SECRET
wrangler secret put PEXELS_API_KEY
wrangler secret put OPENROUTER_API_KEY
# ... 其他变量
```

**注意事项：**
- Secrets 存储在 Cloudflare 中，不会出现在代码中
- 使用 `wrangler secret put` 时会提示输入值
- 更新 secret：再次运行 `wrangler secret put <NAME>`

### 生产环境（wrangler.jsonc vars）

对于非敏感变量，可以在 `wrangler.jsonc` 中配置：

```jsonc
{
  "vars": {
    "APP_URL": "https://gitportrait.refined-x.workers.dev",
    "AI_BRIEF_MODEL": "openai/gpt-4.1-mini",
    "AI_BRIEF_PROVIDER": "openrouter",
    "IMAGE_MODEL": "google/gemini-2.5-flash-image",
    "R2_PUBLIC_URL": "https://pub-xxx.r2.dev"
  }
}
```

**注意事项：**
- 仅用于非敏感配置
- 敏感信息（密钥、token）必须使用 `wrangler secret put`

## 配置检查清单

### 必需变量检查

- [ ] `APP_URL` 已配置
- [ ] `BETTER_AUTH_SECRET` 已配置（使用强随机密钥）
- [ ] `GITHUB_ID` 已配置
- [ ] `GITHUB_SECRET` 已配置
- [ ] `GITHUB_TOKENS` 已配置（至少一个 token）
- [ ] `R2_PUBLIC_URL` 已配置

### 功能检查

**订阅功能：**
- [ ] `STRIPE_SECRET_KEY` 已配置
- [ ] `STRIPE_WEBHOOK_SECRET` 已配置

**背景图片功能：**
- [ ] 至少配置一个图片提供商 API 密钥（`PEXELS_API_KEY` / `PIXABAY_API_KEY` / `UNSPLASH_ACCESS_KEY`）

**AI 功能：**
- [ ] 至少配置一个 AI 服务 API 密钥（`OPENROUTER_API_KEY` / `AI_GATEWAY_API_KEY`）

### 验证配置

**本地开发：**
```bash
# 启动开发服务器
yarn dev

# 检查环境变量是否加载
# 查看终端输出，确认没有环境变量缺失错误
```

**生产环境：**
```bash
# 检查 secrets
wrangler secret list

# 测试部署
wrangler deploy --dry-run
```

## 常见问题

### Q: 如何生成 BETTER_AUTH_SECRET？

```bash
openssl rand -base64 32
```

### Q: GitHub OAuth callback URL 应该是什么？

- **本地开发：** `http://localhost:8787/api/auth/callback/github`
- **生产环境：** `https://your-domain.workers.dev/api/auth/callback/github`

### Q: 如何配置多个 GitHub token？

在 `GITHUB_TOKENS` 中使用逗号分隔：

```bash
GITHUB_TOKENS=ghp_token1,ghp_token2,ghp_token3
```

系统会自动轮换使用，提高 API 限流容量。

### Q: 如何更新生产环境的 secret？

```bash
wrangler secret put <VARIABLE_NAME>
```

输入新值即可更新。

### Q: 哪些变量应该使用 secret，哪些可以使用 vars？

- **Secret（敏感信息）：** 所有密钥、token、secret
- **Vars（非敏感配置）：** URL、模型名称、超时时间等

### Q: 本地开发时如何测试不同的配置？

修改 `.dev.vars` 文件，重启开发服务器即可。

## 相关文档

- [Getting Started](./getting-started.md) - 快速开始指南
- [Development Guide](./development.md) - 开发指南
- [Deployment Guide](./deployment.md) - 部署指南
- [Backend Architecture](../architecture/backend.md) - 后端架构说明

