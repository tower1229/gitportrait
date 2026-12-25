# GitPortrait 品牌视觉识别规范（VI Guidelines）

GitPortrait 的视觉核心定位为 **「代码暗房电影馆（The Code Darkroom）」** —— 以 35mm 胶片放映室与暗房银盐显影为美学原点，将冷峻的 GitHub 贡献轨迹转化为可收藏的 `1:1.28` 电影角色海报。

---

## 1. 品牌标志（Brand Mark）

### 原型：菲涅尔聚光灯头（Projector Lamp）
- **结构隐喻**：
  - **外层四瓣灯筒卡口**：致敬古典 35mm 放映机与 ARRI 电影灯头，四向散热缺口留出十字通光通道。
  - **中层同心菲涅尔聚光环**：象征镜头光学折射与代码轨迹的层层聚焦。
  - **核心暖琥珀宽银幕十字星芒**：穿透灯筒的变形镜头耀斑（Anamorphic Flare）与炽白灯芯，隐喻代码背后被点亮的人物灵魂。
- **光学尺寸适配（Optical Sizing）**：
  - **标准尺寸（`> 18px`）**：完整保留外环灯筒、对角刻度、内层菲涅尔环与双色灯芯。
  - **极小尺寸（`<= 18px` / `optical="small"`）**：自动隐藏内层细环与对角刻度，加粗外环笔触至 `5.2`（`64×64` 坐标系），保证在 `16×16` 浏览器标签栏中依然锐利清晰。
- **代码实现**：
  - React 组件：[src/client/components/ui/brand-mark.tsx](../src/client/components/ui/brand-mark.tsx)（支持 `variant="color" | "monochrome"`、`optical="default" | "small"`、`animated` 加载运转态）。
  - Canvas 海报印记：[src/client/lib/poster/details.ts](../src/client/lib/poster/details.ts) 中的顶部 `projectorLamp(ctx)` 与 [src/client/lib/poster/colophon.ts](../src/client/lib/poster/colophon.ts) 中的底栏迷你放映机徽标 `miniLamp(ctx)`。

---

## 2. 品牌字标与字体系统（Wordmark & Typography）

- **字标风格**：**古典电影体（Classic Cinema Serif）** —— 正体高对比衬线 `GitPortrait`，字重 `600`，均衡微收字距 `-0.005em`。
- **中文副标**：「代码肖像馆」使用古典宋体，宽字距 `0.26em`。
- **全站三轨字体栈**：
  1. **展示衬线（`--serif-display`）**：`Didot, "Bodoni 72", Baskerville, "Iowan Old Style", Georgia, "Songti SC", "Noto Serif CJK SC", STSong, serif` — 用于品牌字标、Hero 大标题、章节抬头、海报角色名与评级字母。
  2. **界面正文（`--font-sans`）**：`Inter, "PingFang SC", system-ui, sans-serif` — 用于导航按钮、表单控件、正文与说明。
  3. **数据边码（`--mono`）**：`"SFMono-Regular", Consolas, "Liberation Mono", monospace` — 用于帧号（`FRAME 01 — 04`）、`@handle`、日期与数据指标。

---

## 3. 暗房色彩体系（Color Tokens）

定义于 [src/client/styles/cinema.css](../src/client/styles/cinema.css) `.gp` 作用域：

| Token | 色值 | 名称 | 用途 |
| :--- | :--- | :--- | :--- |
| `--gp-bg` | `#080B10` | 午夜暗房底 | 页面主背景、PWA / 浏览器 `theme-color` |
| `--gp-surface` | `#101622` | 暗房蓝灰面 | 抽屉、卡片、错误提示容器、输入框底色 |
| `--gp-ink` | `#FCF8EF` | 象牙银盐 | 主文字、灯筒主笔触、高对比前景色 |
| `--gp-gold` | `#FFAC68` | 琥珀暖金 | 核心强调色、灯芯星芒、主行动按钮、焦点轮廓 |
| `--gp-gold-hi` | `#FFD6AD` | 显影高光 | 标题高光强调词、次级暖色标注 |
| `--gp-muted` | `#A4AEBE` | 冷月灰蓝 | 次级文案、帧号边码、辅助信息 |
| `--gp-line` | `#FFFFFF26` | 银盐细框 | `1px` 分割线、卡片边框与相纸描边 |

> 海报画布（`1:1.28`）保留独立的背景自适应曝光色系（`src/client/lib/poster/analyze.ts`），顶部印记统一使用象牙纸墨 `#FFF4DF`；底部胶片典藏底栏采用暖象牙底板（`#F6EFE2`）配深墨码点（`#0B1220`，对比度 `> 16:1`）嵌入暗房外框，确保在深色剧照与各类风景壁纸上兼具收藏质感与秒扫识别率；在线预览额外呈现双层卡纸裁切角标与限定在光柱内部的微光粒子（`src/client/lib/poster/sparks.ts`）。

---

## 4. 静态品牌资产管线

所有位图与矢量品牌资产均由单一母版脚本自动化导出，禁止手工替换单项造成风格漂移：

```bash
npm run brand:assets
```

脚本位置：[scripts/brand/generate-assets.ts](../scripts/brand/generate-assets.ts)，产物清单：
- `public/favicon/favicon.svg` — 现代浏览器矢量图标（深色圆角徽章底，兼容浅色/深色标签栏）
- `public/favicon/favicon.ico` — 多尺寸 ICO（内置 `16×16` + `32×32` PNG 帧）
- `public/favicon/favicon-16x16.png` / `favicon-32x32.png`
- `public/favicon/apple-touch-icon.png` — `180×180` 满出血方形图标（遵循 Apple HIG）
- `public/favicon/android-chrome-192x192.png` / `android-chrome-512x512.png`
- `public/og-default.png` — `1200×630` 默认社交分享图（由 [src/services/seo/profile-og.ts](../src/services/seo/profile-og.ts) 兜底引用）
