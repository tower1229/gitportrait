/* global console, process, URL */
// Keep this entry runnable before npm ci. Do not import the server or load .dev.vars.
import { statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const qa = ".wallpaper-refill/qa/final";
const tools = ["vite", "tsx", "miniflare", "drizzle-kit", "concurrently", "sharp"];

export async function verifyPhotos() {
  // The normal tsx loader creates a persistent cache even for read-only imports.
  const previous = process.env.TSX_DISABLE_CACHE;
  process.env.TSX_DISABLE_CACHE = "1";
  try {
    const { tsImport } = await import("tsx/esm/api");
    const { readLocal98 } = await tsImport("../wallpapers/local98.ts", import.meta.url);
    await readLocal98(root, { readOnly: true });
  } finally {
    if (previous === undefined) delete process.env.TSX_DISABLE_CACHE;
    else process.env.TSX_DISABLE_CACHE = previous;
  }
}

export async function inspectLocal98({
  node = process.versions.node,
  env = process.env,
  has = file => statSync(join(root, file), { throwIfNoEntry: false })?.isFile(),
  verify = verifyPhotos,
} = {}) {
  const lines = ["local98 离线预检（只读，不读取 .dev.vars 内容，不探测端口或外部服务）"];
  const [major, minor] = node.split(".").map(Number);
  const supported = (major === 22 && minor >= 12) || major > 22;
  const missing = tools.filter(name => !has("node_modules/" + name + "/package.json"));
  const ready = supported && !missing.length;
  if (!supported) lines.push("[阻塞] 请使用 Node >=22.12（推荐 24），再执行 npm ci。");
  if (missing.length) lines.push("[阻塞] 缺少 " + missing.join(", ") + "。在新克隆根目录执行 npm ci（含开发依赖）。");
  if (ready) lines.push("[源码] 关键工具已安装。运行 npm run test:98 构建 Worker 并测试，无需图库或密钥。");
  lines.push("[客户端] npm run dev:client -- --host 127.0.0.1，仅预览前端。无原型图库时使用内置照片。");

  let photos = false;
  if (!has(qa + "/evidence.sha256")) {
    lines.push("[图库] 未找到 " + qa + "/evidence.sha256。dev:98 无法启动，需在持有冻结原图和证据的工作区复验。");
  } else if (ready) {
    try {
      await verify();
      photos = true;
      lines.push("[图库] 98 张原图和构图校验通过。");
    } catch {
      lines.push("[图库] 校验失败。请检查冻结清单、构图、原图、衍生文件和 sharp 安装，保留现有证据。");
    }
  } else {
    lines.push("[图库] 发现证据索引，修复环境后重新预检。");
  }

  const vars = has(".dev.vars");
  lines.push("[公开资料] " + (vars ? "发现 .dev.vars，未核实配置。" : "缺少 .dev.vars。") +
    "未缓存的查询需要该文件中的 GITHUB_TOKENS 和 GitHub 网络访问。贡献日历匿名获取。");
  lines.push("[判词] 新生成需要联网访问 Vercel AI Gateway，并在进程环境或 .dev.vars 设置 AI_GATEWAY_API_KEY。");
  const mode = env.LOCAL98_SOUL_MODE ?? "free";
  if (mode === "flash") lines.push("[付费] 检测到 flash。未经授权请勿使用，启动前设 LOCAL98_SOUL_MODE=free。");
  else if (mode !== "free") lines.push("[配置] LOCAL98_SOUL_MODE 无效，API 无法启动。请改为 free。");
  lines.push("[内置照片和公开 API] 配好凭据后执行 LOCAL98_SOUL_MODE=free npm run dev:public，无需冻结图库。");
  if (photos) {
    lines.push("[仅图库客户端] npm run dev:98");
    lines.push("[完整体验] 确认凭据及网络后执行 LOCAL98_SOUL_MODE=free npm run dev:98:full。");
  }
  lines.push("dev:public 和 dev:98:full 均使用 http://127.0.0.1:47867/（本机 API 8797），请择一启动。");
  return { exitCode: ready ? 0 : 1, report: lines.join("\n") };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { exitCode, report } = await inspectLocal98();
  console.log(report);
  process.exitCode = exitCode;
}
