import process from "node:process";
import { fileURLToPath } from "node:url";
import { prepareRelease } from "./release";

const [catalog, output, ...extra] = process.argv.slice(2);
if (!catalog || !output || extra.length) {
  console.error("用法：node --import tsx scripts/wallpapers/prepare.ts <审批目录.json> <发布包目录>");
  process.exitCode = 1;
} else {
  try {
    const root = fileURLToPath(new URL("../../", import.meta.url));
    const count = prepareRelease(catalog, output, root);
    console.log(`已校验并准备 ${count} 张发布素材。`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "素材准备失败");
    if (error instanceof Error && error.cause instanceof Error) console.error(error.cause.message);
    process.exitCode = 1;
  }
}
