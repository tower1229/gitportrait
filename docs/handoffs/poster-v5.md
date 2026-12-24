# GitPortrait V5 本地接入与验收任务书

> 历史任务书，记录 0d61f8c 之后第一次接入时的分工和限制。当前开发与验收请从 [Antigravity 交接](./antigravity.md) 开始，新克隆无需原型目录。

共同基线 feat-lean-v4 / 0d61f8c，直接使用当前工作目录和现有 node_modules，不创建工作树。Node 24.22.3、npm 11.19.1，基线 npm run typecheck、npm run build 成功，npm test -- --maxWorkers=4 有 929 通过和 4 跳过。实验室在 prototypes/poster-lab，先读该目录 integration-plan.md 和需要的源码。图片池 36fb6b51e896367a，112 张文件已校验。原型、原始样本、回执和未提交工作均只读。

目标是将已获认可的摄影海报接入真实 /p/:username，兼顾首页、档案、隐私和离线素材生产。用户要求保留 Bing 用于个人本地演示，保持换图趣味、90% 以上精品率及避免明显差图。严禁将实验图混入默认发布构建。禁止推送、部署、修改外部服务、读取密钥、真实 AI/图源调用及创建付费资源。只写自己范围，禁止覆盖其他会话，无需独立提交或全量构建。不要再派生子任务。请分段交付可运行文件，有接口困难及时告知总控。浏览器及全量构建由总控统一验收，避免并发干扰。各自运行相关单测、类型和限定路径 lint，报告自己造成的错误及并行缺口。

## A 渲染引擎

只写 src/client/lib/poster/ 下除 pool.ts 外的文件、src/__tests__/client/poster-render*.test.ts。负责 index.ts 统一出口。移植原型 render.js、analyze.js、compose.js、engineering-repair.js 等为可维护的独立模块，保留照片主色、主体保护、渐进模糊优先、两档玻璃降级、波形倒影和分区可读性修复。不能依赖原型路径、Vite 字符串替换、固定资料或固定换行。真实判词、长姓名、用户名、称号、紧凑指标、无 AI、贡献为零或尖峰均不能破版；全量文本在 DOM 档案保留。长句智能分行，控制字号下限。预览导出同一构图，图像均由调用方提供。用真实 shape 做边界单测。尽早建立以下 TS 出口供并行方引用。

~~~ts
// src/client/lib/poster/index.ts
export interface PosterInput {
  profile: ProfileDataResponse
  soul?: SoulPortraitResult | null
  metrics: PrideMetricKey[]
  picture: HTMLImageElement | null // null 画本地渐变
  avatar: HTMLImageElement | null // null 画首字
  move: boolean // 同原型 manifest 的自动构图参数
}
// 同步绘制，内部管理 canvas 尺寸，宽高比 1:1.28。品牌光圈由引擎自行画。
export function renderPoster(canvas: HTMLCanvasElement, input: PosterInput, width: number): { mode: number, after: [number,number] }
~~~

## B 客户端体验

负责 src/client/pages/{ProfilePage,Home}.tsx、src/client/components/profile/、src/client/styles/cinema.css 及确需的客户端翻译、src/__tests__/client/poster-ui*.test.ts。使用 A 和 C 的接口，实际接入业务，设计需对照工程原型，严格保持中文、简洁、摄影审美。首页统一，资料页中海报占视觉中心，四项操作、档案细节归位、键盘/窄屏可用。新卡作为本地默认并最终替代旧卡，无需长期双实现，旧版用 Git 基线比对。资料先行，异步换图、头像和 AI 不互相重置，头像跨域失败回退、字体就绪、过期任务隔离、私有提示、保存点击瞬间画面、公开资料链接、生成肖像和重试路径均需保留。预览 540/720，PNG 1800×2304。禁止修改原型、接口、服务。避免改动无关页面。总控会用浏览器检验并按需要复派打磨。

## C 素材和图片池

负责 src/client/lib/poster/pool.ts、vite.config.ts 的素材相关部分、scripts/wallpapers/、src/__tests__/client/poster-pool*.test.ts、docs/guides/poster-wallpapers.md。提供以下接口，负责清单获取、图片解码、超时、换候选和会话去重，B 负责头像和保留旧画面。

~~~ts
export interface Wallpaper { picture: HTMLImageElement; move: boolean; path: string }
export function createWallpaperPool(): { next(signal?: AbortSignal): Promise<Wallpaper|null> }
~~~

本地开发可在回环 Vite 中直接复用 112 张原件及缓存，无复制，提供 /wallpapers.json 和 /static/wall/<hash>.jpg，兼容原型 manifest v1。不能把实验素材、API 密钥、本地路径混进普通构建。无实验目录的干净检出和普通构建应可用，缺少经确认的发布清单时优先用仓内已有首页摄影 webp 作默认背景，仍有换图能力。提供可重复执行的离线素材命令，能导入人工精选本地图片、保存来源和明确用途、校验去重及体积、生成发布清单和对应静态资源。发布拒绝未批准项，不能静默放行实验池。不重新采集素材，原有 32 选 4 的离线生产与发布分离。测试正常、错误、重试、取消、去重、默认构建不泄露实验素材。无新增依赖。

## D 公开资料隔离与遗留服务

负责后端公开判词路径及相应测试，复核 GET /api/profile、soul/stream、肖像与 Worker 分享读取。本人带登录会话和私有贡献开关也不得将非公开口径输入公开判词或公开缓存。发现实际问题做最小修复，处理历史缓存键和相关依赖，避免额外调用，保持私有数据卡可用。审计旧背景接口引用，确认无业务调用再按总控指示清理，避免破坏历史分享或实验脚本。不得修改客户端、本地数据库、线上缓存或生产环境。

## E 旧分享兼容

仅改 src/client/components/bing-img.tsx 和 src/__tests__/client/poster-legacy*.test.ts。旧分享路由继续接受原始模板和背景 ID。旧图服务已经停用，按 ID 稳定映射到仓内首页静态摄影，避免请求不存在的接口、任意 URL 和无限加载。检查旧模板引用和刷新、缺图时的行为。保留其余服务和实验脚本。本项由验收发现的问题追加。

## 交付与验收

在授权范围内，将成果、验证证据和未解决事项留在执行方与验收方都能访问的位置。完成后只需回复成果和证据的路径或链接、可核对的版本标识，以及阻塞或需决策事项。成果为上述文件，验证记录写 prototypes/poster-lab/v5-qa/任务字母.md，包含命令、结果、基线与自己改动文件的 SHA-256，别写密钥。总控独立复查首屏、档案、换图、导出、分享、异常、授权隔离、112 张对比、测试和构建。真实手机、外部账号、线上授权及部署不可用本地测试替代。
