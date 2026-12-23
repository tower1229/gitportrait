import { readFile } from "node:fs/promises";
import { build } from "esbuild";

function replaceOnce(source, before, after) {
  if (source.split(before).length !== 2) throw Error("实验构建找不到唯一锚点 " + before);
  return source.replace(before, after);
}

// Both substitutions live only in this in-memory browser build.
export async function bundle(entryPath) {
  const result = await build({
    entryPoints: [entryPath],
    bundle: true, minify: true, write: false, platform: "browser", target: "es2020",
    plugins: [{
      name: "local-focus-study",
      setup(api) {
        api.onLoad({ filter: /scripts\/wallpapers\/refill\/render\.ts$/ }, async ({ path }) => {
          const source = await readFile(path, "utf8");
          // Use the actual fixture, excluding the page's request loop.
          const end = source.indexOf("export type Render =");
          if (end < 0) throw Error("无法定位固定样本");
          return {
            contents: replaceOnce(source.slice(0, end), "const sample =", "export const sample ="),
            loader: "ts",
          };
        });
        api.onLoad({ filter: /src\/client\/lib\/poster\/background\.ts$/ }, async ({ path }) => {
          let contents = await readFile(path, "utf8");
          contents = replaceOnce(contents, "const photo = composition(picture, move);",
            "const photo = ctx.canvas.trialPhoto ?? composition(picture, move);");
          contents = replaceOnce(contents, "const cached = picture && previews.get(picture);",
            "const cached = !ctx.canvas.trialPhoto && picture && previews.get(picture);");
          contents = replaceOnce(contents, "if (picture && w <= 960)",
            "if (!ctx.canvas.trialPhoto && picture && w <= 960)");
          return { contents, loader: "ts" };
        });
      },
    }],
  });
  return result.outputFiles[0].contents;
}
