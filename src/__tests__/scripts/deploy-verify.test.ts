import { afterEach, expect, it, vi } from "vitest";
import { verifyProduction } from "../../../scripts/deploy/verify";

vi.mock("node:fs", () => ({
  readFileSync: (file: string) => file.endsWith(".html")
    ? `/assets/${file.includes("year") ? "year" : "main"}.js` : Buffer.from("code"),
}));
afterEach(() => vi.unstubAllGlobals());

it.each(["ok", "old page", "wrong file"])("checks the annual release after the homepage passes (%s)", async scenario => {
  vi.stubGlobal("fetch", async ({ pathname }: URL) => {
    if (pathname === "/api/health") return Response.json({ status: "ok" });
    if (pathname === "/") return new Response("/assets/main.js");
    if (pathname.startsWith("/year/")) return new Response(scenario === "old page" ? "old" : "/assets/year.js");
    if (pathname === "/assets/year.js" && scenario === "wrong file") return new Response("error page");
    return new Response("code");
  });
  const result = verifyProduction("https://example.org");
  if (scenario === "ok") await expect(result).resolves.toBeUndefined();
  else await expect(result).rejects.toThrow(scenario === "old page" ? "Stale HTML" : "Stale asset");
});
