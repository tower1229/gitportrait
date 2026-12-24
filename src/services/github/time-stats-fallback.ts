import type { CommitDetailData, TimeStatsData } from "@/shared/types";
import { buildCommitActivityFromCommits } from "./commit-activity-aggregator";

export function filterCommitsByRepo(
  commitsData: CommitDetailData[],
  repository: string
): CommitDetailData[] {
  return commitsData.filter((commit) => commit.repository === repository);
}

/**
 * When REST activity_commits failed, try building activity from user-level search commits.
 */
export function tryBuildActivityFromCommitsFallback(
  repository: string,
  commitsData: CommitDetailData[]
): Pick<TimeStatsData, "commitActivity"> | null {
  const subset = filterCommitsByRepo(commitsData, repository);
  if (subset.length === 0) {
    return null;
  }

  const commitActivity = buildCommitActivityFromCommits(subset);
  const hasDays = commitActivity.some((week) =>
    week.days?.some((day) => day > 0)
  );
  if (!hasDays) {
    return null;
  }

  return { commitActivity };
}
