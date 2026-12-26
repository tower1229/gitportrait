# GitPortrait 项目工程宪法

本仓库以顶级开源项目为持续质量标杆。

## 1. 收尾强制门禁

- 每次功能开发、重构、依赖调整或缺陷修复完成，在向用户汇报“已完成”、提交或发布前，**必须启用全局 Skill `$oss-release-review`**，以 `gate-and-fix` 模式验收。阅读实际 diff 与上下文，核对实现、测试和文档。本次改动引入的 P0 必须修复、补回归并复验，仍有阻断项时不得交付。
- 用户主动要求评审代码、PR 或仓库质量时，以 `audit-only` 模式只读审查。对已提交的改动传入 `--base <ref>`，使用真实比较基准。只读结果不能代替收尾门禁。
- 项目规则、保护路径、质量门禁和 D1 本地迁移冒烟测试统一维护在 [.agents/oss-release-review.json](.agents/oss-release-review.json)。从仓库根目录显式传入该配置。全局 Skill 或配置缺失、必需检查未执行时，先恢复并复验，不得按通用默认值判定通过。

常规改动使用 L2，按实际加载的全局 Skill 目录定位脚本。以下命令适用于默认共享安装位置。

```sh
node "$HOME/.agents/skills/oss-release-review/scripts/audit.mjs" --mode gate-and-fix --profile .agents/oss-release-review.json
```

- L1 仅限局部小修、单测、文案或样式微调，追加 `--quick`，保留类型检查、零警告 lint 和全量测试。
- L2 还须通过生产构建。L3 用于公开发布、大版本、全仓体检、Schema 或迁移变更，追加 `--all-files --with-custom`，在全新隔离的本地 D1 库重放全部迁移。只读评审按需使用 `--all-files`，不得执行自定义命令。

## 2. 本项目不可突破红线

1. **禁止凭假设改底层链路**：涉及 `better-auth`、`drizzle-orm`、Cloudflare Workers / D1 / KV / R2 关键行为时，先查阅 `node_modules` 源码或实测确认；遇冲突或阻塞立即暂停并向用户澄清。
2. **保护历史迁移与本地配置**：禁止修改、删除或重编号 `drizzle/migrations/` 下的历史迁移；禁止将个人 `wrangler.jsonc`、`.dev.vars`、`.env` 纳入 Git；新增 schema 变更同步更新 `drizzle/bootstrap.sql` 并跑通 `--with-custom`。
3. **严守最小权限与接口边界**：GitHub OAuth 默认不申请 `repo`（增量授权走 `linkSocial`）；`GET` 路由禁止写库副作用；500 错误对外脱敏；所有触发上游 GitHub / AI 的路由必须具备限流或前置本人校验。
4. **保持极简栈与统一标识**：前端坚持纯中文 + 手写暗房电影 CSS（`@layer base` reset + `.gp-*`），禁止重新引入 Tailwind CSS、PostCSS 或 `i18next`；仓库标识统一为 `tower1229/gitportrait`，源码/脚本/CI/示例配置零个人域名与邮箱硬编码。
5. **保持克制门面与视觉同步**：对外 README/文案禁用 AI 套话与内部代号；可见 UI/品牌改版同步评估 `docs/assets/` 实拍展示图时效性。
