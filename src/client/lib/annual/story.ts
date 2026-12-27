import type { AnnualSnapshot } from "@/shared/annual";
import { accountDays, annualCovers, annualFeature, type AnnualFeature } from "@/shared/annual-theme";
import alpine from "../../assets/alpine.webp";
import horizon from "../../assets/horizon.webp";
import signal from "../../assets/signal.webp";
import skyline from "../../assets/skyline.webp";
import temple from "../../assets/temple.webp";
import { annotate, calendarFor, format, months, streakReels, type Calendar, type Day } from "./calendar";

const photos = {
  horizon: { url: horizon, x: 91 },
  skyline: { url: skyline, x: 70 },
  signal: { url: signal, x: 35 },
  alpine: { url: alpine, x: 58 },
  temple: { url: temple, x: 52 },
};
type Photo = keyof typeof photos;
const stock: Photo[] = ["horizon", "skyline", "signal", "alpine", "temple"];
const byLanguage: Partial<Record<string, Photo>> = {
  TypeScript: "signal", Python: "alpine", Kotlin: "skyline", Dart: "temple", GDScript: "horizon", Rust: "skyline",
};

function selectWorks(snapshot: AnnualSnapshot, calendar: Calendar, cover: Photo) {
  const used = new Set([cover]);
  return snapshot.repositories.map(repo => {
    const preferred = byLanguage[repo.language ?? ""] ?? "horizon";
    const start = stock.indexOf(preferred);
    const candidates = [...stock.slice(start), ...stock.slice(0, start)];
    const photo = candidates.find(name => !used.has(name)) ?? preferred;
    used.add(photo);
    return {
      ...repo,
      photo: photos[photo],
      day: calendar.days.find(d => d.date === repo.created.slice(5).replace("-", ".")),
      href: `https://github.com/${snapshot.login}/${encodeURIComponent(repo.name)}`,
    };
  });
}

function dayName(day: number) {
  const digits = "〇一二三四五六七八九";
  if (day < 10) return digits[day];
  return (day >= 20 ? digits[Math.floor(day / 10)] : "") + "十" + (day % 10 ? digits[day % 10] : "");
}

type Reels = ReturnType<typeof streakReels>;

interface StoryCopy {
  number: string;
  accent: string;
  cool: string;
  background: string;
  title: string;
  intro: string;
  chapter: string;
  highlight: string;
  headline: string;
  deck: string;
  closing: string;
  stamp: Day | null;
  stampLabel: string;
  stampDetail: string;
  stampMonth?: number;
}

function continuity(c: Calendar, reels: Reels): StoryCopy {
  const best = reels.find(reel => reel.to === c.longest) ?? reels[0];
  const { length, weekly, from, to, full, total } = best;
  const highlight = c.weekends
    ? `这一年，${c.weekends} 个周末留下了 ${format(c.weekend)} 次贡献。`
    : `从 ${from.cn}到 ${to.cn}，我来了 ${best.active} 天。`;
  return {
    number: "01", accent: "#ffbd82", cool: "#9ed4ee", background: "#0a111a",
    title: weekly ? "每周见" : "日复一日", chapter: weekly ? "每一周的约定" : "那些连在一起的日子",
    intro: weekly ? `连续 ${length} 周，每周都有我。\n从 ${from.cn}，一直到 ${to.cn}。`
      : `有那么 ${length} 天，我每天都来。\n中间，走过了 ${full} 个完整的周末。`,
    headline: String(length), deck: weekly ? "周，周周有我的记录。" : "天，每天都有我的贡献。",
    highlight, closing: weekly ? "一周一周，我都在。" : "把这些日子，连起来看。",
    stamp: to, stampLabel: `${from.date} — ${to.date}\u3000·\u3000${format(total)} 次贡献`,
    stampDetail: weekly ? `连续 ${length} 周，每周都有我。` : `连续第 ${length} 天，走过 ${full} 个完整的周末。`,
  };
}

