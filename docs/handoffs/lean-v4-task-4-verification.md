# GitPortrait Lean v4 · Task 4 本地验收

2026-12-22 在 `feat-lean-v4` 上按[任务书](./lean-v4-codex-tasks.md)第 4 项验收。基线为 `4655b5c66207484bcc4689d7a34f9a64ee56dceb`，包含此前尚未提交的任务成果。本次未提交、推送或部署。

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck` | `tsc --noEmit` 退出码 0 |
| 核心 Vitest | 8 个文件、81 项通过，含 Soul 16、分析器 15、GraphQL 12、防滥用 17、设置 9、个人页接口 4、肖像额度 7、i18n 1 |
| `npm test` | 79 个文件、929 项通过、0 失败，4 项真实模型计时测试按默认配置跳过，已包含核心测试 |
| `npm run build` | 客户端与 Worker 分别转换 3,346 和 2,615 个模块，均成功。Browserslist 数据过期和生成 CSS 的 `@property --radialprogress` 有警告 |
| 补充检查 | `git diff --check` 通过。对 98 个改动后的 TS/TSX 文件运行 ESLint，仍有 39 条诊断。逐文件按规则和首行消息与 HEAD 对照，未发现新增诊断 |

## 实测行为

- 拦截实际组装的模型请求，与任务书逐字比对两条消息。系统提示词为 2,712 个字符、6,680 个 UTF-8 字节，SHA-256 为 `cfabbd818ed0587271464d93010c22bd939900079d402da08205c7096e15e94e`。用户提示词后为两个换行和缩进 2 格的证据 JSON。
- 即使请求指定 `en`，侧写与锁也只访问 `soul_v5:zh:octocat`、`soul_lock_v5:zh:octocat`。旧键自然过期。旧 GitHub 数据缓存沿用 `profile_v4`，读取时重建中文指标，不增加上游请求。设置读取固定返回 `zh`，保存会写入 `zh`，显式传入其他语言会返回 400。
- 在本地 Miniflare 中运行构建后的 Worker，使用隔离的 KV、D1 与静态 HTML。英文浏览器请求 `/p/OctoCat?locale=en` 时，冷启动、仅公开档案、命中中文侧写三种状态的标题、OG、Twitter 描述和图片均符合预期。旧版键和英文键未被清除。无肖像或头像时使用现有站点标志。
- 用 Chromium 在 1,440 和 375 像素宽度下访问客户端构建产物，浏览器语言设为 `en-US` 并预置旧英文偏好。首页、账户弹窗、个人页、指标选择、深度档案、额度用尽、流式解读、关于页、条款、认证错误、9 种旧分享模板及无效和过期链接通过检查。文档语言保持 `zh-CN`，未发出语言设置写请求。两种宽度的海报均导出为 1,800 × 1,938 像素 PNG，文件内容相同。旧 GitHub 模板在手机上保留原有的中文宽度提示。
- 浏览器与 Worker 验证使用合成数据，未访问真实账户、模型或生产资源。保留品牌、GitHub 原始数据和既有分享内容，未改动历史数据库记录。旧 GitHub 分享模板原有的虚构仓库、成就数字改用已有仓库和协作统计。关于页按现行评分标准补齐等级，评分算法未改。

## 复核版本

按 [Task 3 的验收输入计算方法](./lean-v4-task-3-verification.md)汇总当前工作区的源码、测试、静态资源、依赖清单与构建配置，SHA-256 为 `4ac3c6540f6f01deeb2e126c62efcbfa1f8d4ea5a1fdb3c79816e61791d67f9b`。Worker 入口 `dist/worker/index.js` 的 SHA-256 为 `dbebb2793b852980570f059d958f2cf51b6f1b7053e4f86f6760c7bb260979ee`。

```sh
npm run typecheck
npm test -- \
  src/__tests__/services/github/profile-analyzer.test.ts \
  src/__tests__/services/github/graphql-profile-fetcher.test.ts \
  src/__tests__/services/anti-abuse/guardrails.test.ts \
  src/__tests__/services/soul/soul-service.test.ts \
  src/__tests__/api/routes/settings-private-access-route.test.ts \
  src/__tests__/api/routes/profile-locale-route.test.ts \
  src/__tests__/services/portrait/free-portrait-quota.test.ts \
  src/__tests__/client/lib/i18n.test.ts
npm test
npm run build
git diff --check
```
