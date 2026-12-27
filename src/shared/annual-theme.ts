import { DAY_MS, type AnnualSnapshot } from "./annual.ts";

export interface AnnualFeature {
  kind: "streak" | "month" | "weekend" | "review" | "debut" | "single" | "moments" | "empty";
}

// The document preload and the mounted film must request the same asset.
export const annualCovers = {
  streak: "horizon", month: "skyline", weekend: "alpine", review: "signal",
  debut: "temple", single: "alpine", moments: "skyline", empty: "temple",
} as const satisfies Record<AnnualFeature["kind"], string>;

export function accountDays({ year, joined, contributions }: AnnualSnapshot) {
  return contributions.length + (Date.UTC(year, 0, 1) - Date.parse(joined)) / DAY_MS;
}

interface Run {
  start: number;
  end: number;
  length: number;
}

/** Weeks start on Monday. Only actual contributions inside the snapshot count, even in partial weeks. */
export function annualRhythm({ year, contributions }: AnnualSnapshot) {
  const firstWeekday = (new Date(Date.UTC(year, 0, 1)).getUTCDay() + 6) % 7;
  const weekdays = Array<number>(7).fill(0);
  const runs: Run[] = [];
  const weekendPairs: { week: number; saturday: boolean; sunday: boolean }[] = [];
  let weeks: Run = { start: 0, end: 0, length: 0 };
  let longestWeeks = weeks;
  let previousWeek = -2;
  let total = 0, active = 0, weekendDays = 0;
  const records = contributions.map((count, index) => {
    const weekday = (firstWeekday + index) % 7;
    const week = Math.floor((firstWeekday + index) / 7);
    total += count;
    weekdays[weekday] += count;
    if (!count) return { index, weekday, count, active, total, streak: 0 };
    active++;

    if (weekday >= 5) {
      weekendDays++;
      const previous = weekendPairs.at(-1);
      if (previous?.week === week) previous.sunday = true;
      else weekendPairs.push({ week, saturday: weekday === 5, sunday: weekday === 6 });
    }
    if (week !== previousWeek) {
      weeks = week === previousWeek + 1
        ? { start: weeks.start, end: index, length: weeks.length + 1 }
        : { start: index, end: index, length: 1 };
      if (weeks.length > longestWeeks.length) longestWeeks = weeks;
      previousWeek = week;
    }
    weeks.end = index;

    if (!contributions[index - 1]) runs.push({ start: index, end: index, length: 0 });
    const run = runs[runs.length - 1];
    run.end = index;
    run.length++;
    return { index, weekday, count, active, total, streak: run.length };
  });
  // A tie keeps the first time the milestone was reached.
  runs.sort((a, b) => b.length - a.length);
  const continuity = runs[0]?.length >= 14 ? "day" : longestWeeks.length >= 26 ? "week" : null;
  return {
    records, runs, longestWeeks, weekdays, total, active, weekendPairs, weekendDays, continuity,
    weekends: weekendPairs.length,
    fullWeekends: weekendDays - weekendPairs.length,
    weekend: weekdays[5] + weekdays[6],
  };
}

// The collector, cover preload and film all apply these rules to the same public data.
export function annualFeature(snapshot: AnnualSnapshot, rhythm = annualRhythm(snapshot)): AnnualFeature {
  const { reviewed } = snapshot;
  const { active, total, weekendDays, weekends, weekend, continuity } = rhythm;
  if (!active && !reviewed) return { kind: "empty" };
  if (active > 1 && accountDays(snapshot) <= 31) return { kind: "debut" };
  if (!active || (reviewed >= 50 && reviewed * 20 >= total) || (reviewed >= 12 && reviewed * 4 >= total)) {
    return { kind: "review" };
  }
  if (active === 1) return { kind: "single" };
  // One very busy Sunday alone cannot make a weekend habit.
  if (weekends >= 3 && (weekendDays * 2 >= active || (weekendDays * 3 >= active && weekend * 2 >= total))) {
    return { kind: "weekend" };
  }
  if (continuity) return { kind: "streak" };
  if (active < 6) return { kind: "moments" };
  return { kind: "month" };
}