function focusedMonth(c: Calendar): StoryCopy {
  const { monthName, monthActive, monthTotal, monthPeak, monthWorks } = c;
  const work = monthWorks[0];
  const stamp = work?.day ?? monthPeak;
  const bookends = stamp.streak > 1 && monthWorks.some(w => w.day.index === stamp.index - stamp.streak + 1);
  const start = c.days[stamp.index - stamp.streak + 1];
  const highlight = bookends ? `连续 ${stamp.streak} 天，首尾两天都有新仓库诞生。`
    : `${monthName}，我在 ${monthActive} 个日子里留下了记录。`;
  const intro = bookends ? `${start.cn}到 ${stamp.day} 日，连续 ${stamp.streak} 天。\n首尾两天，都有新仓库诞生。`
    : `这一年，${monthName}最忙。\n有 ${monthActive} 天，我在这里留下了记录。`;
  return {
    number: "02", accent: "#ffb196", cool: "#ffe0ad", background: "#160f16",
    title: monthName + (work ? "的作品" : "的我"), chapter: monthName + "的放映盘",
    intro, highlight, headline: format(monthTotal), deck: `次贡献，写在${monthName}。`,
    closing: work ? "记住它有了名字的那天。" : `把这个${monthName}，留给自己。`,
    stamp, stampLabel: work ? `${monthName}的新仓库` : `${monthName}贡献最多的一天`,
    stampDetail: work ? (work.repo.name.length <= 21 ? `这天，${work.repo.name} 诞生了。` : "这一天，一个新仓库诞生了。")
      : `这一天，我留下了 ${format(stamp.count)} 次贡献。`,
  };
}

function collaboration(s: AnnualSnapshot): StoryCopy {
  const counts = s.reviewMonths;
  const peak = counts ? Math.max(...counts) : 0;
  const month = counts && counts.indexOf(peak) === counts.lastIndexOf(peak) ? counts.indexOf(peak) : undefined;
  const total = format(s.reviewed);
  return {
    number: "04", accent: "#e2baff", cool: "#ffcf96", background: "#100e20",
    title: "另一双眼睛", chapter: "写在别人的作品里",
    intro: `这一年，别人发起的公开 PR 里，\n有 ${total} 个，我参与了评审。`,
    headline: total, deck: "个公开 PR，有我的评审。",
    highlight: month === undefined ? "这一笔，记下我为别人的代码花的时间。"
      : `${months[month]}新开的公开 PR，我评审了 ${format(peak)} 个。`,
    closing: "也把这份时间，算给自己。",
    stamp: null, stampMonth: month,
    stampLabel: month === undefined ? "参与评审的公开 PR" : `${months[month]}发起的公开 PR`,
    stampDetail: `有 ${month === undefined ? total : format(peak)} 个，我参与了评审。`,
  };
}

