import { describe, it, expect } from "vitest";
import {
  buildCommitActivityFromCommits,
  getWeekStartUnixSeconds,
  repoHasCommitActivityFromWeeks,
} from "@/services/github/commit-activity-aggregator";
import type { CommitDetailData } from "@/shared/types";

function commitAt(iso: string, repository = "owner/repo"): CommitDetailData {
  return {
    sha: `sha-${iso}`,
    message: "msg",
    author: { name: "a", email: "a@x.com", date: iso },
    committer: { name: "a", email: "a@x.com", date: iso },
    repository,
  };
}

describe("buildCommitActivityFromCommits", () => {
  it("returns empty array for no commits", () => {
    expect(buildCommitActivityFromCommits([])).toEqual([]);
    expect(repoHasCommitActivityFromWeeks([])).toBe(false);
  });

  it("aggregates commits into Sunday-based UTC weeks", () => {
    const weeks = buildCommitActivityFromCommits([
      commitAt("2024-01-07T12:00:00Z"),
      commitAt("2024-01-08T12:00:00Z"),
      commitAt("2024-01-14T10:00:00Z"),
    ]);

    expect(weeks.length).toBe(2);
    const w1 = weeks.find((w) => w.total === 2);
    const w2 = weeks.find((w) => w.total === 1);
    expect(w1).toBeDefined();
    expect(w2).toBeDefined();
    expect(w1!.days[0]).toBe(1);
    expect(w1!.days[1]).toBe(1);
    expect(w2!.days[0]).toBe(1);
  });

  it("uses Sunday as week start (unix seconds)", () => {
    const sunday = Date.parse("2024-06-02T15:00:00Z");
    expect(getWeekStartUnixSeconds(sunday)).toBe(
      Math.floor(Date.parse("2024-06-02T00:00:00Z") / 1000)
    );
    const monday = Date.parse("2024-06-03T15:00:00Z");
    expect(getWeekStartUnixSeconds(monday)).toBe(
      Math.floor(Date.parse("2024-06-02T00:00:00Z") / 1000)
    );
  });
});
