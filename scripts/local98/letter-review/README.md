# 给我的信

在仓库根目录用 Node 24 运行。只在可信的个人电脑上使用，每份数据目录只运行一个服务。停止服务用 Ctrl+C。

```sh
node scripts/local98/letter-review/serve.mjs --dir .wallpaper-refill/qa/letters8/personal --port 47869
```

打开 http://127.0.0.1:47869/ 。无登录，本机其他进程也能访问。按实际感受逐封评分，在回顾页补齐漏项并明确选择一封或“都没有”。点击“完成盲评”，等页面显示“已完成 · 已保存至本机”。改分、改留言或改选择后须再次完成。多个标签页同时操作时，旧版本保存会被拒绝，先复制未保存留言再刷新。

## 文件与接口

- 指定目录内预先提供 `deck.json`，结构为 `{"cards":[{"id":"u9q","text":"第一段\\n第二段"},{"id":"v2p","text":"另一封信"}]}`。准备者提前打乱顺序，提供 2–4 封正文和互异的随机 ID。正文需自行去除来源线索。服务保持原顺序。运行期间请勿替换文件，换组使用新目录。
- `GET /api/review` 返回 `letters` 正文数组及 `session, revision, current, ratings, favorite?, completed`。浏览器使用从 0 开始的下标，回顾页的 current 等于来信数。修改后同源 `PUT /api/review` 提交除 letters 外的状态，成功返回新 revision。服务重启或版本冲突返回 409。
- 每次保存原子替换同目录的 `ratings.json`。包含 `version: 1`、deckHash、revision、updatedAt、current、ratings、favorite（未选时省略）和 completed。磁盘上的 favorite 为原始 ID 或明确“都没有”的 null。每项 ratings 包含 id、understood（被理解感）、accurate（事实）、discovery（新发现）、moving（文字打动程度）、feedback（自由留言，最多 2000 个 UTF-16 代码单元）。各项 1–5 分，未评为 null。仅 completed 为 true 时视为正式结果。
- 运行 `node --test scripts/local98/letter-review/serve.test.mjs` 做本机接口测试。测试只使用短期合成数据，随机回环端口关闭后自动清理测试目录。

## 公开证据与生成边界

本目录只负责本机收信、评分和保存。它不请求 GitHub 或模型，不能从页面查询任何账号。请把正文、顺序映射、评分和网关回执放在发布目录之外，分别保存在本机。映射和回执不要放进 deck。未完成前不揭示版本，评审他人样本时排除本人的三封信。

在上级目录可复用以下模块准备独立实验，默认业务判词不调用它们。

1. 用 `extractBehavior(profile)` 处理已核验的公开档案。只保留返回的 `input` 作为模型材料。`urls` 留在本机以便核查。公开日历聚合数无法区分贡献类型和可见性。
2. 用 `selectCommitProjects(profile)` 选取至多三个本人仓库。仅在准备证据时查询 GitHub 公开提交，按本人账号与快照截止时间筛选，每仓库最多返回九条。按项目 ref 组成 pages，交给 `extractCommitEvidence(profile, pages)`，仅把返回的 commits 合入 input。保留证据来源，不把原始响应传给模型。无足够事实时应允许短写或不生成。
3. 三种写法分别用 `letterPrompt('work' | 'pattern' | 'letter')`。每次仅请求一种，在同一批快照上独立对照。Flash 1214 关闭思考，温度 0.35，最大输出 1024 tokens，使用 JSON 输出。未授权时不要产生付费请求。实验输出勿写入业务判词缓存。
4. `readLetter(draft, input)` 检查正文长度和引用编号。`auditLetter(draft, input)` 将带同日表述、找不到同日提交对或存在多日引用歧义的文本列入人工核对，保留原文。多日引用也可能写对，零提示也可能写错。此检查不证明叙事因果、身份、长期倾向或动机。

## 判词盲评

沿用同一启动命令，指定独立的数据目录。仅当 `deck.json` 顶层有 `"mode":"verdict"` 时启用，支持三条或四条。卡片仅放随机 id 和正文 text。五项评分依次为 understood（被理解）、discovery（深度与新发现）、specificity（个人专属性）、moving（打动）、keep（收藏意愿），其余填写规则同上。

将依据单独保存在同目录的 `reveal.json`。顶层 entries 数组对每条卡片提供一个对象，包含匹配的 id、互异的 arm、注明模型与策略的 label 字符串、记录该条实际引用原文的 evidence 字符串数组，以及 note 字符串。三条判词使用 B、C、D，四条判词使用 A、B、C、D。完成并保存后可点“查看依据”。同源 `POST /api/reveal` 需要当前 session 和 revision，服务按卡片顺序匹配并校验依据，先在 ratings.json 持久化 revealed 为 true，再返回 arm、label、evidence、note。揭晓后评分、留言和选择只读，重启仍然有效。仅限可信本机使用，本机其他进程仍可直接读取文件。

### 短判词的对照输入

本机实验复用公开日历快照和已核验的提交抽样。传入前只选择本人允许用作材料的公开片段。输入的来源归属与访问许可需由准备者检查，模块只做结构和部分敏感格式检查。

- `behaviorFacts(profile, commits)` 计算日历分布、相邻活跃日期的内部间隔、最密四周和抽样改动的类别。周末指周六、周日。未观察到公开记录的日期不能推出停工、休息或动机。
- `verdictPacket({works, habits, voice}, arm)` 接受三个字符串数组，分别为项目说明、上一步的结果、已核验的本人公开表达。A 只有项目，B 只有行为，C 同时包含两类，D 再加入公开表达。传给模型的字段仅含编号、类别和材料正文。保留原始出处映射在本机。
- `verdictPrompt` 在各组保持相同。一次请求只生成一条。用 `checkVerdict(draft, packet)` 校验依据编号属于该次输入。长度、来源是否被写进正文、推断是否成立另行评审。比较模型时复用相同的材料、编号与提示，另存模型版本、实际用量和盲评结果。
- 实验令牌、请求、原文、评分和揭晓映射不得进入前端构建或公开缓存。日常判词入口不自动启用此实验。

### 两款模型与两种行为材料的交叉盲评

本轮四个实验组都调用上文的 `verdictPacket(facts, "C")`。固定作品、提示、来源编号规则，在同一份快照上交叉替换模型和行为材料。下表的组号用于盲评揭晓，与上文的数据选择参数分开。

| 组别 | 模型 | 行为材料 |
| --- | --- | --- |
| A | DeepSeek Flash | 原始行为摘要，复用此前同请求的生成结果 |
| B | Gemini Helium | 原始行为摘要 |
| C | DeepSeek Flash | 按项目整理的行为片段 |
| D | Gemini Helium | 按项目整理的行为片段 |

`choiceFacts({commits}, habits)` 返回带 `refs` 的片段。只把片段的 `text` 作为新的 habits 传入。C 开头的引用对应已核验的公开提交，H 开头的引用对应原始行为摘要的序号，均留在本机。短语词典按实验样本整理，未覆盖的标题会略去。对新账号使用前需独立验证覆盖率与归属。原提示中的日历限制仍适用。

本人仅盲评新增的三条。其他账号跨模型评审须独立打乱顺序，排除本人。单次请求若无正文，计入成功率、耗时和费用，质量分仅在可配对的账号上比较。