function writeStory(s: AnnualSnapshot, c: Calendar, feature: AnnualFeature, reels: Reels): StoryCopy {
  const { events, total, active } = c;
  const first = events[0], last = events[events.length - 1];
  switch (feature.kind) {
    case "streak": return continuity(c, reels);
    case "month": return focusedMonth(c);
    case "review": return collaboration(s);
    case "weekend": {
      const best = c.weekendPeak ?? first;
      const both = c.fullWeekends;
      return {
        number: "03", accent: "#a7daff", cool: "#ffce90", background: "#071421",
        title: "周末见", chapter: "我的星期六和星期日",
        intro: `这一年，有 ${c.weekends} 个周末，\n我把时间留给了这里。`,
        highlight: both ? `有 ${both} 个周末，周六和周日我都在。` : `${format(total)} 次贡献里，${format(c.weekend)} 次写在周末。`,
        headline: String(c.weekends), deck: `个周末，${format(c.weekend)} 次贡献。`,
        closing: "这张票，留给那些周末。", stamp: best, stampLabel: "周末里，最忙的一天",
        stampDetail: `这个${best.week}，我留下了 ${format(best.count)} 次贡献。`,
      };
    }
    case "debut": {
      const joined = `${Number(s.joined.slice(5, 7))} 月 ${Number(s.joined.slice(8))} 日`;
      const again = events[1];
      const later = again.index - first.index;
      return {
        number: "05", accent: "#ffdf93", cool: "#94dacc", background: "#081916",
        title: "第一卷胶片", chapter: "从第一步到第二步",
        intro: `${joined}，我加入了 GitHub。\n第一天之后，我又来了 ${active - 1} 天。`,
        highlight: s.repositoryCount ? `我的 ${format(s.repositoryCount)} 个公开仓库，诞生在这一年。`
          : `${first.cn}，第一次贡献。到 ${last.cn}，已经来了 ${active} 天。`,
        headline: format(total), deck: `次贡献，写在最初的 ${accountDays(s)} 天。`,
        closing: "第一步之后，还有第二步。",
        stamp: again, stampLabel: `${first.date} 第一次贡献\u3000·\u3000${again.date} 再来`,
        stampDetail: later === 1 ? "第一次贡献的第二天，我又来了。" : `第一次贡献的 ${later} 天后，我又来了。`,
      };
    }
    case "moments":
      return {
        number: "06", accent: "#ffda9a", cool: "#94cdf9", background: "#07131e",
        title: "又见面了", chapter: "有记录的这几天",
        intro: `从 ${first.cn}到 ${last.cn}，\n有 ${active} 天，我在这里留下了记录。`,
        highlight: `${active} 个日子，一天一张，收在这一卷。`,
        headline: String(active), deck: `个日子，${format(total)} 次贡献。`,
        closing: "记得这几次相遇。", stamp: last,
        stampLabel: `${first.date} — ${last.date}\u3000·\u3000第 ${active} 次相见`,
        stampDetail: `这个${last.week}，我又来了。`,
      };
    case "single":
      return {
        number: "06", accent: "#ffda9a", cool: "#94cdf9", background: "#07131e",
        title: months[first.month] + dayName(first.day) + "日", chapter: months[first.month] + "的取景框",
        intro: `${first.cn}，${first.week}。\n这场放映，专门留给那天的我。`,
        highlight: `那天是${first.week}，我留下了 ${format(total)} 次贡献。`,
        headline: first.date, deck: "/ " + first.week,
        closing: "这一天，值得单独留一张。", stamp: first, stampLabel: "那天的我",
        stampDetail: `${first.week}，我在这里留下了 ${format(total)} 次贡献。`,
      };
    case "empty":
      return {
        number: "00", accent: "#e8d6ac", cool: "#afc6cb", background: "#0c151b",
        title: "日历之外", chapter: "公开日历",
        intro: "这一年的故事，\n还有许多在公开日历之外。",
        highlight: "公开日历只能看见生活的一部分。", headline: String(s.year), deck: "年 · 日历之外",
        closing: "也留一张给这一年。", stamp: null, stampLabel: "年度留念",
        stampDetail: "日历之外的故事，留给自己。",
      };
  }
}

export function buildStory(snapshot: AnnualSnapshot) {
  const calendar = calendarFor(snapshot);
  const feature = annualFeature(snapshot, calendar.rhythm);
  const { kind } = feature;
  const reels = kind === "streak" ? streakReels(calendar) : [];
  const copy = writeStory(snapshot, calendar, feature, reels);
  const cover = annualCovers[kind];
  const tags = annotate(calendar, kind);
  const showTime = calendar.active >= 6 && kind !== "debut" && tags.length >= 2;
  const works = selectWorks(snapshot, calendar, cover);
  const showWeekends = kind === "streak" && (calendar.weekends >= 3 || Boolean(snapshot.nightSample));
  const reviewOnly = kind === "review" && !calendar.active;
  return {
    ...copy, feature, calendar, snapshot, showTime, showWeekends, reviewOnly, works, tags, reels,
    photo: photos[cover],
    start: kind === "debut" ? snapshot.joined.slice(5).replace("-", ".") : "01.01",
    serial: `GP ${String(snapshot.year).slice(2)} / ${String(calendar.total).padStart(5, "0")}`,
  };
}

export type AnnualStory = ReturnType<typeof buildStory>;
