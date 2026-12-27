import type { Context } from "hono";
import { logWarn } from "@/api/utils/logger";
import { readEdition } from "@/services/annual/archive";
import { annualRoute, annualSeasonStatus, type AnnualEdition } from "@/shared/annual";
import { annualMeta } from "@/shared/annual-meta";
import type { Bindings } from "@/shared/types/bindings";

/** Printed links need neither a session nor GitHub. Inline the small snapshot to save one round trip. */
export async function annualPage(c: Context<{ Bindings: Bindings }>) {
  const url = new URL(c.req.url);
  const route = annualRoute(url.pathname);
  const status = route ? annualSeasonStatus(route.year) : 404;
  const [shell, edition] = await Promise.all([
    c.env.ASSETS.fetch(new Request(new URL("/year", url))).catch(() => null),
    route && status === 200 && !route.create ? readEdition(c.env.R2, route.year, route.target).catch(() => {
      // The browser can still retry the read-only API if storage is temporarily unavailable.
      logWarn("annual.page.read_failed");
      return undefined;
    }) : null,
  ]);
  if (!shell?.ok) {
    logWarn("annual.page.shell_unavailable", { status: shell?.status });
    return c.text("暂时无法打开放映页，请稍后刷新。", 503, { "Cache-Control": "no-store", "Retry-After": "5" });
  }
  if (status !== 200) return errorPage(shell, status);
  if (edition === undefined) return errorPage(shell, 503);
  if (route && annualSeasonStatus(route.year) === 410) return errorPage(shell, 410);
  if (!route?.create && !edition) return errorPage(shell, 404);
  return renderAnnualPage(shell, edition, url.origin);
}

function errorPage(shell: Response, status: 404 | 410 | 503) {
  const headers = new Headers({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
  if (status === 503) headers.set("Retry-After", "5");
  return new Response(shell.body, { status, headers });
}

function renderAnnualPage(shell: Response, edition: AnnualEdition | null, origin: string) {
  let body = shell.body;
  if (edition) {
    const { title, fields, cover, url } = annualMeta(edition, origin);
    const rewriter = new HTMLRewriter()
      .on("link[data-cover]", { element(el) {
        if (el.getAttribute("data-cover") === cover) {
          el.removeAttribute("media");
          el.setAttribute("fetchpriority", "high");
        } else {
          el.remove();
        }
      } })
      .on("title", { element: el => { el.setInnerContent(title); } })
      .on('link[rel="canonical"]', { element: el => { el.setAttribute("href", url); } })
      .on("#annual-data", { element: el => { el.setInnerContent(JSON.stringify(edition)); } });
    for (const [selector, value] of Object.entries(fields)) {
      rewriter.on(selector, { element: el => { el.setAttribute("content", value); } });
    }
    body = rewriter.transform(shell).body;
  }
  return new Response(body, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" },
  });
}
