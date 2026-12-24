# 第三轮海报盲评

本机入口为 <http://127.0.0.1:47865/>。使用同一台 Mac 和已有的本地验收材料。退出登录后如果服务已停，在项目根目录运行 `node scripts/wallpapers/taste/round3/server.mjs`。使用 `--demo` 可在 47866 端口试评，进度存放在独立的 demo 目录。正式服务由当前 macOS 登录会话托管时，可用 `launchctl remove local.gitportrait.taste.round3` 停止。

按 1、2、3 分别选择精品、可用、差图。点图放大，可跳过、回看或在总览改分。正式进度保存在 `.wallpaper-refill/qa/taste/round3/ratings.json`，过往修订保存在同目录的 `history/`。评分、样本映射和海报均留在本机。

## 结算

从项目根目录运行 `node scripts/wallpapers/taste/round3/results.mjs`。未完成时仅显示进度。完成后分别计算三组新图 47 张、补齐后的三组历史展示图 51 张和合并展示池 98 张。每张只取最终展示版本。85% 达标线分别为 40、44 和 84 张精品。界面完成页上的 50 张计数仅反映本次操作量。

## 离线检查

复用现有的末轮实验结果和已完成的前两轮个人评分。在项目根目录运行以下命令，保留本机的原图、映射、回执及评分。

```sh
T=scripts/wallpapers/taste
node "$T/round3/sample.mjs" --check
node "$T/round3/render.mjs" --verify
node --test "$T"/*.test.mjs "$T"/round{2,3}/*.test.mjs
```
