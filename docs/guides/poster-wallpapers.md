# 海报素材管理

## 本地演示

用现有的 `npm run dev:client` 启动客户端。通过 `127.0.0.1` 或 `localhost` 访问时，Vite 从原型的 `36fb6b51e896367a` 版本读取 112 张混合样本及缓存，包含 Bing。客户端读取 `/wallpapers.json`，每次按需解码一张 `/static/wall/<sha256>.jpg`。开发服务器只接受回环连接和回环主机名，逐图核对文件内容和摘要。

没有原型目录，或清单不可用时，客户端从首页现有的四张摄影 WebP 中抽取。每轮无放回，换图对当前候选最多尝试两张。未取到新图时由海报保留已显示的构图，首次加载则显示渐变。

原型的 32 选 4 流程继续用于本地选图。下面的发布命令处理已人工选定、已有审批记录的本地图片，全程离线。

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
