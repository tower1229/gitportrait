# 从 GitHub 发布 Worker 和 Makers

适用于已按[双端架构](architecture.md#可选的-edgeone-makers-前端)配置的站点。只使用 Worker 的站点仍用 `npm run deploy`。

## 日常发布

在 GitHub 的 **Actions → Deploy production → Run workflow** 选择 `main`。等待该提交的 CI 通过后再运行。

- 默认只演练，检查两个令牌的读取权限、项目绑定、生产回源设置和打包结果。演练无法证明写权限。
- 勾选发布选项后，流程检查分支是否仍指向本次提交，然后依次部署 Worker 和 Makers。两端共享同一次构建。最后检查公开健康接口，并逐字节核对首页和当季年度回顾引用的 JS、CSS。
- 流程不执行远端数据库迁移、不更改域名、不上传本地登录会话。涉及数据库升级时先按 README 升级数据库。

## 首次配置与轮换

在 **Settings → Environments** 建立 `production`，仅允许分支 `main`，不添加标签规则。限制可修改主分支和工作流的人员。以下值存为该环境的 **Environment secrets**。

| 名称 | 来源 |
| --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` | 现有 Worker 的账户 ID |
| `CLOUDFLARE_API_TOKEN` | [账户令牌](https://developers.cloudflare.com/workers/authorization/workers/)，仅授予该 Worker 的 Editor 权限 |
| `WORKER_CONFIG` | 当前生产 Wrangler 配置的严格 JSON，去掉注释。保留绑定、定时任务、显式的 `workers_dev`、公开 `vars.APP_URL` 和唯一的回源自定义域名 `routes`。业务密钥保留在 Worker Secrets |
| `MAKERS_PROJECT` | 已关联项目的 `.edgeone/project.json` 内容，包含 `Name`、`ProjectId`、`ZoneId` |
| `MAKERS_API_TOKEN` | 在目标 Makers 工作空间的设置中创建[独立令牌](https://makers.edgeone.link/document/api-token)。权限以工作空间为界 |

Makers 项目的 Production 环境需设置 `WORKER_ORIGIN` 和与 Worker 一致的 `EDGE_ORIGIN_SECRET`。工作流在打包时读取，禁止上传服务端包作为公开构建产物。可选联系邮箱使用 GitHub 环境变量 `VITE_CONTACT_EMAIL`。

变更生产绑定后同步更新 `WORKER_CONFIG`。令牌到期前在原平台新建替代令牌，更新对应的环境密钥，演练并验证发布后再撤销旧令牌。

## 发布中断

两家平台独立生效。若 Worker 已更新而 Makers 失败，年度回顾可能引用尚未上线的资源。先核对两端部署历史，修复后重新发布当前 `main`。需要紧急回退时，在两端控制台分别恢复上一次匹配的生产版本，复查健康接口、首页和年度回顾。长期回退应在主分支还原变更并通过 CI 后重新发布。
