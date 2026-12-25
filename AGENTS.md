# GitPortrait 项目工程宪法

本仓库以顶级开源项目为持续质量标杆。

## 1. 收尾强制门禁

- 每次功能开发、重构、依赖调整或缺陷修复完成，在向用户汇报“已完成”、提交或发布前，**必须激活 [oss-release-review](.agents/skills/oss-release-review/SKILL.md)**，以 `gate-and-fix` 模式按改动规模选择对应深度（`L1` / `L2` / `L3`）执行审查。
- 当用户主动要求评审代码、PR 或仓库质量时，以 `audit-only` 只读模式执行同一 Skill。
- 本项目的静态约束、保护路径与 D1 迁移冒烟测试统一声明于 [.agents/skills/oss-release-review/profile.json](.agents/skills/oss-release-review/profile.json)，不要在多处重复维护。

## 2. 本项目不可突破红线

1. **禁止凭假设改底层链路**：涉及 `better-auth`、`drizzle-orm`、Cloudflare Workers / D1 / KV / R2 关键行为时，先查阅 `node_modules` 源码或实测确认；遇冲突或阻塞立即暂停并向用户澄清。
2. **保护历史迁移与本地配置**：禁止修改、删除或重编号 `drizzle/migrations/` 下的历史迁移；禁止将个人 `wrangler.jsonc`、`.dev.vars`、`.env` 纳入 Git；新增 schema 变更同步更新 `drizzle/bootstrap.sql` 并跑通 `--with-custom`。
3. **严守最小权限与接口边界**：GitHub OAuth 默认不申请 `repo`（增量授权走 `linkSocial`）；`GET` 路由禁止写库副作用；500 错误对外脱敏；所有触发上游 GitHub / AI 的路由必须具备限流或前置本人校验。
4. **保持极简栈与统一标识**：前端坚持纯中文 + 手写暗房电影 CSS（`@layer base` reset + `.gp-*`），禁止重新引入 Tailwind CSS、PostCSS 或 `i18next`；仓库标识统一为 `tower1229/gitportrait`，源码/脚本/CI/示例配置零个人域名与邮箱硬编码。
5. **保持克制门面与视觉同步**：对外 README/文案禁用 AI 套话与内部代号；可见 UI/品牌改版同步评估 `docs/assets/` 实拍展示图时效性。
