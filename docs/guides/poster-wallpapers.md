# 海报素材管理

## 新克隆的公开资料预览

推荐 Node 24。运行 `npm run doctor:98` 检查关键工具与本机素材。没有冻结证据时，用 `LOCAL98_SOUL_MODE=free npm run dev:public` 启动下文相同的本机 API、端口和公开资料流程。此模式始终返回空壁纸清单，客户端从仓内四张照片中换图，即使本机另有原型和实验素材也不会读取。GitHub 和网关凭据见下文。无凭据可先运行 `npm run test:handoff`。

## 本地演示

用现有的 `npm run dev:client` 启动客户端。通过 `127.0.0.1` 或 `localhost` 访问时，Vite 从原型的 `36fb6b51e896367a` 版本读取 112 张混合样本及缓存，包含 Bing。客户端读取 `/wallpapers.json`，每次按需解码一张 `/static/wall/<sha256>.jpg`。开发服务器只接受回环连接和回环主机名，逐图核对文件内容和摘要。

没有原型目录，或清单不可用时，客户端从首页现有的四张摄影 WebP 中抽取。每轮无放回，换图对当前候选最多尝试两张。未取到新图时由海报保留已显示的构图，首次加载则显示渐变。

### 本机验证 98 张冻结素材

在保有验收证据和原图的工作区复用已安装依赖，建议使用 Node 24。运行 `npm run dev:98:full` 构建 Worker 并启动本机客户端和 API，打开 [本机首页](http://127.0.0.1:47867/) 搜索 GitHub 用户，也可以直接访问 `http://127.0.0.1:47867/p/用户名`。客户端和 API 分别绑定 `127.0.0.1:47867` 和 `127.0.0.1:8797`，对应端口需可用。

- 已有 Worker 构建产物时，可以在一个终端运行 `npm run dev:98:api`，再在另一个终端运行 `npm run dev:98`。后者单独使用时仅启动客户端，使用原有的本机 API 代理。
- 本机 API 需要访问 GitHub 和 Vercel AI Gateway。GitHub 账号与公开仓库资料使用 `.dev.vars` 中的 `GITHUB_TOKENS`，贡献总数来自匿名公开日历。缺少提交、PR、Issue、Review 等分项时页面标明缺失，年份不完整时提示实际覆盖范围。可查公开账号、生成判词、选指标、换背景和导出 1800 × 2304 PNG。OAuth 登录和付费肖像不在本机业务模式的可用范围内。
- 生成判词所需的 `AI_GATEWAY_API_KEY` 可通过当前进程环境变量或 `.dev.vars` 提供。默认调用 `nvidia/nemotron-3.5-lightning-free`，调用前核对价格为零。发送给网关和模型提供方的公开资料摘要与生成内容可能按其政策留存，资料与判词也会写入本机 `.wallpaper-refill/local98/public-calendar-kv/`，重启后可命中未过期缓存。
- **可选付费模式**。仅在有付费授权时，用 `LOCAL98_SOUL_MODE=flash npm run dev:98:full` 启动，或在已有构建下给 `npm run dev:98:api` 加同一环境变量。该模式只向 DeepSeek 官方路由请求 `deepseek/deepseek-v4.1-flash-1214`，使用单作品提示、关闭思考、温度 0.25、输出上限 1536 tokens。重启时省略变量或设为 `free` 即恢复免费模式。其他值会阻止启动。
- Flash 每次推理前核价，输入和缓存读取基础单价上限各为每百万 tokens 0.15 美元，输出上限为 0.60 美元。全天可用，已核定的高峰时段单价最高为两倍。报价异常不推理，不自动重试或切换模型。用量回执异常或单次报告费用超过 0.003 美元时不交付、不缓存。这是事后检查，已发生的费用仍可能计入账单。Flash 回执位于 `.wallpaper-refill/qa/business98/ai/public-calendar-flash-1214-single-v1/calls.jsonl`。
- 免费版 `public-calendar-v4` 与 Flash 版 `public-calendar-flash-1214-single-v1` 都只使用公开项目名、主语言与简介。每次缓存未命中最多推理一次，资料不足时展示简短说明。代码核对项目编号和引用原文，译文、技术词复述和文学表达仍可能失实。新版省略电影角色映射，仍可查看旧档案中的有效类比。新旧判词缓存按版本隔离，公开档案、并发锁和限额沿用原有设置。
- 按 Ctrl+C 停止完整模式。分终端启动时，在两个终端分别停止。运行 `npm run dev:client` 可恢复默认素材演示，运行 `npm run dev` 可恢复原有开发客户端和 API。构建读取独立审批包。

启动时校验固定的证据索引、六组展示清单、逐图构图回执与原图摘要。97 张直接复用原始 JPEG。唯一超出 512 KiB 的 E-4-04 保持原尺寸，以 mozjpeg 质量 70 重编码为 514,000 字节。该衍生图需要单独核对显示效果。C-1-10 保留最终选定的原版。缺少证据或摘要不匹配时停止启动，保留现有文件。

仅向指定回环地址提供 v1 清单的 `path`、`move` 和 `method`，按需提供已核对的图片。构图取值为 `original`、`split`、`shift-0.025` 或 `shift-0.045`。本地映射 `map.json` 和单张衍生图位于 Git 忽略的 `.wallpaper-refill/qa/integration98/pool/`，仅供验收。运行 `node --import tsx --test scripts/wallpapers/local98.test.ts` 可离线核对真实素材、逐图构图和路由限制。

## 本地多图源补货

在仓库根目录运行，建议 Node 22 或 24。补货自动运行到冻结候选批次为止。构图、复核、建立本地储备和发布相互独立。实验数据保存在 Git 忽略的 `.wallpaper-refill/`，不会更换上述演示池。原图、批次、样图和复核记录都用于复验，保留储备期间请一并保留。

```sh
npm run wallpapers:refill -- status
npm run wallpapers:refill -- cycle
npm run wallpapers:refill -- watch
```

- `status` 离线列出可用库存、各源退避状态和待审批次。库存不足 32 张或构不成合规批次时，`cycle` 开始向 40 张补足，有完整批次就冻结 32 张。已有可用批次时直接冻结，不再请求。只补不取用 `fill`，只取不补用 `freeze`。不足时保留进度，不放宽质量要求。
- `watch` 在前台立即执行一次 `cycle`，每轮结束 6 小时后再检查。Ctrl+C 退出，无系统定时任务。积压两批未审时暂停取图，复核后下轮继续。单次默认最多 80 次检索和下载操作，`cycle` 和 `fill` 可传 `--limit 1` 到 `--limit 96`。各源独立限速、退避，断点保存在 `state.json`，运行记录见 `runs/`。
- 自动取图使用项目内置 Bing 随机源和 Wikimedia Commons 的 CC-Zero 分类。Commons 轮换 16 类题材的 48 个查询，缓存 24 小时，下次轮转时按同词文件名推进，最多 8 页后回到起点。Bing 不依据随机接口猜测题材。每批未知题材至多 12 张，Commons 至多 20 张，其余单源至多 16 张。已知查询类别每类至多 4 张，至少覆盖 6 类。某一来源长期不可用时，另一来源可能无法单独凑满一批，需查看 `gap` 和 `sources`。
- 人工小样检查才使用 `cycle --samples` 或 `fill --samples`。设置环境变量或在本机 `.dev.vars` 中提供 `PEXELS_API_KEY` 和／或 `PIXABAY_API_KEY`，每次分别最多 6 和 5 次操作。缺少凭据会跳过对应来源。请先核对 [Pexels 使用条件](https://help.pexels.com/hc/en-us/articles/900005880463-What-are-the-Terms-and-Conditions) 和 [Pixabay API 说明](https://pixabay.com/api/docs/)，不要将小样检查设为定时任务。
- 跨批次按来源 ID、文件 SHA-256、视觉差异哈希和同系列文件名去重。已有实验可预先将历史索引放入 `history.json`，结构为 `{"ids":[],"hashes":[],"visuals":[]}`，依次是带来源前缀的 ID、64 位小写十六进制 SHA-256 和 16 位小写十六进制 dHash。没有该文件时仍对当前库存及已冻结批次去重。

### 逐批构图与复核

将 `BATCH` 设为 `status` 中的完整待审 ID。先启动 `screen`，用本机浏览器打开命令打印的临时地址。页面对每图按 540 和 1800 两种宽度运行客户端渲染器，结束后本地服务自动关闭。

```sh
BATCH=替换为完整批次ID
npm run wallpapers:refill -- screen "$BATCH"
```

评审先看 `screen/<批次ID>/blind.jpg`，按编号写入独立 JSON 文件。下例仅展示一行，实际 `items` 必须按顺序包含 32 项。`hash` 使用同目录 `input.json` 的 `hash`。A 代表精品，B 代表可用，C 代表明显差图。题材按实际画面统一命名，重复场景标记为 `sameScene: true`。

```json
{
  "batch": "完整批次ID",
  "hash": "本批构图输入摘要",
  "reviewer": "评审标识",
  "items": [{ "grade": "A", "topic": "海岸", "sameScene": false }]
}
```

```sh
npm run wallpapers:refill -- rank "$BATCH"
npm run wallpapers:refill -- review "$BATCH" ".wallpaper-refill/$BATCH.json"
npm run wallpapers:refill -- reserve
npm run test:refill
```

将评审文件保存到上例路径，或改用实际路径。默认排序在本地完成。若有同批次、同构图输入的 Decision 六问回执，可对 `rank` 和 `review` 同时附加 `--decision 文件路径`。命令不调用在线模型。已写入的评审和排序证据只允许原样复用。

`review` 记录该批前四名和复核结果，`status.preliminary` 仅统计单批初选。`reserve` 重新校验原图、构图和评审证据，从所有已审候选中跨批次择优，每批至多 4 张。排除低对比度、重复场景和 C，优先 A，B 占比不超过 10%，优先补缺少的题材并交错排列。没有足够好图时允许少选。以 `reserve.json` 为准。该比例来自参与选图的评审，评估真实精品率需另做独立盲评。

本地储备仅用于个人实验。下方发布命令全程离线，需另行审核素材用途，不能直接从补货目录打包。

### 单次双评分实验

以下函数位于 `scripts/wallpapers/refill/`，仅在离线实验中使用。它们不联网，不改变现有 `rank`、`review`、`reserve` 或客户端行为。

1. 将同一冻结批次的 32 张匿名海报 JPEG 按原顺序传给 `buildDecision(images, "merged")`。每图有 6 道通用题、3 道风景补充题和 1 道题材题，合计 320 题。两套评分共享通用总提示、构图、配色、分享意愿和题材判断。独立的风景请求有不同的总提示，不能假定两种方式等价。
2. 保存实际请求 JSON 字节的 SHA-256、批次 ID、构图输入摘要及对应回执。先核对回执所属批次及每张缩略图与原图的映射，再调用 `scoreMergedBatch(images, response, metadata, requestHash)`。这里的 `requestHash` 来自完整合并请求，与六问版的 `input.json` 摘要不同。每条元数据包含批号、从 1 开始的序号、原图 SHA-256、dHash、可选的系列标识和两种尺寸的可读性检查结论。两套评分均按 25、20、20、15、10、10 加权，比较前不取整。
3. 将多批结果合并传给 `selectDecisionPool(rows)`。展示池优先使用通用评分达到 88 分的图，按通用、风景的顺序用至少 85 分且题材置信度不低于 0.5 的图补足缺少的题材，目标为 10 类。任一评分达到 80 分的剩余图片可进入候补。两池均需通过可读性和去重检查。返回的 `active`、`backup` 和 `indexOnly` 仅表示建议分组，不执行文件删除、发布或自动递补。

验收时应将全样本打乱后独立盲评。分开报告展示池的精品率、明显差图数和有效题材数（排除“其他”）。素材召回率按展示加候补留住的双评精品数除以全样本双评精品数计算，同时列出仅展示的召回率。候补需另行复核。

### 后续候补与展示实验

上面的 80 分属于基础 `selectDecisionPool`。后续 `selectDecisionReserve` 将普通候补门槛调到 75 分，题材不足时最多补选两张。`selectSubjectReserve` 另外评估建筑、动物和花卉的有限复核名额，`refineDisplay` 进一步核对展示风险。请分别运行各层的测试。冻结的 98 张使用逐张验收记录，不能只根据阈值重新挑选后声称复现了同一池。实验选择器没有自动写入审批包。

## 准备已审批素材

为每张图记录来源、审批人、日期、依据及复核时的 SHA-256。审批需覆盖公开网页海报与用户导出的 PNG，包括这两个场景适用的署名条件。发布包保存审批记录供复核，页面和 PNG 不会自动带上署名。

将以下结构填入本地审批目录。相对图片路径从该目录文件所在位置解析。自有原图可只填写来源说明，无需 URL。

```json
{
  "version": 1,
  "items": [
    {
      "file": "selected/photo.webp",
      "sha256": "替换为审核时的64位小写十六进制SHA-256",
      "move": true,
      "source": {
        "title": "原始作品名称和作者",
        "url": "https://example.com/original"
      },
      "approval": {
        "status": "approved",
        "use": "public-poster-and-png",
        "by": "审核人",
        "date": "2026-12-23",
        "evidence": "许可文件或审批记录的可核对标识"
      }
    }
  ]
}
```

`move` 表示使用自动构图。支持 JPEG、PNG 和 WebP，每张至多 512 KiB，每池 1 至 512 张。脚本校验文件格式、审批字段、实际摘要和重复内容。素材需从独立审核目录导入，实验室目录不能作为发布输入。单次运行先校验整池，再写出目标目录。

```bash
node --import tsx scripts/wallpapers/prepare.ts /path/to/catalog.json scripts/wallpapers/release
```

目标目录的父目录需要存在。同一份审核内容重复运行时复用已校验的发布包。清单或审批变更时先生成到一个新的目录，验证后再将拟发布的版本切换到 `scripts/wallpapers/release`。已有版本可留在该固定位置之外以便回退。

Git 忽略 `scripts/wallpapers/release/` 中的本地审批包，其他构建环境如需使用已审批图片，需独立准备审批包。

## 默认构建与已审批构建

客户端构建仅检查固定的 `scripts/wallpapers/release`。该目录缺省时，`dist/client/wallpapers.json` 是静态空清单，页面使用内置摄影。审批包存在时，构建再次核对审批用途、文件摘要和公开清单，仅输出 `wallpapers.json` 及清单对应的 `static/wall/` 文件。审批依据、本地文件路径及实验室素材留在本地。

运行 `npm run build:client` 后，可比对生成清单和输出文件。手工放入 `public/wallpapers.json` 或 `public/static/wall/` 的文件会使构建失败，请通过审批工具准备素材。

## 线上 R2 独立图库托管与增量更新

线上生产环境优先从 Cloudflare R2 桶 `github-card-images` 读取 `wallpapers/manifest.json` 和 `wallpapers/files/<sha256>.(jpg|png|webp)`。Worker 路由 `/wallpapers.json`（缓存 5 分钟）与 `/static/wall/:file`（永久 `immutable` 缓存）直接代理 R2，未初始化或异常时自动回退到构建产物中的 4 张内置摄影图。因此无论在 Mac 还是 Windows 执行 `wrangler deploy`，都不会覆盖线上图库。

### 环境变量

在进程环境或本机 `.dev.vars` 中配置 `REFRESH_CACHE_TOKEN`（与 Cloudflare Worker Secret 保持一致），可选覆盖 `APP_URL`（默认 `https://gitportrait.refined-x.workers.dev`）。

### 常用命令

```sh
# 1. 查看线上 R2 图库数量与历史快照
npm run wallpapers:sync -- status

# 2. 首次将本机已验收的 98 张图（含 move/method）增量同步到 R2
npm run wallpapers:sync -- seed-local98

# 3. 从本地文件夹导入手动下载的图片（自动压缩 ≤512 KiB、去重、离线算构图、生成预览页）
npm run wallpapers:import -- /path/to/downloaded-photos

# 4. 打开生成的 .wallpaper-refill/imports/<timestamp>/preview.html 勾图后增量推送
npm run wallpapers:sync -- push ".wallpaper-refill/imports/<timestamp>/staged.json"

# 5. 从活跃随机池下架指定图片（不删除 R2 文件，保护旧 ?w= 分享链接）
npm run wallpapers:sync -- remove <10位短ID或前缀>

# 6. 一键回滚到上一版发布快照
npm run wallpapers:sync -- rollback

# 7. 全自动增量上新（Bing + Wikimedia Commons CC0 → 去重 → 压缩 ≤512 KiB → 离线构图质检 → 增量发布 R2）
npm run wallpapers:auto -- --dry-run --max-add 4
npm run wallpapers:auto -- --max-add 4 --cap 360
```

### GitHub Actions 每周定时自动上新

工作流位于 `.github/workflows/wallpaper-refresh.yml`（每周日北京时间 11:00 自动触发，也支持在 Actions 页面手动 `Run workflow`）。启用前只需在 GitHub 仓库 `Settings -> Secrets and variables -> Actions` 配置：

- **必填 Secret**：`REFRESH_CACHE_TOKEN`（与 Cloudflare Worker Secret 一致）。
- **可选 Secret**：`GEMINI_API_KEY`（配置后自动追加轻量视觉审美评分过滤，未配置时仅使用离线构图与可读性硬筛选）。
- **可选 Variable**：`APP_URL`（默认 `https://gitportrait.refined-x.workers.dev`）。

超限（默认 `cap=360`）时仅按 FIFO 从 `wallpapers/manifest.json` 滚出最旧条目，**R2 图片文件永久保留**，确保历史 `?w=<id>` 分享链接和 `/p/:username?w=<id>` 的 L2 风景 `og:image` 长期有效。

Windows PowerShell 用法相同，直接运行上述 `npm run` 命令即可。
