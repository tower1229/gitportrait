# GitPortrait Lean v4 · Task 3 本地验收

2026-12-21 在 `feat-lean-v4` 工作区验收。起点为 `4655b5c66207484bcc4689d7a34f9a64ee56dceb`，已有未提交的 Task 1 和 Task 2 成果。本次改动尚未提交、推送或部署。任务依据为[Lean v4 任务书](./lean-v4-codex-tasks.md)中的 Task 3。

## 结论

| 检查 | 实测结果 |
| --- | --- |
| 源码及依赖 | `src/` 除 `src/services/db/schema.ts` 外无支付 SDK、订阅或付费锁活跃引用。历史 schema 仅命中 4 个字段映射和 1 行注释 |
| TypeScript | `./node_modules/.bin/tsc --noEmit` 退出码 0 |
| 指定测试 | 5 个文件，56 项通过。profile analyzer 10、GraphQL 11、guardrails 17、soul 10、settings 8 |
| 全量 Vitest | 77 个文件通过，921 项通过、0 失败、4 项按原配置跳过。指定测试已包含在内 |
| 客户端 | `./node_modules/.bin/vite build` 通过，转换 3,347 个模块。构建后的 JS、HTML 和 CSS 未检出付费引导 |
| Worker | `./node_modules/.bin/vite build --mode worker` 通过，转换 2,613 个模块。唯一输出块实际包含 767 个模块，支付 SDK 命中 0。外部导入只有 `node:buffer`、`fs/promises`、`path` |
| 数据库 | `git diff HEAD -- drizzle/migrations src/services/db/schema.ts` 为空，目录无新增迁移。62 份 SQL 在开启旧式双引号兼容的内存 SQLite 上顺序回放成功，完整性检查通过 |
| 补充检查 | `git diff --check` 通过。48 个本次修改或新增的 TS/TSX 文件中，10 个仍有 118 条 ESLint 诊断。按规则、源码行和消息与 HEAD 对照，没有新增诊断 |

## 实际行为

- 设置保留语言、榜单、私仓授权状态和刷新信息，移除 `plan` 和旧的额度展示接口。模拟登录后验证 GET、PUT、持久化读回及首次默认值，未登录返回 401，非法语言返回 400。切换私仓会删除 `profile_v4:pub:octocat` 和 `profile_v4:priv:octocat` 两个测试键。
- GitHub 手动刷新对所有登录账号执行相同的 24 小时限制。限频返回 429，失败或普通读取不扣次数。历史分享列表保留临期链接的原到期时间并过滤已过期链接。设置、列表与 R2 联测共执行 36 条应用 SQL，没有查询商业化表。
- 公开的 `GET /api/ai/portrait/view/:id` 支持 R2 键和历史 URL，返回图像内容、正确的 MIME 类型与 1 小时缓存头。缺图返回 404，缺桶返回 503。保留现有图片清理脚本使用的管理入口。旧的生成、删除和额度展示接口返回 404。
- v4 生图走 `/api/profile/:username/portrait` 下的状态和生成接口，覆盖本人身份、个人 2 次和全站每日默认 40 张的边界。旧分阶段任务保留原有每月 30 次的计数和失败返还语义，周期改为 UTC 自然月。两类计数互不影响。旧任务路由未挂载，旧计数器与生成管线都没有进入 Worker 输出。
- 编译后的 Worker 对已下线的支付、订阅和旧额度接口返回 JSON 404。浏览器用本机构建产物、模拟未登录会话检查首页、About 和两种语言的服务条款，未见付费引导。About 主按钮和旧 `/subscription` 地址均回到首页。临时预览服务已停止。
- 用空库中的合成数据请求实际 Worker，正常历史分享能读出已完成分析和 R2 代理地址。未完成、作者不匹配、JSON 损坏的分析不展示，图片仍可读。共执行 30 条只读 SQL，无外部请求，无模型密钥。
- 初始全量测试有 8 项失败。修复了分析端在缺少 participation 时无法回退到 commitActivity 的问题，并补齐采集完整度测试的有效样本与缺失反例。采集端仍严格要求 participation。原有仅检查升级引导和付费锁的测试随功能移除，保留了重试、并发、扣减和返还测试。

## 范围和限制

