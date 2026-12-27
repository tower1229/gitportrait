import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const { WORKER_ORIGIN: origin, EDGE_ORIGIN_SECRET: secret } = process.env;
if (!origin || !origin.startsWith("https://") || new URL(origin).origin !== origin ||
    !secret || !/^[a-f0-9]{64}$/.test(secret)) {
  throw new Error("Provide WORKER_ORIGIN (HTTPS origin) and EDGE_ORIGIN_SECRET (32 random bytes as hex)");
}
if (!process.argv[2]) throw new Error("Pass the path of the official Makers CLI JavaScript entry");
const cli = resolve(process.argv[2]);

// A fresh directory prevents stale files or Wrangler state from entering the upload.
const root = mkdtempSync("dist/makers-");
const client = join(root, "site");
cpSync("dist/client", client, {
  recursive: true,
  // Makers serves static files before functions. R2 owns the live manifest.
  filter: path => !/(?:^|[/\\])(?:_headers|wallpapers\.json)$/.test(path),
});

// The CLI discovers functions by scanning each entry for onRequest before bundling.
for (const route of ["api/[[path]]", "p/[[path]]", "year/[[path]]", "static/wall/[[path]]", "wallpapers.json"]) {
  const entry = join(root, "edge-functions", route + ".ts");
  mkdirSync(dirname(entry), { recursive: true });
  cpSync("src/makers/origin.ts", entry);
}

// Translate the site's security and cache policy from Cloudflare's _headers format.
const headers: { source: string; headers: { key: string; value: string }[] }[] = [];
for (const raw of readFileSync("dist/client/_headers", "utf8").split(/\r?\n/)) {
  const line = raw.trim();
  if (!line || line.startsWith("#") || line === "! Content-Security-Policy") continue;
  if (line.startsWith("/")) {
    headers.push({ source: line, headers: [] });
    continue;
  }
  const split = line.indexOf(":");
  const rule = headers.at(-1);
  if (!rule || split < 1) throw new Error("Invalid _headers rule");
  rule.headers.push({ key: line.slice(0, split), value: line.slice(split + 1).trim() });
}
writeFileSync(join(root, "edgeone.json"), JSON.stringify({
  outputDirectory: "site",
  rewrites: [{ source: "/*", destination: "/index.html" }],
  headers,
}, null, 2));
const envFile = join(root, ".env");
try {
  // Only these two values are needed in the server bundle. Never copy the project's .env.
  writeFileSync(envFile, `WORKER_ORIGIN=${origin}\nEDGE_ORIGIN_SECRET=${secret}\n`, { mode: 0o600 });
  for (const command of ["validate", "build", "generate-routes"]) {
    execFileSync(process.execPath, [cli, command], { cwd: root, stdio: ["ignore", "inherit", "inherit"] });
  }
} finally {
  unlinkSync(envFile);
}

const bundle = join(root, ".edgeone");
// Makers 1.0.5 drops the dot only in the route regex, not in the compiled handler.
for (const filename of ["routes.json", "edge-functions/config.json"]) {
  const path = join(bundle, filename);
  const config: { routes: { src?: string; "server-name"?: string }[] } =
    JSON.parse(readFileSync(path, "utf8"));
  const routes = config.routes.filter(rule => filename !== "routes.json" || rule["server-name"] === "edge");
  for (const route of routes) {
    if (route.src === "^/wallpapersjson$") route.src = "^/wallpapers[.]json$";
  }
  const matches = (url: string) => routes.some(rule => rule.src && new RegExp(rule.src).test(url));
  if (!["/api/health", "/p/sample", "/year/2026/sample", "/static/wall/sample.jpg", "/wallpapers.json"].every(matches) ||
      ["/", "/assets/app.js", "/wallpapersjson", "/wallpapersXjson"].some(matches)) {
    throw new Error("Unexpected Makers routing table: " + filename);
  }
  writeFileSync(path, JSON.stringify(config, null, 2));
}
if (!readFileSync(join(bundle, "edge-functions/index.js"), "utf8").includes(secret)) {
  throw new Error("Makers did not provision the server environment");
}
console.log(bundle);
