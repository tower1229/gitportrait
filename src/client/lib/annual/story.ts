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
    ? `全年 ${c.weekends} 个周末也没闲着，顺手攒下 ${format(c.weekend)} 次贡献。`
    : `${from.cn}到 ${to.cn}，一口气连跑 ${best.active} 个活跃日。`;
  return {
    number: "01", accent: "#ffbd82", cool: "#9ed4ee", background: "#0a111a",
    title: weekly ? "每周见" : "日复一日", chapter: weekly ? "周周不落的节奏" : "停不下来的日子",
    intro: weekly ? `连续 ${length} 周准时报到，一周没落空，\n这节奏稳得像闹钟一样。`
      : full ? `连续 ${length} 天提交，连周末都不间断，\n一定在做什么了不得的大项目吧。`
        : `从 ${from.cn}起连续 ${length} 天不断档，\n一定在做什么了不得的大项目吧。`,
    headline: String(length), deck: weekly ? "周不断档，周周准时报到。" : "天连轴转，一天没落下。",
    highlight, closing: weekly ? "稳如闹钟，其实最难得。" : "这股劲头，键盘都得服气。",
    stamp: to, stampLabel: `${from.date} — ${to.date}\u3000·\u3000${format(total)} 次贡献`,
    stampDetail: weekly ? `连着 ${length} 周准时报到，一周没落空。`
      : full ? `连着 ${length} 天，${full} 个完整周末都没歇。` : `连着 ${length} 天不断档，就停在这一天。`,
  };
}

function focusedMonth(c: Calendar): StoryCopy {
  const { monthName, monthActive, monthTotal, monthPeak, monthWorks } = c;
  const work = monthWorks[0];
  const stamp = work?.day ?? monthPeak;
  const bookends = stamp.streak > 1 && monthWorks.some(w => w.day.index === stamp.index - stamp.streak + 1);
  const highlight = bookends ? `连续 ${stamp.streak} 天没松手，头尾两天还都有新仓库亮相。`
    : `单是${monthName}就忙活了 ${monthActive} 天，火力全开。`;
  const intro = bookends ? `连着 ${stamp.streak} 天火力全开，\n头尾两天各冒出个新仓库，真能出活。`
    : `全年${monthName}手最热，${monthActive} 天都在出活，\n那阵子灵感大概拦都拦不住吧。`;
  return {
    number: "02", accent: "#ffb196", cool: "#ffe0ad", background: "#160f16",
    title: work ? monthName + "的作品" : "最忙的" + monthName, chapter: monthName + "的放映盘",
    intro, highlight, headline: format(monthTotal), deck: `次贡献，全砸进了${monthName}。`,
    closing: work ? "折腾出真东西，痛快。" : "那阵子，状态好到飞起。",
    stamp, stampLabel: work ? `${monthName}的新仓库` : `${monthName}最忙的一天`,
    stampDetail: work ? (work.repo.name.length <= 19 ? `这天，${work.repo.name} 正式亮相。` : "这天，一个新仓库正式亮相。")
      : `这天一口气打出 ${format(stamp.count)} 次贡献。`,
  };
}

