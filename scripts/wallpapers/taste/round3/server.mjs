import { pathToFileURL } from "node:url";
import console from "node:console";
import process from "node:process";
import { startSingleTasteServer } from "../server.mjs";

const ROUND = {
  version: 3,
  segments: ["round3"],
  ids: Array.from({ length: 50 }, (_, i) => `t${String(i + 1).padStart(2, "0")}`),
  variants: ["original", "strict"],
};

export async function startTasteServer({ root = process.cwd(), demo = false, port = demo ? 47866 : 47865 } = {}) {
  return startSingleTasteServer({ root, demo, port }, ROUND);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 1 || args[0] !== "--demo")) {
    throw new Error("Usage: node scripts/wallpapers/taste/round3/server.mjs [--demo]");
  }
  const demo = args.includes("--demo");
  const server = await startTasteServer({ demo });
  const { address, port } = server.address();
  console.log(`${demo ? "演示" : "正式"} http://${address}:${port}/  PID ${process.pid}  Ctrl+C 停止，重启请重新运行同一命令。`);
}
