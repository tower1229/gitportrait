import path from "node:path";
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import type { Plugin } from "vite";
import { annualRoute, annualSeasonStatus, isAnnualSnapshot, type AnnualEdition } from "../../src/shared/annual.ts";
import { annualMeta } from "../../src/shared/annual-meta.ts";
import { annualCovers } from "../../src/shared/annual-theme.ts";

const covers = new Map([...new Set(Object.values(annualCovers))].map(name => [`/annual-covers/${name}.jpg`, name]));

function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

// Keep Vite's module graph and hot reload. Only fixed archive URLs need data before JS in development.
async function localEdition(pathname: string, api: string): Promise<AnnualEdition | number> {
  const route = annualRoute(pathname);
  if (!route) return 404;
  const { year, target: id, create } = route;
  const status = annualSeasonStatus(year);
  if (create || status !== 200) return status;
  try {
    const res = await fetch(api + "/api/year/" + year + "/" + id, { redirect: "error", signal: AbortSignal.timeout(2000) });
    if (!res.ok) return res.status === 404 || res.status === 410 ? res.status : 503;
    const edition = await res.json() as AnnualEdition;
    return edition?.id === id && isAnnualSnapshot(edition.snapshot, year) ? edition : 503;
  } catch {
    return 503;
  }
}

function embedEdition(html: string, edition: AnnualEdition, origin: string) {
  const { title, url, fields, cover } = annualMeta(edition, origin);
  const tags = new Map(Object.entries(fields));
  const data = JSON.stringify(edition).replaceAll("<", "\\u003c").replaceAll("&", "\\u0026");
  return html
    .replace(/<title>.*?<\/title>/, () => "<title>" + escapeHtml(title) + "</title>")
    .replace('<link rel="canonical"', () => '<link rel="canonical" href="' + escapeHtml(url) + '"')
    .replace(/<meta ((?:name|property)="[^"]+") content="[^"]*"/g, (tag, attr) => {
      const value = tags.get("meta[" + attr + "]");
      return value ? '<meta ' + attr + ' content="' + escapeHtml(value) + '"' : tag;
    })
    .replace(/<link [^>]*data-cover="([^"]+)"[^>]*>/g, (tag, key) =>
      key === cover ? tag.replace('media="not all"', 'fetchpriority="high"') : "")
    .replace('<div id="annual-data" hidden>', tag => tag + data);
}

// Social crawlers get a wide JPEG. The actual film still preloads only its original WebP.
export function annualPagePlugin(api: string) {
  function jpeg(root: string, name: string) {
    return sharp(path.join(root, "src/client/assets", name + ".webp"))
      .resize(1200, 630, { position: name === "horizon" ? "right" : "center" })
      .jpeg({ quality: 86, mozjpeg: true }).toBuffer();
  }
  return {
    name: "annual-page",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const pathname = req.url?.split("?")[0] ?? "";
        try {
          if (/^\/year\/[^/]+\/[^/]+\/?$/.test(pathname)) {
            const [shell, edition] = await Promise.all([
              readFile(path.join(server.config.root, "year.html"), "utf8")
                .then(html => server.transformIndexHtml("/year.html", html, req.url)),
              localEdition(pathname, api),
            ]);
            const origin = server.resolvedUrls?.local[0] ?? api;
            res.statusCode = typeof edition === "number" ? edition : 200;
            res.setHeader("Content-Type", "text/html; charset=utf-8");
            res.setHeader("Cache-Control", "no-store");
            if (res.statusCode === 503) res.setHeader("Retry-After", "5");
            res.end(typeof edition === "number" ? shell : embedEdition(shell, edition, origin));
            return;
          }
          const name = covers.get(pathname);
          if (!name) return next();
          const image = await jpeg(server.config.root, name);
          res.setHeader("Content-Type", "image/jpeg");
          res.end(image);
        } catch (error) {
          next(error);
        }
      });
    },
    async generateBundle() {
      for (const [url, name] of covers) {
        this.emitFile({ type: "asset", fileName: url.slice(1), source: await jpeg(process.cwd(), name) });
      }
    },
  } satisfies Plugin;
}