- 使用现有 Node 24.22.3、npm 11.19.1、Vite 7.3.1 和 Vitest 4.0.17。离线 npm 缓存缺少无关的可选包，按依赖关系精确裁剪锁文件和本地安装。对比 HEAD 确认只移除两个 SDK 与 19 个专属间接依赖，其余 784 个包节点未变，剩余依赖没有指向被删除节点。`npm ls` 仍报告此前已存在的额外包 `@emnapi/runtime@1.10.0`，已保留。
- 客户端构建保留 Browserslist 数据过期和 daisyUI `@property --radialprogress` 优化提示。4 个跳过项均来自 `gaze-reasoning-timing.integration.test.ts`，默认禁用真实 DeepSeek 计时调用。未接入真实 GitHub OAuth、模型、远端 D1、KV 或 R2。
- 数据库映射、迁移、历史设计与测试记录保留。旧联调指南和实现设计已标为历史资料。未更改本机私有环境变量和线上密钥。

## 复核

- 验收输入 SHA-256 为 `e264ce5d045f7974c5f8b070b3d5b919a0dad220e5599ffa7000bc48fda74625`，包含未提交源码和测试，计算方法见下。
- `dist/client/index.html` 的 SHA-256 为 `84b505cae3dee6bcf3d88533525ce605acd3f47a0589128913b84f14fd39e259`。
- `dist/worker/index.js` 共 1,385,159 字节，SHA-256 为 `845aaf3c7d4063536ad2cb8a53f6b4cedc0fbdba675318ca6e019d096c96ee63`。

```sh
git diff --check
git diff --exit-code HEAD -- drizzle/migrations src/services/db/schema.ts
grep -rinE 'stripe|ProFeatureLock|/subscription' src
rg -ni 'stripe|ProFeatureLock|/subscription|pro-status|\bisPro\b|订阅|付费' src -g '!**/schema.ts'
./node_modules/.bin/tsc --noEmit
./node_modules/.bin/vitest run \
  src/__tests__/services/github/profile-analyzer.test.ts \
  src/__tests__/services/github/graphql-profile-fetcher.test.ts \
  src/__tests__/services/anti-abuse/guardrails.test.ts \
  src/__tests__/services/soul/soul-service.test.ts \
  src/__tests__/api/routes/settings-private-access-route.test.ts
./node_modules/.bin/vitest run
./node_modules/.bin/vite build
./node_modules/.bin/vite build --mode worker
```

第二条检索命令应无匹配，退出码为 1。完整 Worker 模块表来自同配置的内存构建，已与磁盘输出逐字节比对。Worker 中仍可检索到历史表的四个字段名及对应的 SQL 列名。

<details>
<summary>复核 Worker 输出模块与文件哈希</summary>

```sh
node --input-type=module <<'NODE'
import fs from "node:fs";
import {build} from "vite";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
const result=await build({mode:"worker",logLevel:"error",build:{write:false}});
const chunks=[result].flat().flatMap(r=>r.output).filter(f=>f.type==="chunk");
const modules=new Set(chunks.flatMap(c=>Object.keys(c.modules)));
const imports=chunks.flatMap(c=>[...c.imports,...c.dynamicImports]);
const forbidden=[...modules,...imports].filter(id=>/stripe|use-subscription|pro-status|ProFeatureLock|\/subscription\b/i.test(id));
assert.deepEqual(forbidden,[]);
const unused=[...modules].filter(x=> /\/src\/services\/(staged-job-quota|ai-analysis\/(analysis-service|analysis-quota-service|pipeline\/.*)|portrait\/(image-service|quota-service))\.ts$/.test(x));
assert.deepEqual(unused,[]);
assert.ok([...modules].some(id=>id.endsWith('/src/services/ai-analysis/analysis-detail.ts')));
assert.ok(modules.size>0);
assert.ok([...modules].some(id=>id.endsWith('/src/services/portrait/free-portrait-service.ts')));
const entry=chunks.find(c=>c.isEntry);
const code=fs.readFileSync("dist/worker/index.js","utf8");
assert.ok(entry && code===entry.code,"verify in-memory build matches Worker on disk");
assert.doesNotMatch(code,/node_modules\/(?:@stripe|stripe)|api\.stripe\.com|\/api\/(?:stripe|subscription)|STRIPE_(?:SECRET|WEBHOOK)|profeaturelock|\/generate-image|upgrade to pro/i);
for (const feature of ["settings","portrait","profile","github","share"]) assert.ok([...modules].some(x=>x.endsWith("/src/api/routes/"+feature+".ts")));
console.log(JSON.stringify({chunks:chunks.map(c=>c.fileName),modules:modules.size,imports,forbidden,legacyCounter:[...modules].filter(x=>/staged-job-quota|\/quota-service.ts|analysis-quota-service|\/api\/routes\/(analysis|dynamic-cover)\.ts/.test(x)),identicalToFile:code===entry.code,sha256:createHash('sha256').update(code).digest('hex'),schemaColumns:[...new Set(code.match(/stripe[a-z_]+/gi))]},null,2));
NODE
```

