# Stripe 开发环境支付联调指南

> 历史联调记录。Lean v4 已下线此流程，以下配置、脚本和路由仅供查阅。当前部署请参考[部署指南](deployment.md)。

## 目录

1. [Stripe 测试环境概述](#stripe-测试环境概述)
2. [前置准备](#前置准备)
3. [创建产品和价格](#创建产品和价格)
4. [同步价格到本地数据库](#同步价格到本地数据库)
5. [配置 Webhook（本地开发）](#配置-webhook本地开发)
6. [使用 Stripe CLI 转发 Webhook](#使用-stripe-cli-转发-webhook)
7. [测试支付流程](#测试支付流程)
8. [测试卡号说明](#测试卡号说明)
9. [常见问题排查](#常见问题排查)

## Stripe 测试环境概述

Stripe 提供了完整的测试环境支持：

### 测试模式特性

- **测试密钥**：使用 `sk_test_` 和 `pk_test_` 开头的密钥
- **测试卡号**：提供多种测试卡号模拟不同支付场景
- **真实 API**：与生产环境相同的 API，但不会产生真实费用
- **Webhook 测试**：支持通过 Stripe CLI 转发到本地，或使用 Dashboard 手动触发

### 官方测试工具

1. **Stripe Dashboard**：管理产品、价格、查看事件日志
2. **Stripe CLI**：转发 webhook 到本地开发环境（推荐）
3. **测试卡号**：模拟各种支付场景

## 前置准备

### 1. 确认测试密钥已配置

检查 `.dev.vars` 文件，确保已有测试密钥：

```bash
# .dev.vars
STRIPE_SECRET_KEY=sk_test_xxx          # 测试密钥（以 sk_test_ 开头）
STRIPE_WEBHOOK_SECRET=whsec_xxx        # Webhook 密钥（使用 CLI 时会自动生成）
```

**获取测试密钥**：

1. 登录 [Stripe Dashboard](https://dashboard.stripe.com/test/apikeys)
2. 确保处于 **Test mode**（右上角开关）
3. 复制 **Secret key**（`sk_test_...`）

### 2. 安装 Stripe CLI（推荐）

Stripe CLI 是本地开发测试 webhook 的最佳工具：

```bash
# macOS
brew install stripe/stripe-cli/stripe

# Windows (使用 Scoop)
scoop bucket add stripe https://github.com/stripe/scoop-stripe-cli.git
scoop install stripe

# 或下载二进制文件
# https://github.com/stripe/stripe-cli/releases
```

**验证安装**：

```bash
stripe --version
```

**登录 Stripe CLI**：

```bash
stripe login
```

这会打开浏览器，授权 CLI 访问你的 Stripe 账户。

## 创建产品和价格

### 1. 在 Stripe Dashboard 创建产品

1. 登录 [Stripe Dashboard](https://dashboard.stripe.com/test/products)
2. 进入 **Products** → **Add product**
3. 创建 "Pro" 产品：
   - **Name**: Pro
   - **Description**: Enhanced features for developers

### 2. 添加价格（Monthly 和 Yearly）

为产品添加两个价格：

**月度价格**：

- **Pricing model**: Standard pricing
- **Price**: $9.00 USD
- **Billing period**: Monthly
- **Metadata**（重要）：
  - Key: `planId`
  - Value: `pro`

**年度价格**：

- **Pricing model**: Standard pricing
- **Price**: $36.00 USD
- **Billing period**: Yearly
- **Metadata**（重要）：
  - Key: `planId`
  - Value: `pro`

> **注意**：Metadata 中的 `planId` 是同步脚本识别价格的关键，必须正确设置。

## 同步价格到本地数据库

使用项目提供的同步脚本将 Stripe 价格同步到本地 D1 数据库：

```bash
# 同步月度计划
yarn stripe:sync-plans --plan pro --interval month

# 同步年度计划
yarn stripe:sync-plans --plan pro --interval year
```

**验证同步结果**：

```bash
npx wrangler d1 execute github-card-db --local \
  --command "SELECT id, name, price, interval, stripe_price_id FROM subscription_plans;"
```

应该看到类似输出：

```
id          name  price  interval  stripe_price_id
----------  ----  -----  --------  ------------------------
pro_month   Pro   900    month     price_1RLyWi...
pro_year    Pro   3600   year      price_1RLyWi...
```

## 配置 Webhook（本地开发）

### 方式 1：使用 Stripe CLI（推荐）

Stripe CLI 可以自动将 webhook 事件转发到本地开发服务器，无需在 Dashboard 配置。

#### 启动 Webhook 转发

```bash
# 转发到本地 API 服务器（默认端口 8787）
stripe listen --forward-to localhost:8787/api/stripe/webhook
```

**输出示例**：

```
> Ready! Your webhook signing secret is whsec_xxxxx (^C to quit)
```

**重要**：复制输出的 `whsec_xxxxx`，这是 CLI 生成的 webhook 签名密钥。

#### 更新 .dev.vars

将 CLI 生成的 webhook secret 添加到 `.dev.vars`：

```bash
STRIPE_WEBHOOK_SECRET=whsec_xxxxx  # 从 stripe listen 命令输出复制
```

#### 保持 CLI 运行

- 保持 `stripe listen` 命令在终端运行
- 所有 Stripe 事件都会自动转发到本地
- 按 `Ctrl+C` 停止转发

### 方式 2：使用 Dashboard（需要公网地址）

如果你使用 Cloudflare Tunnel 或其他工具暴露本地服务到公网：

1. 登录 [Stripe Dashboard](https://dashboard.stripe.com/test/webhooks)
2. 点击 **Add endpoint**
3. 设置：
   - **Endpoint URL**: `https://your-tunnel-url.ngrok.io/api/stripe/webhook`
   - **Events to send**: 选择以下事件
     - `checkout.session.completed`
     - `customer.subscription.updated`
     - `customer.subscription.deleted`
4. 复制 **Signing secret**（`whsec_...`）到 `.dev.vars`

> **注意**：对于本地开发，推荐使用方式 1（Stripe CLI），更简单且不需要公网地址。

## 使用 Stripe CLI 转发 Webhook

### 完整流程

1. **启动开发服务器**（一个终端）：

```bash
yarn dev
```

2. **启动 Stripe CLI 转发**（另一个终端）：

```bash
stripe listen --forward-to localhost:8787/api/stripe/webhook
```

3. **触发测试事件**（可选）：

```bash
# 触发测试 checkout.session.completed 事件
stripe trigger checkout.session.completed
```

### 查看事件日志

Stripe CLI 会实时显示转发的事件：

```
2024-01-15 10:23:45  --> checkout.session.completed [evt_xxxxx]
2024-01-15 10:23:45  <-- [200] POST http://localhost:8787/api/stripe/webhook [evt_xxxxx]
```

### 常用 CLI 命令

```bash
# 查看所有事件类型
stripe events list

# 触发特定事件（测试用）
stripe trigger checkout.session.completed
stripe trigger customer.subscription.updated
stripe trigger customer.subscription.deleted

# 查看特定事件详情
stripe events retrieve evt_xxxxx

# 重放事件（重新发送到本地）
stripe events resend evt_xxxxx
```

## 测试支付流程

### 1. 启动完整开发环境

```bash
# 终端 1: 启动应用
yarn dev

# 终端 2: 启动 Stripe CLI webhook 转发
stripe listen --forward-to localhost:8787/api/stripe/webhook
```

### 2. 访问订阅页面

打开浏览器访问：`http://localhost:3000/subscription`

### 3. 选择计划并创建 Checkout

1. 选择一个订阅计划（Monthly 或 Yearly）
2. 点击 "Subscribe" 按钮
3. 系统会创建 Stripe Checkout Session
4. 自动跳转到 Stripe Checkout 页面

### 4. 使用测试卡号支付

在 Stripe Checkout 页面，使用以下测试卡号：

#### 成功支付测试卡

| 卡号                  | 品牌             | 场景     |
| --------------------- | ---------------- | -------- |
| `4242 4242 4242 4242` | Visa             | 支付成功 |
| `5555 5555 5555 4444` | Mastercard       | 支付成功 |
| `3782 822463 10005`   | American Express | 支付成功 |

**其他字段**：

- **Expiry**: 任意未来日期（如 `12/34`）
- **CVC**: 任意 3 位数字（如 `123`）
- **ZIP**: 任意 5 位数字（如 `12345`）

#### 支付失败测试卡

| 卡号                  | 场景     |
| --------------------- | -------- |
| `4000 0000 0000 0002` | 卡被拒绝 |
| `4000 0000 0000 9995` | 资金不足 |
| `4000 0000 0000 0069` | 过期卡   |

> **完整测试卡列表**：https://stripe.com/docs/testing#cards

### 5. 验证支付流程

#### 检查 Checkout 完成

1. 支付成功后，会重定向到 `success_url`
2. 检查浏览器 URL 是否包含 `session_id`
3. 检查 Stripe CLI 终端是否显示 `checkout.session.completed` 事件

#### 检查数据库更新

```bash
# 查看用户订阅记录
npx wrangler d1 execute github-card-db --local \
  --command "SELECT user_id, plan_id, status, stripe_subscription_id, stripe_customer_id FROM user_subscriptions;"
```

应该看到新创建的订阅记录，`status` 为 `active`。

#### 检查应用日志

查看开发服务器的控制台输出，应该看到：

```
Processing Stripe event: checkout.session.completed
```

## 测试卡号说明

### 常用测试卡号

| 卡号                  | 场景         | 说明                 |
| --------------------- | ------------ | -------------------- |
| `4242 4242 4242 4242` | ✅ 成功      | Visa，最常用的测试卡 |
| `5555 5555 5555 4444` | ✅ 成功      | Mastercard           |
| `4000 0000 0000 0002` | ❌ 拒绝      | 通用拒绝             |
| `4000 0000 0000 9995` | ❌ 失败      | 资金不足             |
| `4000 0025 0000 3155` | ⚠️ 3D Secure | 需要身份验证         |

### 测试不同场景

#### 测试订阅周期

- 使用成功测试卡支付后，订阅会立即激活
- 在测试模式中，订阅周期会按正常时间计算（但不会产生真实费用）

#### 测试 Webhook 事件

使用 Stripe CLI 手动触发事件：

```bash
# 触发订阅更新事件
stripe trigger customer.subscription.updated

# 触发订阅取消事件
stripe trigger customer.subscription.deleted
```

## 常见问题排查

### 1. Webhook 签名验证失败

**错误信息**：

```
Webhook signature verification failed
```

**原因**：`.dev.vars` 中的 `STRIPE_WEBHOOK_SECRET` 与 Stripe CLI 生成的不匹配。

**解决**：

1. 重新运行 `stripe listen`，复制新的 `whsec_xxxxx`
2. 更新 `.dev.vars` 中的 `STRIPE_WEBHOOK_SECRET`
3. 重启开发服务器

### 2. 价格未同步

**症状**：前端显示价格为 $0 或找不到计划。

**检查**：

```bash
# 查看本地数据库中的计划
npx wrangler d1 execute github-card-db --local \
  --command "SELECT * FROM subscription_plans;"
```

**解决**：

1. 确保 Stripe Dashboard 中产品的 Price metadata 设置了 `planId = pro`
2. 重新运行同步脚本：
   ```bash
   yarn stripe:sync-plans --plan pro --interval month
   yarn stripe:sync-plans --plan pro --interval year
   ```

### 3. Checkout Session 创建失败

**错误信息**：

```
Stripe price is not configured
```

**原因**：数据库中的 `stripe_price_id` 为空或无效。

**解决**：

1. 检查 Stripe Dashboard 中的 Price ID
2. 重新同步价格到数据库
3. 验证数据库中的 `stripe_price_id` 字段

### 4. Webhook 事件未到达

**症状**：支付成功，但数据库未更新。

**检查清单**：

- ✅ Stripe CLI 是否正在运行？
- ✅ `stripe listen` 的输出是否显示事件转发？
- ✅ `.dev.vars` 中的 `STRIPE_WEBHOOK_SECRET` 是否正确？
- ✅ API 路由 `/api/stripe/webhook` 是否正常工作？

**调试**：

```bash
# 查看 Stripe CLI 日志
# 应该看到事件转发记录

# 手动触发测试事件
stripe trigger checkout.session.completed
```

### 5. 测试卡支付被拒绝

**原因**：可能使用了错误的卡号或字段格式不正确。

**解决**：

- 使用推荐的测试卡号：`4242 4242 4242 4242`
- 确保日期格式正确：`MM/YY`（如 `12/34`）
- CVC 使用 3 位数字（Amex 使用 4 位）

## 下一步

完成本地测试后：

1. **生产环境部署**：

   - 使用生产密钥（`sk_live_...`）
   - 在 Stripe Dashboard 配置生产环境 Webhook
   - 同步价格到生产数据库

2. **监控和日志**：

   - 在 Stripe Dashboard 查看事件日志
   - 监控 Webhook 成功率
   - 设置错误告警

3. **测试覆盖**：
   - 测试订阅升级/降级
   - 测试订阅取消
   - 测试支付失败场景
   - 测试退款流程

## 参考资源

- [Stripe 测试文档](https://stripe.com/docs/testing)
- [Stripe CLI 文档](https://stripe.com/docs/stripe-cli)
- [Stripe Webhook 指南](https://stripe.com/docs/webhooks)
- [测试卡号列表](https://stripe.com/docs/testing#cards)
