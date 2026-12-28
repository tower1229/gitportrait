import type { AnnualSnapshot } from "@/shared/annual";
import { annualRhythm, type AnnualFeature } from "@/shared/annual-theme";

export const months = "一 二 三 四 五 六 七 八 九 十 十一 十二".split(" ").map(label => label + "月");
export const pad = (value: number) => String(value).padStart(2, "0");
export const format = (value: number) => value.toLocaleString("zh-CN");

export interface Day {
  index: number;
  month: number;
  day: number;
  weekday: number;
  week: string;
  date: string;
  cn: string;
  count: number;
  active: number;
  streak: number;
  total: number;
  column: number;
  x: number;
}

export function calendarFor(snapshot: AnnualSnapshot) {
  const rhythm = annualRhythm(snapshot);
  const { records, runs, ...stats } = rhythm;
  const monthly = Array<number>(12).fill(0);
  const bands = Array<number>(72).fill(0);
  const days: Day[] = records.map(record => {
    const { index, count, weekday } = record;
    const time = new Date(Date.UTC(snapshot.year, 0, index + 1));
    const month = time.getUTCMonth(), day = time.getUTCDate();
    const slot = Math.min(5, Math.floor((day - 1) / 5));
    const column = month * 6 + slot;
    const length = slot === 5 ? new Date(Date.UTC(snapshot.year, month + 1, 0)).getUTCDate() - 25 : 5;
    const x = (column + (day - 5 * slot - .5) / length) / bands.length;
    monthly[month] += count;
    bands[column] += count;
    return {
      ...record, month, day, column, x,
      week: "周" + "一二三四五六日"[weekday],
      cn: `${month + 1} 月 ${day} 日`,
      date: pad(month + 1) + "." + pad(day),
    };
  });
  const events = days.filter(day => day.count > 0);
  const peak = days.reduce(higher);
  const longest = days[runs[0]?.end ?? 0];
  const weekendEvents = events.filter(day => day.weekday >= 5);
  const weekendPeak = weekendEvents.length ? weekendEvents.reduce(higher) : null;
  const best = monthly.indexOf(Math.max(...monthly));
  const month = days.filter(day => day.month === best);
  const monthPeak = month.reduce(higher);
  const monthEvents = month.filter(day => day.count > 0);
  const max = Math.max(1, ...bands);
  const monthWorks = snapshot.repositories.flatMap(repo => {
    const day = month.find(d => d.count && d.date === repo.created.slice(5).replace("-", "."));
    return day ? [{ day, repo }] : [];
  }).sort((a, b) => b.day.streak - a.day.streak);
  return {
    ...stats, rhythm, days, events, peak, longest, month, monthPeak, monthWorks, weekendEvents, weekendPeak,
    monthName: months[best],
    monthTotal: monthly[best],
    monthEvents, monthActive: monthEvents.length,
    bars: bands.map(n => Math.sqrt(n / max)),
    cutoff: days[days.length - 1],
  };
}

function higher(a: Day, b: Day) {
  return b.count > a.count ? b : a;
}

export type Calendar = ReturnType<typeof calendarFor>;

/** Up to three real stretches, in time order. Weekends are counted within each stretch. */
export function streakReels({ days, rhythm, continuity }: Calendar) {
  const weekly = continuity === "week";
  const runs = weekly ? [rhythm.longestWeeks] : rhythm.runs.filter(run => run.length >= 7).slice(0, 3);
  return runs.sort((a, b) => a.start - b.start).map(({ start, end, length }) => {
    const from = days[start], to = days[end];
    const weekend = days.slice(start, end + 1).filter(d => d.count && d.weekday >= 5);
    const full = weekend.filter(d => d.weekday === 5 && d.index < end && days[d.index + 1].count).length;
    return {
      from, to, length, weekly, full,
      active: to.active - from.active + 1,
      total: to.total - from.total + from.count,
      weekend: weekend.reduce((n, day) => n + day.count, 0),
      weekendDays: weekend.length,
    };
  });
}

/** Six columns per month, including the shorter final week and the still-unexposed end of December. */
export function nearestDay(days: Day[], x: number) {
  const right = days.findIndex(day => day.x >= x);
  if (right < 0) return days.length - 1;
  if (right === 0 || days[right].x - x < x - days[right - 1].x) return right;
  return right - 1;
}

export interface Annotation {
  day: Day;
  label: string;
  caption: string;
  x: number;
  anchor: number;
}

/** Pick distinct highlights. Horizontal labels use independent slots so adjacent dates never collide. */
export function annotate(calendar: Calendar, theme: AnnualFeature["kind"]): Annotation[] {
  const { events, peak, longest, monthName, monthPeak } = calendar;
  const selected: Omit<Annotation, "x" | "anchor">[] = [];
  function add(day: Day | undefined, label: string, caption: string) {
    if (!day?.count || selected.length === 3) return;
    if (selected.some(t => Math.abs(t.day.column - day.column) < 3)) return;
    selected.push({ day, label, caption });
  }
  const { weekendEvents, weekendPeak, longestWeeks, days } = calendar;
  const start = events[0], end = events[events.length - 1];
  const work = calendar.monthWorks[0];
  if (theme === "month") {
    if (work) add(work.day, "新仓库亮相", `${work.day.cn}，\n冒出了一个新仓库。`);
    add(monthPeak, "月内最高", `${monthName}最猛的一天，\n单日打出 ${format(monthPeak.count)} 次贡献。`);
  }
  function weekends() {
    if (weekendPeak) {
      add(weekendPeak, `${weekendPeak.week} · ${format(weekendPeak.count)} 次`,
        `${weekendPeak.cn}，${weekendPeak.week}。\n这天有 ${format(weekendPeak.count)} 次贡献。`);
    }
  }
  if (theme === "weekend") {
    weekends();
    add(weekendEvents[0], "第一个周末", "今年头一回，\n周末也没闲着。");
    add(weekendEvents.at(-1), `第 ${calendar.weekends} 个周末`, `又一个周末，\n今年第 ${calendar.weekends} 次打卡。`);
  }
  if (theme === "streak" || theme === "review") {
    if (calendar.continuity === "day") {
      add(longest, `连续 ${longest.streak} 天`, `从 ${days[longest.index - longest.streak + 1].cn}起，\n连着第 ${longest.streak} 天没断。`);
    }
    if (longestWeeks.length >= 4) {
      add(days[longestWeeks.end], `连续 ${longestWeeks.length} 周`, `连着 ${longestWeeks.length} 周，\n周周准时报到。`);
    }
    weekends();
  }
  if (theme !== "weekend") {
    add(peak, "单日最高", `${peak.cn}，\n单日飙到 ${format(peak.count)} 次。`);
  }
  if (longest.streak > 1) {
    add(longest, `连续 ${longest.streak} 天`, `连着 ${longest.streak} 天，\n一天没断过档。`);
  }
  add(start, "年内第一格", "这一年，\n从这天正式开工。");
  add(end, "最近一格", "最近一次公开更新，\n就落在这天。");
  for (const n of [200, 100, 50, 10]) {
    add(events[n - 1], `第 ${n} 个活跃日`, `不知不觉，\n已经攒满 ${n} 个活跃日。`);
  }
  return selected.sort((a, b) => a.day.index - b.day.index).map((t, i) => ({
    ...t, x: (t.day.column + 0.5) / calendar.bars.length, anchor: (i + 0.5) / selected.length,
  }));
}
