import { describe, it, expect } from "vitest";
import { selectTimeStatsRepos } from "@/services/github/time-stats-repo-selection";
import type { CommitDetailData, RepositoryDetailData } from "@/shared/types";

function commit(repo: string, date = "2024-01-01T10:00:00Z"): CommitDetailData {
  return {
    sha: `${repo}-${date}`,
    message: "test",
    author: { name: "a", email: "a@example.com", date },
    committer: { name: "a", email: "a@example.com", date },
    repository: repo,
  };
}

describe("selectTimeStatsRepos", () => {
  it("prioritizes commits Top-N over recent repos", () => {
    const commits = [
      commit("owner/lingxi"),
      commit("owner/lingxi"),
      commit("owner/lingxi"),
      commit("owner/other"),
    ];
    const recentRepos: RepositoryDetailData[] = [
      {
        fullName: "owner/recent-only",
        name: "recent-only",
        pushedAt: Date.now(),
      } as RepositoryDetailData,
    ];

    const result = selectTimeStatsRepos({
      commits,
      recentRepos,
      maxRepos: 2,
    });

    expect(result.map((repo) => repo.full_name)).toEqual([
      "owner/lingxi",
      "owner/other",
    ]);
    expect(result[0].source).toBe("commits");
  });

  it("fills remaining slots from recent repositories", () => {
    const commits = [commit("owner/top")];
    const recentRepos: RepositoryDetailData[] = [
      { fullName: "owner/recent-a", name: "a", pushedAt: 3 } as RepositoryDetailData,
      { fullName: "owner/recent-b", name: "b", pushedAt: 2 } as RepositoryDetailData,
    ];

    const result = selectTimeStatsRepos({
      commits,
      recentRepos,
      maxRepos: 3,
    });

    expect(result.map((repo) => repo.full_name)).toEqual([
      "owner/top",
      "owner/recent-a",
      "owner/recent-b",
    ]);
    expect(result[1].source).toBe("recent");
  });

  it("prioritizes private recent repositories when filling remaining slots", () => {
    const commits = [commit("owner/top")];
    const recentRepos: RepositoryDetailData[] = [
      {
        fullName: "owner/public-recent",
        name: "public-recent",
        pushedAt: 100,
        private: false,
      } as RepositoryDetailData,
      {
        fullName: "owner/private-repo",
        name: "private-repo",
        pushedAt: 1,
        private: true,
      } as RepositoryDetailData,
    ];

    const result = selectTimeStatsRepos({
      commits,
      recentRepos,
      maxRepos: 2,
    });

    expect(result.map((repo) => repo.full_name)).toEqual([
      "owner/top",
      "owner/private-repo",
    ]);
  });
});
