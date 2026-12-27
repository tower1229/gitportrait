import "./styles/global.css";
import { createRoot } from "react-dom/client";
import { ANNUAL_EXPIRED, ANNUAL_UPCOMING, annualPath, annualRoute, annualSeasonStatus, type AnnualEdition } from "@/shared/annual";
import { watchAnnualDay } from "@/hooks/use-annual-year";
import { annualMeta } from "@/shared/annual-meta";
import { AnnualRequestError, embeddedEdition, requestEdition } from "@/lib/annual/edition";
import { AnnualPage, AnnualState } from "./pages/AnnualPage";

const root = createRoot(document.getElementById("root")!);

function inSeason(year: number) {
  const status = annualSeasonStatus(year);
  if (status === 200) return true;
  const message = status === 410 ? ANNUAL_EXPIRED : ANNUAL_UPCOMING;
  root.render(<AnnualState message={message} />);
  return false;
}

function project(edition: AnnualEdition) {
  const { id, snapshot } = edition;
  const { year } = snapshot;
  if (!inSeason(year)) return;
  const path = annualPath(year, id);
  if (window.location.pathname !== path) history.replaceState(null, "", path + window.location.hash);
  const url = window.location.origin + path;
  const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (canonical?.href !== url) {
    const meta = annualMeta(edition, window.location.origin);
    document.title = meta.title;
    canonical?.setAttribute("href", url);
    for (const [selector, value] of Object.entries(meta.fields)) {
      document.querySelector(selector)?.setAttribute("content", value);
    }
  }
  root.render(<AnnualPage snapshot={snapshot} url={url} hash={window.location.hash} />);
  // Recheck when resuming a suspended page or restoring it from the back/forward cache.
  const stop = watchAnnualDay(() => {
    if (!inSeason(year)) stop();
  });
}

async function openFilm() {
  const route = annualRoute(window.location.pathname);
  if (!route) {
    root.render(<AnnualState message="这个年度回顾地址无效。" />);
    return;
  }
  if (!inSeason(route.year)) return;
  const stored = embeddedEdition(route, document.getElementById("annual-data")?.textContent);
  if (stored) return project(stored);

  root.render(<AnnualState loading message={route.create ? "正在冲洗这一年的公开记录…" : "正在装入年度胶片…"} />);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    project(await requestEdition(route, controller.signal));
  } catch (error) {
    const message = error instanceof AnnualRequestError ? error.message : "暂时无法打开这卷胶片，请稍后重试。";
    root.render(<AnnualState message={message} onRetry={openFilm} />);
  } finally {
    clearTimeout(timeout);
  }
}

void openFilm();