</details>

<details>
<summary>复核验收输入的版本标识</summary>

```sh
python3 - <<'PY'
import hashlib,pathlib,subprocess
data=hashlib.sha256()
files=sorted(set(subprocess.check_output(['git','ls-files','-co','--exclude-standard','-z','--','src','public','scripts','drizzle/migrations','package.json','package-lock.json','index.html','vite.config.ts','vitest.config.ts','wrangler.jsonc','tsconfig.json']).split(b'\0'))-{b''})
for name in files:
    path=pathlib.Path(name.decode())
    if path.is_file():
        data.update(name+b'\0'+hashlib.sha256(path.read_bytes()).digest())
print(data.hexdigest())
PY
```

</details>

## 本次文件清单

以开始执行 Task 3 时的工作区为基准。其他人已改动、本次未修改的文件不计入。下方清单不含本验收记录本身、依赖目录和构建产物。

<details>
<summary>删除 71 个文件</summary>

```text
scripts/switch-subscription.ts
scripts/sync-stripe-plans.ts
src/__tests__/shared/quota-api.test.ts
src/api/routes/stripe.ts
src/api/routes/subscription.ts
src/api/utils/pro-status.ts
src/client/components/ai-analysis/AnalysisHeader.tsx
src/client/components/ai-analysis/AnalysisProgressIndicator.tsx
src/client/components/ai-analysis/AnalysisSection.tsx
src/client/components/ai-analysis/AnalyzerResults.tsx
src/client/components/ai-analysis/CommitsEstimateBadge.tsx
src/client/components/ai-analysis/InsightDisplay.tsx
src/client/components/ai-analysis/Tier1Info.tsx
src/client/components/ai-analysis/Tier2Info.tsx
src/client/components/ai-analysis/Tier3Info.tsx
src/client/components/ai-analysis/TimeStatsDependencyIcon.tsx
src/client/components/ai-analysis/TimeStatsRequiresHint.tsx
src/client/components/ai-analysis/TimeStatsSettingsLink.tsx
src/client/components/ai-analysis/ValueTooltip.tsx
src/client/components/ai-analysis/index.ts
src/client/components/ai-portrait/AIDrawSection.tsx
src/client/components/ai-portrait/PortraitDisplay.tsx
src/client/components/ai-portrait/PortraitSection.tsx
src/client/components/ai-portrait/PortraitSummary.tsx
src/client/components/ai-portrait/index.ts
src/client/components/auth/DataSyncGate.tsx
src/client/components/auth/DataSyncLoading.tsx
src/client/components/auth/ExtendedDataGate.tsx
src/client/components/auth/github-button.tsx
src/client/components/my-space/AnalysisDetailDrawer.tsx
src/client/components/my-space/AnalysisFilters.tsx
src/client/components/my-space/AnalysisManager.tsx
src/client/components/my-space/AnalysisSummaryRow.tsx
src/client/components/my-space/DynamicCoverManager.tsx
src/client/components/my-space/GoToInsightsLink.tsx
src/client/components/my-space/ImpactSection.tsx
src/client/components/my-space/ManageSection.tsx
src/client/components/my-space/ModuleCard.tsx
src/client/components/my-space/PVAnalysisPanel.tsx
src/client/components/my-space/PortraitDetailDrawer.tsx
src/client/components/my-space/PortraitFilters.tsx
src/client/components/my-space/PortraitManager.tsx
src/client/components/my-space/PortraitSummaryRow.tsx
src/client/components/my-space/ProFeatureLock.tsx
src/client/components/my-space/index.ts
src/client/hooks/use-ai-analysis.ts
src/client/hooks/use-ai-portrait-state.ts
src/client/hooks/use-ai-portrait.ts
src/client/hooks/use-dynamic-cover.ts
src/client/hooks/use-portrait.ts
src/client/hooks/use-quota.ts
src/client/hooks/use-share-analytics.ts
src/client/hooks/use-share-links.ts
src/client/hooks/use-subscription-data.ts
src/client/hooks/use-subscription-plans.ts
src/client/hooks/use-subscription.ts
src/client/lib/format-ai-quota.ts
src/client/lib/stripe-client.ts
src/client/pages/GitCard.tsx
src/client/pages/GitInsights.tsx
src/client/pages/MySpace.tsx
src/client/pages/Settings.tsx
src/client/pages/Subscription.tsx
src/client/stores/analysis-manager-store.ts
src/client/stores/portrait-manager-store.ts
src/services/stripe/client.ts
src/services/stripe/index.ts
src/services/stripe/subscription.ts
src/shared/constants/subscription.ts
src/shared/types/platform/stripe.ts
src/shared/types/quota-api.ts
```

