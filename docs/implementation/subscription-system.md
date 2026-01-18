# Subscription System Implementation

会员付费系统的完整设计文档，包含架构、数据流、配置方式和常见问题。

> **相关文档：** [Backend Architecture](../architecture/backend.md) | [Database Schema](../architecture/database-schema.md) | [API Reference](../api/api-reference.md#subscription)

## 系统架构

### 组件概览

| 组件              | 文件路径                                     | 职责                                                 |
| ----------------- | -------------------------------------------- | ---------------------------------------------------- |
| **数据库 Schema** | `src/services/db/schema.ts`                  | 定义 `subscription_plans` 和 `user_subscriptions` 表 |
| **API 路由**      | `src/api/routes/subscription.ts`             | 提供订阅相关 REST API                                |
| **服务层**        | `src/services/stripe/subscription.ts`        | Stripe 集成和业务逻辑                                |
| **前端 Hook**     | `src/client/hooks/use-subscription-plans.ts` | SWR 缓存获取计划数据                                 |
| **前端页面**      | `src/client/pages/Subscription.tsx`          | 订阅页面 UI                                          |
| **同步脚本**      | `scripts/sync-stripe-plans.ts`               | 从 Stripe 同步价格到 D1                              |
| **常量定义**      | `src/shared/constants/subscription.ts`       | 计划 ID 规范化工具                                   |

### 数据流

```
┌─────────────────────────────────────────────────────────────────────┐
│                           Stripe Dashboard                          │
│  (创建 Product 和 Price，设置 metadata.planId = "pro")              │
└────────────────────────────────┬────────────────────────────────────┘
                                 │
                                 ▼
┌─────────────────────────────────────────────────────────────────────┐
│                    sync-stripe-plans.ts                             │
│  yarn stripe:sync-plans --plan pro --interval month [--remote]      │
└────────────────────────────────┬────────────────────────────────────┘
                                 │
                                 ▼
┌─────────────────────────────────────────────────────────────────────┐
│                    Cloudflare D1 Database                           │
│  subscription_plans 表                                              │
│  ┌─────────────┬───────┬───────┬─────────────────────────────────┐  │
│  │ id          │ price │ interval │ stripe_price_id              │  │
│  ├─────────────┼───────┼──────────┼──────────────────────────────┤  │
│  │ pro_month   │ 900   │ month    │ price_1RLyWi...              │  │
│  │ pro_year    │ 3600  │ year     │ price_1RLyWi...              │  │
│  └─────────────┴───────┴──────────┴──────────────────────────────┘  │
└────────────────────────────────┬────────────────────────────────────┘
                                 │
                                 ▼
┌─────────────────────────────────────────────────────────────────────┐
│                    API: GET /api/subscription/plans                 │
│  从 D1 读取计划列表，如表为空则返回硬编码默认值                      │
└────────────────────────────────┬────────────────────────────────────┘
                                 │
                                 ▼
┌─────────────────────────────────────────────────────────────────────┐
│                    Frontend: Subscription.tsx                       │
│  使用 useSubscriptionPlans() 获取数据，显示价格                      │
│  价格单位：分 (cents)，显示时 ÷ 100                                  │
└─────────────────────────────────────────────────────────────────────┘
```

## 数据库设计

### subscription_plans 表

```sql
CREATE TABLE subscription_plans (
  id TEXT PRIMARY KEY NOT NULL,           -- 计划 ID，如 "pro_month"
  name TEXT NOT NULL,                     -- 显示名称
  description TEXT NOT NULL,              -- 描述
  price INTEGER NOT NULL,                 -- 价格（单位：分）
  currency TEXT DEFAULT 'USD' NOT NULL,   -- 货币
  interval TEXT NOT NULL,                 -- 周期：'month' 或 'year'
  features TEXT NOT NULL,                 -- 功能列表 (JSON)
  is_active INTEGER DEFAULT 1 NOT NULL,   -- 是否启用
  stripe_price_id TEXT,                   -- Stripe Price ID
  stripe_product_id TEXT,                 -- Stripe Product ID
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
```

### user_subscriptions 表

```sql
CREATE TABLE user_subscriptions (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,                  -- 用户 ID
  plan_id TEXT NOT NULL,                  -- 关联 subscription_plans.id
  status TEXT NOT NULL,                   -- 状态：active, canceled, past_due
  price_id TEXT NOT NULL,                 -- Stripe Price ID
  stripe_subscription_id TEXT,            -- Stripe Subscription ID
  stripe_customer_id TEXT,                -- Stripe Customer ID
  current_period_start INTEGER NOT NULL,  -- 当前周期开始时间 (ms)
  current_period_end INTEGER NOT NULL,    -- 当前周期结束时间 (ms)
  cancel_at INTEGER,
  canceled_at INTEGER,
  cancel_at_period_end INTEGER DEFAULT 1 NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
```

## 计划 ID 命名规范

### ID 格式

```
{base_plan}_{interval}
```

| 计划    | 周期 | ID              |
| ------- | ---- | --------------- |
| Pro     | 月度 | `pro_month`     |
| Pro     | 年度 | `pro_year`      |
| Premium | 月度 | `premium_month` |
| Premium | 年度 | `premium_year`  |

### ID 规范化函数

```typescript
// src/shared/constants/subscription.ts
export function normalizePlanId(planId: string): BasePlanId {
  const raw = String(planId || "free").toLowerCase();
  if (raw === "pro" || raw.startsWith("pro_")) return "pro";
  if (raw === "premium" || raw.startsWith("premium_")) return "premium";
  return "free";
}

export function toPlanKey(
  basePlanId: BasePlanId,
  interval: PlanInterval
): string {
  if (basePlanId === "free") return "free";
  return `${basePlanId}_${interval}`;
}
```

## 价格单位约定

**所有价格统一使用「分」(cents) 作为单位**，与 Stripe API 保持一致。

| 显示价格 | 存储值 | 说明         |
| -------- | ------ | ------------ |
| $9.00    | 900    | 月度 Pro     |
| $36.00   | 3600   | 年度 Pro     |
| $19.00   | 1900   | 月度 Premium |
| $76.00   | 7600   | 年度 Premium |

前端显示转换：

```typescript
const displayPrice = (priceInCents / 100).toFixed(0); // "9"
```

## API 端点

### GET /api/subscription/plans

获取所有可用订阅计划。

**响应示例：**

```json
{
  "success": true,
  "plans": [
    {
      "id": "pro_month",
      "name": "Pro",
      "description": "Enhanced features for developers",
      "price": 900,
      "currency": "USD",
      "interval": "month",
      "features": ["Manual data refresh (1/day)", "Share link auto-renewal", ...],
      "isActive": true,
      "stripePriceId": "price_1RLyWi...",
      "stripeProductId": "prod_SGVX..."
    }
  ]
}
```

**降级逻辑：** 如果数据库中没有计划数据，返回硬编码的默认值（已修复为正确的 cents 单位）。

### POST /api/subscription/checkout

创建 Stripe Checkout Session。

**请求：**

```json
{
  "planId": "pro",
  "isYearly": false
}
```

**响应：**

```json
{
  "success": true,
  "checkoutUrl": "https://checkout.stripe.com/..."
}
```

### GET /api/subscription/status

获取当前用户的订阅状态（需要认证）。

### POST /api/subscription/cancel

取消当前订阅（需要认证）。

## Stripe 配置

### 1. 在 Stripe Dashboard 创建产品

1. 登录 [Stripe Dashboard](https://dashboard.stripe.com)
2. 进入 Products → Add product
3. 创建 "Pro" 产品，设置两个价格：
   - Monthly: $9.00/month
   - Yearly: $36.00/year
4. **重要**：在 Price 的 metadata 中添加 `planId = pro`

### 2. 同步到本地 D1

```bash
# 同步月度计划
yarn stripe:sync-plans --plan pro --interval month

# 同步年度计划
yarn stripe:sync-plans --plan pro --interval year
```

### 3. 同步到远程 D1

```bash
# 添加 --remote 标志
yarn stripe:sync-plans --plan pro --interval month --remote
yarn stripe:sync-plans --plan pro --interval year --remote
```

### 4. 验证同步结果

```bash
# 本地
npx wrangler d1 execute github-card-db --local \
  --command "SELECT id, price, interval FROM subscription_plans;"

# 远程
npx wrangler d1 execute github-card-db --remote \
  --command "SELECT id, price, interval FROM subscription_plans;"
```

## 环境变量

```bash
# .dev.vars
STRIPE_SECRET_KEY=sk_test_xxx          # Stripe 密钥
STRIPE_WEBHOOK_SECRET=whsec_xxx        # Webhook 签名密钥
```

## Webhook 处理

Stripe Webhook 事件在 `src/api/routes/stripe.ts` 中处理：

| 事件                            | 处理逻辑              |
| ------------------------------- | --------------------- |
| `checkout.session.completed`    | 创建/更新用户订阅记录 |
| `customer.subscription.updated` | 更新订阅状态和周期    |
| `customer.subscription.deleted` | 标记订阅为已取消      |

## 常见问题

### Q: 本地开发价格显示 $0

**原因**：本地 D1 数据库中 `subscription_plans` 表为空，使用了默认值。

**解决**：运行同步脚本初始化数据：

```bash
yarn stripe:sync-plans --plan pro --interval month
yarn stripe:sync-plans --plan pro --interval year
```

### Q: 前端找不到对应的计划

**原因**：计划 ID 格式不匹配。确保数据库中使用 `pro_month`、`pro_year` 格式。

**检查**：

```bash
npx wrangler d1 execute github-card-db --local \
  --command "SELECT id, interval FROM subscription_plans;"
```

### Q: Checkout 失败提示 "Stripe price is not configured"

**原因**：`subscription_plans` 表中对应计划的 `stripe_price_id` 为空。

**解决**：重新运行同步脚本更新 Stripe Price ID。

### Q: Webhook 没有更新订阅状态

**检查清单**：

1. `STRIPE_WEBHOOK_SECRET` 配置是否正确
2. Webhook endpoint 是否已在 Stripe Dashboard 配置
3. 查看 Wrangler 日志确认 webhook 请求是否到达

## 维护清单

- [ ] Stripe 价格变更后，运行 `yarn stripe:sync-plans` 同步
- [ ] 添加新计划时，更新 `normalizePlanId` 函数
- [ ] 新环境部署后，执行数据库迁移和计划同步
- [ ] 定期检查 Stripe Webhook 日志确保事件正常处理
