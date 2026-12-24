# 安全策略 / Security Policy

## 支持的版本

当前仅对 `main` 分支的最新版本提供安全修复与维护。

## 报告安全漏洞

如果您在 GitPortrait 中发现安全漏洞（例如鉴权绕过、Token 泄露、XSS/SSRF、R2/D1 越权访问等），**请勿通过公开的 GitHub Issue 披露**。

请优先通过以下任一私密渠道联系维护者：

1. **GitHub Security Advisories（推荐）**：在仓库页面的 **Security → Advisories → Report a vulnerability** 提交私密漏洞报告。
2. **邮件联系**：发送漏洞详情至维护者邮箱（`tower1229@gmail.com`），邮件主题请注明 `[Security] GitPortrait`。

报告中请尽量包含：

- 漏洞类型、受影响的文件/接口路径
- 最小可复现步骤或 PoC
- 潜在影响评估及（如有）修复建议

## 响应预期

- 维护者通常会在 **72 小时内** 确认收到报告并评估严重程度。
- 在修复发布前，请与维护者协调披露时间（Coordinated Vulnerability Disclosure）。

## 已知安全设计边界

- **OAuth 最小权限与增量授权**：登录默认仅请求公开身份信息（`read:user`、`user:email`），仅在用户主动开启私有仓库贡献统计时增量申请 `repo` 权限。
- **Token 静态加密**：GitHub OAuth Token 存入 D1 前使用 Web Crypto AES-GCM 加密（支持独立 `TOKEN_ENCRYPTION_KEY` 与 HKDF v2 密钥派生）。
- **管理接口 Fail-Closed**：`/api/wallpapers/admin/*` 与 `/api/ai/portrait/admin` 的敏感操作要求配置 `REFRESH_CACHE_TOKEN` 并使用恒定时间比对，未配置时默认拒绝（`503`）。
- **配额与熔断保护**：全站 AI 文本与肖像生成受 UTC 日配额、单人上限与环境变量熔断保护。
