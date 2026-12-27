# 参与贡献 / Contributing to GitPortrait

欢迎为 GitPortrait 提交 Issue、Pull Request 或文档改进！

## 开发环境要求

- Node.js `>=22.12.0`（推荐 Node `24`，参见 `.nvmrc`）
- npm

## 快速开始

```bash
git clone https://github.com/tower1229/gitportrait.git
cd gitportrait
npm install
cp .env.example .dev.vars
```

按需在 `.dev.vars` 中填写本地环境变量（纯浏览公开档案与海报仅需 `GITHUB_TOKENS`），然后初始化本地 D1 数据库并启动开发服务：

```bash
npm run db:push
npm run build && npm run dev
```

## 提交前检查

提交 Pull Request 前请确保本地通过与 CI 一致的全部检查：

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

## 重要约束

- **数据库迁移冻结**：`drizzle/migrations/` 中的历史迁移文件已应用于生产 D1，**禁止修改、删除或重编号任何历史迁移文件**。修改 Schema 后执行 `npm run db:generate -- --name <name>`，核对生成的增量 SQL，同步更新 `drizzle/bootstrap.sql`。一并提交新 SQL 和 `drizzle/generation/meta/` 下的快照、日志。直接运行 `drizzle-kit generate` 会跳过编号校验和 SQL 归档。
- **配置与密钥**：切勿提交 `.dev.vars`、`.env` 或任何真实 API Key / Token / 个人 Cloudflare 资源 ID；自托管配置变更请同步更新 `wrangler.example.jsonc` 和 `.env.example`。
- **界面语言**：当前前端 UI 统一为简洁中文，无需引入多语言框架；开源门面文档同时维护 `README.md`（中文）与 `README.en.md`（英文）。
- **代码风格**：保持 TypeScript 严格类型检查与 ESLint 0 error / 0 warning；变更尽量聚焦单一主题。

## Pull Request 流程

1. Fork 仓库并基于 `main` 创建特性或修复分支（如 `fix/xxx`、`feat/xxx`）。
2. 为核心逻辑与 Bug 修复补充或更新对应的 Vitest 单元测试。
3. 使用清晰的提交信息，并在 PR 模板中说明变更动机、影响范围与验证方式。
4. 确保 GitHub Actions CI 全部通过。

## 行为准则

所有参与者在 Issue、PR 与讨论中均需遵守 [行为准则](CODE_OF_CONDUCT.md)。
