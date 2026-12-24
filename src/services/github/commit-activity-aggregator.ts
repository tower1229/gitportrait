import type { CommitActivityWeek, CommitDetailData } from "@/shared/types";

/** Sunday 00:00:00 UTC for the week containing `dateMs`. */
export function getWeekStartUnixSeconds(dateMs: number): number {
  const date = new Date(dateMs);
  const utc = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate()
  );
  const day = new Date(utc).getUTCDay();
  const diffToSunday = day;
  return Math.floor((utc - diffToSunday * 86_400_000) / 1000);
}

function getCommitTimestampMs(commit: CommitDetailData): number | null {
  const raw = commit.author?.date ?? commit.committer?.date;
  if (!raw) {
    return null;
  }
  const ms = Date.parse(raw);
  return Number.isNaN(ms) ? null : ms;
}

/**
 * Build GitHub-compatible commit_activity weeks from commit list (UTC, Sunday week start).
 */
export function buildCommitActivityFromCommits(
  commits: CommitDetailData[]
): CommitActivityWeek[] {
  const weekMap = new Map<number, number[]>();

  for (const commit of commits) {
    const ts = getCommitTimestampMs(commit);
    if (ts === null) {
      continue;
    }

    const weekStart = getWeekStartUnixSeconds(ts);
    let days = weekMap.get(weekStart);
    if (!days) {
      days = [0, 0, 0, 0, 0, 0, 0];
      weekMap.set(weekStart, days);
    }

    const date = new Date(ts);
    const dayIndex = date.getUTCDay();
    days[dayIndex] += 1;
  }

  const weeks: CommitActivityWeek[] = [];
  for (const [week, days] of weekMap.entries()) {
    const total = days.reduce((sum, count) => sum + count, 0);
    weeks.push({ week, days, total });
  }

  weeks.sort((a, b) => a.week - b.week);
  return weeks;
}

export function repoHasCommitActivityFromWeeks(
  weeks: CommitActivityWeek[]
): boolean {
  return weeks.some((week) => week.days?.some((day) => day > 0));
}