function collaboration(s: AnnualSnapshot): StoryCopy {
  const counts = s.reviewMonths;
  const peak = counts ? Math.max(...counts) : 0;
  const month = counts && counts.indexOf(peak) === counts.lastIndexOf(peak) ? counts.indexOf(peak) : undefined;
  const total = format(s.reviewed);
  return {
    number: "04", accent: "#e2baff", cool: "#ffcf96", background: "#100e20",
    title: "另一双眼睛", chapter: "替人把关的时刻",
    intro: `${total} 个他人公开 PR 都经过这双眼睛，\n摊上这么靠谱的评审，真是赚大了。`,
    headline: total, deck: "个公开 PR，帮着把过关。",
    highlight: month === undefined ? "肯认真读别人代码的人，向来是开源圈的稀缺物种。"
      : `${months[month]}新开的公开 PR，单月就帮着把关了 ${format(peak)} 个。`,
    closing: "有这双眼睛把关，稳了。",
    stamp: null, stampMonth: month,
    stampLabel: month === undefined ? "参与评审的公开 PR" : `${months[month]}发起的公开 PR`,
    stampDetail: `这一批里，一口气帮着评了 ${month === undefined ? total : format(peak)} 个。`,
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
        title: "周末见", chapter: "周末不躺平",
        intro: `${c.weekends} 个周末没闲着，休息日照样出活，\n喜欢的事果然不看星期几。`,
        highlight: both ? `其中 ${both} 个周末，周六周日两天都没落空，铁杆爱好无疑。` : `全年 ${format(total)} 次贡献里，${format(c.weekend)} 次都落在周末。`,
        headline: String(c.weekends), deck: `个周末，折腾出 ${format(c.weekend)} 次贡献。`,
        closing: "休息日，全凭一腔真爱。", stamp: best, stampLabel: "周末里最猛的一天",
        stampDetail: `这个${best.week}，单日打出 ${format(best.count)} 次贡献。`,
      };
    }
    case "debut": {
      const joined = `${Number(s.joined.slice(5, 7))} 月 ${Number(s.joined.slice(8))} 日`;
      const again = events[1];
      const later = again.index - first.index;
      return {
        number: "05", accent: "#ffdf93", cool: "#94dacc", background: "#081916",
        title: "第一卷胶片", chapter: "刚入坑的头几天",
        intro: `${joined} 刚来 GitHub 报到，\n开了头又回来 ${active - 1} 天，看来真上头了。`,
        highlight: s.repositoryCount ? `刚入场第一年，名下就已经攒出 ${format(s.repositoryCount)} 个公开仓库。`
          : `${first.cn}头一回动手，到 ${last.cn}已有 ${active} 天记录。`,
        headline: format(total), deck: `次贡献，全在头 ${accountDays(s)} 天里。`,
        closing: "欢迎入坑，好戏才刚开始。",
        stamp: again, stampLabel: `${first.date} 首次贡献\u3000·\u3000${again.date} 再次回来`,
        stampDetail: later === 1 ? "头一回贡献隔天，就忍不住又来了。" : `首次贡献 ${later} 天后，又回来接着写。`,
      };
    }
    case "moments":
      return {
        number: "06", accent: "#ffda9a", cool: "#94cdf9", background: "#07131e",
        title: "又见面了", chapter: "难得露面的几天",
        intro: `全年公开露面 ${active} 天，行踪够低调，\n平时一定在幕后闷声憋大招吧。`,
        highlight: "出场次数不多，但每次露面都实打实算一笔。",
        headline: String(active), deck: `天露面，共 ${format(total)} 次贡献。`,
        closing: "出场不多，但次次算数。", stamp: last,
        stampLabel: `${first.date} — ${last.date}\u3000·\u3000第 ${active} 次露面`,
        stampDetail: `这个${last.week}，公开日历又抓拍到一次。`,
      };
    case "single":
      return {
        number: "06", accent: "#ffda9a", cool: "#94cdf9", background: "#07131e",
        title: months[first.month] + dayName(first.day) + "日", chapter: months[first.month] + "的限定出场",
        intro: `${first.cn}，全年限定出场这一天，\n留下记录就转身深藏功与名。`,
        highlight: `全年只亮这一格，单日留下 ${format(total)} 次贡献，够酷。`,
        headline: first.date, deck: "/ " + first.week,
        closing: "限定出场，一格也够酷。", stamp: first, stampLabel: "全年限定出场日",
        stampDetail: `这个${first.week}，留下 ${format(total)} 次公开贡献。`,
      };
    case "empty":
      return {
        number: "00", accent: "#e8d6ac", cool: "#afc6cb", background: "#0c151b",
        title: "日历之外", chapter: "公开日历",
        intro: "公开日历一尘不染，\n真正的忙碌大概全藏在幕后了吧。",
        highlight: "没在公开日历打卡，不代表这一年没干大事。", headline: String(s.year), deck: "年 · 日历之外",
        closing: "幕后干大事，一样精彩。", stamp: null, stampLabel: "年度留念",
        stampDetail: "没上公开日历的故事，照样算数。",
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
