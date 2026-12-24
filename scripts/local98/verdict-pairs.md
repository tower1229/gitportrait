# 短判词配对盲评

在仓库根目录用 Node 24 运行。全程离线，示例使用手写合成文本和模拟回执。每位评审独立建新目录，默认四卡，末尾加 `3` 仅评 B、C、D。

```sh
dir=.wallpaper-refill/qa/demo-verdict
node scripts/local98/verdict-pairs.mjs demo "$dir"
node scripts/local98/letter-review/serve.mjs --dir "$dir" --port 47873
```

打开 http://127.0.0.1:47873/ ，依次评分、完成盲评、查看依据。按 Ctrl+C 停止服务，再执行以下命令。

```sh
node scripts/local98/verdict-pairs.mjs report "$dir/input.json" "$dir"
node --test scripts/local98/verdict-pairs.test.mjs
```

## 使用已有单次结果

按示例 `input.json` 的结构单独准备文件。仅使用经授权、核对归属并去标识的公开材料，人工检查正文中可能暴露身份或来源的线索。不要放入令牌、真实账号或未裁剪的网关响应。

- `approved: true` 表示准备者完成审核。用同一匿名 id 关联所有记录。提供 works、公开 profile、commits，按原回执填写 heliumMaxTokens（1024 或 1440）。
- results 用 A（Flash 原）、B（Helium 原）、C（Flash 增强）、D（Helium 增强）为键，三卡省略 A。保留原始 draft、校验后的 verdict、id、key、model、actual、http 和三项摘要。两个 Flash 记录的 key 都是 flash_C，分别来自原始、增强两轮。不要复制示例中的 synthetic 标记或伪造摘要。
- 模块用 behaviorFacts 和 choiceFacts 重建两组材料，均取 verdictPacket 的 C 条件。按原请求体重算 requestHash、payloadHash、promptHash，复核实际模型与引用。摘要用于发现错配，不能证明回执真实或语义成立。缺失、失败或错配的组不补生成。

```sh
input=.wallpaper-refill/qa/approved.json
dir=.wallpaper-refill/qa/review-01
node scripts/local98/verdict-pairs.mjs pack "$input" "$dir"
# 沿用上面的服务命令，在网页完成并揭晓后执行
node scripts/local98/verdict-pairs.mjs report "$input" "$dir"
```

仅在可信本机的 `.wallpaper-refill/` 内使用。禁止复用输出目录或覆盖报告。只给评审看网页，目录内的 reveal.json 含明文映射，deck.json 仅含模式、随机 ID 和正文。依据按模型引用的 E 编号列出，W 指作品顺序，H 指原行为摘要顺序，C 指提交编号。保留原始输入和 manifest.json 供复核。

report.json 按 fields 顺序记录五维评分。C−A、D−B 表示同模型增强材料后的分差，B−A、D−C 表示同材料改用 Helium 的分差。三卡只计算 D−B、D−C。单次配对分差不证明因果或总体偏好。
