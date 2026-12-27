import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProfileSearch } from "@/components/profile/ProfileSearch";
import { ProfileCuratorialHeader } from "@/components/profile/ProfileCuratorialHeader";
import { embeddedEdition, requestEdition } from "@/lib/annual/edition";
import { annualEntryYear, annualPath, annualRoute, annualSeasonYear, DAY_MS, untilAnnualMidnight } from "@/shared/annual";
import { profile, legacySoul } from "./fixtures/poster";

const id = "a".repeat(32);
const edition = {
  id,
  snapshot: {
    version: 1, login: "Sample", year: 2024, joined: "2024-01-01", contributions: [1],
    reviewed: 0, repositoryCount: 0, repositories: [],
  },
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("seasonal discovery and playback", () => {
  it.each([
    ["2025-01-31T16:00:00Z", 2024],
    ["2025-11-30T15:59:59.999Z", 2024],
    ["2025-11-30T16:00:00Z", 2025],
    ["2026-01-01T00:00:00Z", 2025],
  ])("retains only the active edition year at %s", (now, year) => {
    expect(annualSeasonYear(Date.parse(now))).toBe(year);
  });

  it.each([
    ["2024-11-30T15:59:59.999Z", null],
    ["2024-11-30T16:00:00.000Z", 2024],
    ["2024-12-31T16:00:00.000Z", 2024],
    ["2025-01-31T15:59:59.999Z", 2024],
    ["2025-01-31T16:00:00.000Z", null],
    ["2025-11-30T16:00:00.000Z", 2025],
  ])("limits only home/profile discovery at %s (UTC)", (now, year) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(now));
    expect(annualEntryYear()).toBe(year);
    expect(untilAnnualMidnight()).toBe(now.includes("59.999") ? 1 : DAY_MS);
    const search = renderToStaticMarkup(h(MemoryRouter, {}, h(ProfileSearch, {
      annualYear: annualEntryYear(), initialLogin: "https://github.com/sample/",
    })));
    const header = renderToStaticMarkup(h(ProfileCuratorialHeader, { profile, soul: legacySoul, onSoulReady: vi.fn() }));
    for (const markup of [search, header]) {
      if (year) expect(markup).toContain(`href="/year/${year}/@sample"`);
      else expect(markup).not.toContain("年度回顾");
    }
    const current = annualSeasonYear();
    expect(annualRoute(annualPath(current, id))).toEqual({ year: current, target: id, create: false });
  });

  it("prefers a valid search over the owner and never sends an invalid search to a different account", () => {
    const link = (initialLogin: string) => renderToStaticMarkup(h(MemoryRouter, {}, h(ProfileSearch, {
      annualOwner: "sample", annualYear: 2024, initialLogin,
    })));
    expect(link("")).toContain('href="/year/2024/@sample"');
    expect(link("https://github.com/octocat")).toContain('href="/year/2024/@octocat"');
    expect(link("not a login")).not.toContain('href="/year/');
  });

  it("only an explicit @login may create a film, including a login that looks like an ID", () => {
    expect(annualRoute("/year/2024/@" + id)?.create).toBe(true);
    expect(annualRoute("/year/2024/sample")).toBeNull();
    for (const name of ["../foo", "_bad", "test/", "test%0a", "x".repeat(40), "-a"]) {
      expect(annualRoute("/year/2024/@" + name + "/")).toBeNull();
    }
    expect(annualRoute("/year/2007/@" + id)).toBeNull();
    expect(annualRoute("/year/9999/@" + id)).toBeNull();
  });

  it("uses embedded data only for a matching snapshot, retries with GET and omits account credentials", async () => {
    const view = annualRoute(annualPath(2024, id))!;
    const create = annualRoute(annualPath(2024, "@sample"))!;
    expect(embeddedEdition(view, JSON.stringify(edition))).toEqual(edition);
    expect(embeddedEdition(create, JSON.stringify(edition))).toBeNull();
    expect(embeddedEdition(view, JSON.stringify({ ...edition, id: "b".repeat(32) }))).toBeNull();
    expect(embeddedEdition(view, "oops")).toBeNull();
    const signal = new AbortController().signal;
    const fetch = vi.fn().mockImplementation(async () => Response.json(edition));
    vi.stubGlobal("fetch", fetch);
    expect(await requestEdition(view, signal)).toEqual(edition);
    expect(fetch).toHaveBeenCalledWith("/api/year/2024/" + id, { credentials: "omit", signal });
    expect(await requestEdition(create, signal)).toEqual(edition);
    expect(fetch).toHaveBeenCalledWith("/api/year/2024/sample", expect.objectContaining({
      method: "POST", credentials: "omit", body: "{}", signal,
    }));
    await expect(requestEdition({ ...create, target: "other" }, signal)).rejects.toThrow("Invalid annual");
    fetch.mockResolvedValueOnce(Response.json({ error: "找不到这份年度回顾。" }, { status: 404 }));
    await expect(requestEdition(view, signal)).rejects.toThrow("找不到这份年度回顾");
  });
});
