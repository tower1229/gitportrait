import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { annualSeasonYear } from "../../src/shared/annual";

async function read(site: string, path: string) {
  const response = await fetch(new URL(path, site), { redirect: "error", signal: AbortSignal.timeout(12_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response;
}

async function verifyPage(site: string, path: string, entry: string) {
  const page = await (await read(site, path)).text();
  const html = readFileSync("dist/client/" + entry, "utf8");
  const assets = html.match(/\/assets\/[\w.-]+\.(?:css|js)\b/g);
  if (!assets?.length) throw new Error("Missing build assets");
  for (const asset of assets) {
    if (!page.includes(asset)) throw new Error("Stale HTML");
    const bytes = await (await read(site, asset)).arrayBuffer();
    if (!readFileSync("dist/client" + asset).equals(new Uint8Array(bytes))) throw new Error("Stale asset");
  }
}

export async function verifyProduction(site: string) {
  const health = await (await read(site, "/api/health")).json();
  if (!health || typeof health !== "object" || !("status" in health) || health.status !== "ok") {
    throw new Error("Worker unavailable");
  }
  await verifyPage(site, "/", "index.html");
  await verifyPage(site, `/year/${annualSeasonYear()}/@octocat`, "year.html");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { vars: { APP_URL } } = JSON.parse(readFileSync("wrangler.jsonc", "utf8"));
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      await verifyProduction(APP_URL);
      console.log("Production health, home and annual assets verified");
      break;
    } catch (error) {
      if (attempt === 6) throw error;
      await delay(10_000);
    }
  }
}
