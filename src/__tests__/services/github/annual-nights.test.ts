import { afterEach, describe, expect, it, vi } from "vitest";
import { sampleNights } from "@/services/github/annual-nights";

const id = "owner";
function commit(oid: string, date: string, author = id) {
  return { oid, author: { user: { id: author }, date } };
}

function repo(nodes: unknown[], overrides = {}) {
  return {
    visibility: "PUBLIC", isFork: false, owner: { id }, ...overrides,
    defaultBranchRef: { target: { history: { nodes } } },
  };
}

async function sample(nodes: unknown[]) {
  const fetch = vi.fn().mockResolvedValue(Response.json({ data: { node: { repositories: { nodes } } } }));
  vi.stubGlobal("fetch", fetch);
  const result = await sampleNights(id, "2024-01-01", "2024-12-31", "service", new AbortController().signal);
  expect(fetch).toHaveBeenCalledOnce();
  const { query } = JSON.parse(fetch.mock.calls[0][1].body);
  expect(query).toContain("first: 3, ownerAffiliations: [OWNER], visibility: PUBLIC, isFork: false");
  expect(query).toContain("history(first: 60, author: { id: $id }");
  expect(query).not.toMatch(/email|message|authoredDate/);
  return result;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("public night sample", () => {
  it("uses the recorded offset, folds midnight into the preceding night and respects both boundaries", async () => {
    const result = await sample([repo([
      commit("a", "2024-02-29T22:00:00+08:00"), commit("b", "2024-03-01T04:59:59+08:00"),
      commit("c", "2024-03-01T05:00:00+08:00"), commit("d", "2024-02-29T21:59:59+0800"),
      commit("e", "2024-03-01T23:00:00-05:30"), commit("f", "2024-01-01T01:05:00+03:00"),
    ])]);
    expect(result).toEqual({ sampled: 5, commits: 3, nights: 2 });
  });

  it("counts New Year's Eve once, including the following morning and both ends of the offset range", async () => {
    const result = await sample([repo([
      commit("last-year", "2024-01-01T04:59:59+14:00"),
      commit("first-day", "2024-01-01T05:00:00+14:00"),
      commit("evening", "2024-12-31T23:30:00-08:00"),
      commit("morning", "2025-01-01T04:59:59-08:00"),
      commit("other-zone", "2025-01-01T01:00:00+08:00"),
      commit("next-day", "2025-01-01T05:00:00+14:00"),
    ])]);
    expect(result).toEqual({ sampled: 4, commits: 3, nights: 1 });
  });

  it("drops duplicate commits, private or foreign data and ambiguous, invalid or out-of-year timestamps", async () => {
    const night = "2024-03-01T22:05:00";
    const local = night + "+02:00";
    const other = [commit("other", local)];
    const records = [
      commit("valid", local), commit("valid", local), commit("wrong", local, "other"), { oid: "no", author: null },
      commit("outside", "2023-12-31T23:00:00-08:00"), commit("future", "2025-01-01T05:00:00+08:00"),
      commit("invalid", "2024-02-30T22:00:00+09:00"),
      ...["", "Z", "-00:00", "-0000", "+14:30", "+21:00"].map(zone => commit("bad" + zone, night + zone)),
    ];
    expect(await sample([repo(records), repo(other, { visibility: "PRIVATE" }), repo(other, { isFork: true })]))
      .toEqual({ sampled: 1, commits: 1, nights: 1 });
    expect(await sample([repo(other, { owner: { id: "elsewhere" } }), repo([commit("noon", "2024-02-29T12:00:00+08:00")])]))
      .toBeUndefined();
  });

  it("omits the chapter when GitHub is unavailable, with no credentials or raw errors in logs", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("private data")));
    expect(await sampleNights(id, "2024-01-01", "2024-12-31", "private-token", new AbortController().signal))
      .toBeUndefined();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("annual.nights.unavailable"));
    expect(JSON.stringify(warn.mock.calls)).not.toContain("private");
  });
});
