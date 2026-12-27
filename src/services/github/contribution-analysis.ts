import type { ProfileCalendarDay, ProfileCalendarWeek, ProfileYearlyPoint } from "@/shared/types/profile";
import type { RawGraphQLPrimaryUser, RawGraphQLYearCollection } from "./graphql-queries";

type Collection = RawGraphQLPrimaryUser["contributionsCollection"];

function classifyRhythm(
  calendarWeeks: ProfileCalendarWeek[],
  lastYearTotal: number,
  weekendRatioPct: number,
  activeWeeks: number,
  peakCount: number,
) {
  if (lastYearTotal === 0) return "静默潜伏型";
  if (weekendRatioPct >= 40) return "周末建造者";
  const meanWeek =
    calendarWeeks.reduce((s, w) => s + w.total, 0) /
    Math.max(calendarWeeks.length, 1);
  const weekVar =
    calendarWeeks.reduce((s, w) => s + (w.total - meanWeek) ** 2, 0) /
    Math.max(calendarWeeks.length, 1);
  const weekCv = meanWeek > 0 ? Math.sqrt(weekVar) / meanWeek : 0;
  if (activeWeeks >= 44 && weekCv < 0.85) return "稳态日更型";
  if (weekCv >= 1.15 && peakCount >= 20) return "脉冲爆发型";
  return activeWeeks >= 26 ? "波段推进型" : "间歇探索型";
}

function currentRun(allDays: ProfileCalendarDay[]) {
  let currentStreak = 0;
  for (let i = allDays.length - 1; i >= 0; i--) {
    if (allDays[i].count > 0) {
      currentStreak++;
    } else if (i === allDays.length - 1) {
      // Allow today to have 0 commits so far
      continue;
    } else {
      break;
    }
  }
  return currentStreak;
}

export function analyzeCalendar(collection: Collection) {
  const rawWeeks = collection.contributionCalendar.weeks || [];
  const calendarWeeks: ProfileCalendarWeek[] = [];
  const allDays: ProfileCalendarDay[] = [];

  for (const w of rawWeeks) {
    const days: ProfileCalendarDay[] = (w.contributionDays || []).map((d) => ({
      date: d.date,
      weekday: d.weekday,
      count: d.contributionCount || 0,
    }));
    const weekTotal = days.reduce((s, d) => s + d.count, 0);
    calendarWeeks.push({ days, total: weekTotal });
    allDays.push(...days);
  }

  let longestStreak = 0;
  let runningStreak = 0;
  let longestBreak = 0;
  let runningBreak = 0;
  let activeDays = 0;
  let weekendContribs = 0;
  let lastYearTotal = 0;
  let peakDay = { date: "", count: 0 };

  for (const d of allDays) {
    lastYearTotal += d.count;
    if (d.weekday === 0 || d.weekday === 6) weekendContribs += d.count;
    if (d.count > peakDay.count) {
      peakDay = { date: d.date, count: d.count };
    }
    if (d.count > 0) {
      activeDays++;
      runningStreak++;
      if (runningStreak > longestStreak) longestStreak = runningStreak;
      if (runningBreak > longestBreak) longestBreak = runningBreak;
      runningBreak = 0;
    } else {
      runningStreak = 0;
      if (activeDays > 0) runningBreak++;
    }
  }

  const activeWeeks = calendarWeeks.filter((w) => w.total > 0).length;
  const weekendRatioPct =
    lastYearTotal > 0 ? Math.round((weekendContribs / lastYearTotal) * 100) : 0;
  const currentStreak = currentRun(allDays);
  const rhythmTypeZh = classifyRhythm(calendarWeeks, lastYearTotal, weekendRatioPct, activeWeeks, peakDay.count);
  return {
    calendarWeeks,
    rhythm: {
      lastYearTotal,
      activeDays,
      activeWeeks,
      longestStreak,
      currentStreak,
      longestBreak,
      peakDay,
      weekendRatioPct,
      rhythmTypeZh,
    },
  };
}

function yearPoint(year: number, col: RawGraphQLYearCollection, fallbackTotal = 0): ProfileYearlyPoint {
  return {
    year,
    total: col.contributionCalendar?.totalContributions ?? fallbackTotal,
    commits: col.totalCommitContributions ?? 0,
    prs: col.totalPullRequestContributions ?? 0,
    issues: col.totalIssueContributions ?? 0,
    reviews: col.totalPullRequestReviewContributions ?? 0,
  };
}

export function analyzeCareer(
  collection: Collection,
  yearlyMap: Record<string, RawGraphQLYearCollection | undefined> | null,
  yearsQueried: number[],
  nowMs: number,
  lastYearTotal: number,
) {
  const yearlyTrend: ProfileYearlyPoint[] = [];
  if (yearlyMap && yearsQueried.length > 0) {
    for (const y of yearsQueried) {
      const col = yearlyMap[`y${y}`];
      if (!col) continue;
      yearlyTrend.push(yearPoint(y, col));
    }
    yearlyTrend.sort((a, b) => a.year - b.year);
  } else {
    yearlyTrend.push(yearPoint(new Date(nowMs).getUTCFullYear(), collection, lastYearTotal));
  }

  const careerTotal = yearlyTrend.reduce((s, y) => s + y.total, 0);
  const careerCommits = yearlyTrend.reduce((s, y) => s + y.commits, 0);
  const careerPRs = yearlyTrend.reduce((s, y) => s + y.prs, 0);
  const careerIssues = yearlyTrend.reduce((s, y) => s + y.issues, 0);
  const careerReviews = yearlyTrend.reduce((s, y) => s + y.reviews, 0);

  const peakYear =
    yearlyTrend.length > 0
      ? yearlyTrend.reduce((best, cur) => (cur.total > best.total ? cur : best))
      : null;
  return {
    yearlyTrend,
    peakYear,
    totals: { careerTotal, careerCommits, careerPRs, careerIssues, careerReviews },
  };
}