</details>

<details>
<summary>修改 65 个文件</summary>

```text
.cursor/rules/api-design-patterns.mdc
.cursor/rules/naming-conventions.mdc
.cursor/rules/project-architecture.mdc
.env.example
README.md
docs/api/api-reference.md
docs/architecture/backend.md
docs/architecture/data-flow.md
docs/architecture/frontend.md
docs/architecture/overview.md
docs/guides/deployment.md
docs/guides/development.md
docs/guides/environment-variables.md
docs/guides/getting-started.md
docs/guides/migration-checklist.md
docs/guides/stripe-testing-guide.md
docs/implementation/subscription-system.md
package-lock.json
package.json
scripts/reset-quotas.ts
src/__tests__/api/routes/analysis-concurrency-error-handling.test.ts
src/__tests__/api/routes/analysis-continue-route.test.ts
src/__tests__/api/routes/analysis-trigger-route.test.ts
src/__tests__/api/routes/github-needs-reauth-route.test.ts
src/__tests__/api/routes/settings-private-access-route.test.ts
src/__tests__/services/ai-analysis/analysis-four-stage-service.test.ts
src/__tests__/services/github/extended-data-time-stats-split.test.ts
src/__tests__/services/portrait/image-service-three-stage.test.ts
src/__tests__/services/portrait/image-service-timeout.test.ts
src/__tests__/services/portrait/v3-quota-policy.test.ts
src/__tests__/setup.ts
src/api/routes/ai.ts
src/api/routes/analysis.ts
src/api/routes/dynamic-cover.ts
src/api/routes/github.ts
src/api/routes/index.ts
src/api/routes/portrait.ts
src/api/routes/settings.ts
src/api/routes/share.ts
src/client/components/auth/index.ts
src/client/components/cards/ProfileAIPortraitPage.tsx
src/client/hooks/use-settings.ts
src/client/lib/swr-config.ts
src/client/locales/en.json
src/client/locales/zh.json
src/client/pages/About/index.tsx
src/client/pages/index.ts
src/client/stores/index.ts
src/services/ai-analysis/analysis-quota-service.ts
src/services/ai-analysis/analysis-service.ts
src/services/ai-analysis/analyzers/commit-output-analyzers.ts
src/services/data-version-service.ts
src/services/index.ts
src/services/portrait/image-service.ts
src/services/portrait/index.ts
src/services/portrait/quota-service.ts
src/services/share-link-cleanup.ts
src/services/user-data-service.ts
src/shared/types/ai/portrait.ts
src/shared/types/api/contracts.ts
src/shared/types/api/responses.ts
src/shared/types/api/routes.ts
src/shared/types/index.ts
src/shared/types/platform/bindings.ts
src/shared/types/platform/index.ts
```

</details>

<details>
<summary>新增 5 个文件</summary>

```text
src/__tests__/api/routes/portrait-view-route.test.ts
src/__tests__/services/portrait/free-portrait-quota.test.ts
src/__tests__/services/portrait/shared-portrait-read.test.ts
src/services/ai-analysis/analysis-detail.ts
src/services/staged-job-quota.ts
```

</details>
