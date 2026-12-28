import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { AnnualEdition } from "@/shared/annual";
import { annualMeta } from "@/shared/annual-meta";

const origin = "https://example.test";
const edition: AnnualEdition = {
  id: "8".repeat(32),
  snapshot: {
    version: 1, year: 2024, login: "octocat", joined: "2018-01-01", contributions: Array(36).fill(1),
    reviewed: 0, repositoryCount: 1, repositories: [{ name: "example-project", created: "2024-01-01", language: null }],
    nightSample: { sampled: 180, commits: 11, nights: 4 },
  },
};

describe("shared annual metadata", () => {
  it("provides every selector to crawlers in the built-in annual document, not just after mount", () => {
    const shell = readFileSync("year.html", "utf8");
    const { fields, cover, title, url } = annualMeta(edition, origin + "/year/2024/@octocat?test#day=8");
    expect(url).toBe(origin + "/year/2024/" + edition.id);
    expect(cover).toBe("horizon");
    expect(shell).toContain('<link rel="canonical"');
    expect(shell).toContain('<meta name="twitter:card" content="summary_large_image"');
    expect(shell).toContain('<meta property="og:image:width" content="1200"');
    expect(shell).toContain('<meta property="og:image:height" content="630"');
    for (const selector of Object.keys(fields)) {
      const attribute = selector.slice(5, -1);
      expect(shell.split("<meta " + attribute + " content=")).toHaveLength(2);
    }
    expect(fields['meta[property="og:title"]']).toBe(title);
    expect(fields['meta[property="og:url"]']).toBe(url);
    expect(fields['meta[property="og:image"]']).toBe(origin + "/annual-covers/horizon.jpg");
    expect(fields['meta[name="twitter:image"]']).toBe(fields['meta[property="og:image"]']);
    expect(fields['meta[name="twitter:description"]']).toContain("连续 36 天");
    expect(fields['meta[property="og:description"]']).toContain("5 个周末");
    expect(JSON.stringify(fields)).not.toMatch(/example-project|夜间|nightSample|#day|[?]test/);
  });

  it("describes the story of each account and keeps single or empty calendars out of comparisons", () => {
    function summary(contributions: number[], reviewed = 0, joined = "2018-01-01") {
      const snapshot = { ...edition.snapshot, contributions, reviewed, joined, nightSample: undefined };
      return annualMeta({ ...edition, snapshot }, origin).fields['meta[name="description"]'];
    }
    const summaries = [
      summary([0]),
      summary([0, 1]),
      summary([1, 1], 0, "2024-01-01"),
      summary([1, 1], 15),
      summary(Array.from({ length: 28 }, (_, day) => +(day % 7 === 5))),
      summary(Array.from({ length: 210 }, (_, day) => +(day % 7 === 0))),
      summary(Array.from({ length: 12 }, () => 2)),
    ];
    expect(summaries[0]).not.toContain("0 次");
    expect(summaries[1]).toContain("1 月 2 日");
    expect(summaries[2]).toContain("第一卷胶片");
    expect(summaries[3]).toContain("15 个");
    expect(summaries[4]).toContain("4 个周末");
    expect(summaries[5]).toContain("连续 30 周");
    for (const text of summaries) expect(text).not.toContain("我");
  });
});
