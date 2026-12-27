import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { ANNUAL_EXPIRED, annualPath, annualRetiresAt } from "@/shared/annual";

const render = vi.hoisted(() => vi.fn<(element: ReactElement) => void>());
vi.mock("react-dom/client", () => ({ createRoot: () => ({ render }) }));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

it.each(["midnight", "pageshow", "visibilitychange"])("retires an already open page on %s", async event => {
  vi.useFakeTimers();
  const year = 2024;
  const cutoff = annualRetiresAt(year);
  vi.setSystemTime(cutoff - 1000);
  const id = "a".repeat(32);
  const snapshot = {
    version: 1, login: "octocat", year, joined: "2022-01-01", contributions: [1, 3],
    repositoryCount: 0, reviewed: 0, repositories: [],
  };
  const href = "https://example.test" + annualPath(year, id);
  const window = Object.assign(new EventTarget(), { location: new URL(href + "#day=2") });
  const document = Object.assign(new EventTarget(), {
    getElementById: () => ({ textContent: JSON.stringify({ id, snapshot }) }),
    querySelector: () => ({ href }),
  });
  const fetch = vi.fn();
  vi.stubGlobal("window", window);
  vi.stubGlobal("document", document);
  vi.stubGlobal("fetch", fetch);
  await import("@/client/annual");
  const page = () => renderToStaticMarkup(render.mock.lastCall![0]);
  expect(page()).toContain("你选中的日期");
  if (event === "midnight") vi.advanceTimersByTime(1100);
  else {
    vi.setSystemTime(cutoff);
    (event === "pageshow" ? window : document).dispatchEvent(new Event(event));
  }
  expect(page()).toContain(ANNUAL_EXPIRED);
  expect(page()).not.toContain("octocat");
  window.dispatchEvent(new Event("pageshow"));
  expect(render).toHaveBeenCalledTimes(2);
  expect(vi.getTimerCount()).toBe(0);
  expect(fetch).not.toHaveBeenCalled();
});
