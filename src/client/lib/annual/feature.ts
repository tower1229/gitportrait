import { accountDays } from "@/shared/annual-theme";
import { format, pad } from "./calendar";
import { interpolate } from "./motion";
import type { AnnualStory } from "./story";

export const duration = {
  streak: 1.09, moments: 0.68, month: 0.96, weekend: 0.82, review: 1.04, debut: 0.95, single: 0.56, empty: 0.28,
};

export function featureIndex(story: AnnualStory, progress: number) {
  const { calendar: c, feature, snapshot } = story;
  switch (feature.kind) {
    case "streak":
      return Math.min(story.reels.length - 1, Math.floor(progress * story.reels.length));
    case "month": {
      const focus = c.monthEvents.indexOf(story.stamp ?? c.monthPeak);
      const event = interpolate(progress, [[0, 0], [0.37, focus], [0.59, focus], [0.94, c.monthEvents.length - 1]]);
      return c.monthEvents[Math.round(event)].day - 1;
    }
    case "weekend":
      if (!c.weekdays[5]) return 6;
      if (!c.weekdays[6]) return 5;
      return progress < .5 ? 5 : 6;
    case "review": {
      if (!snapshot.reviewMonths) return 0;
      const peak = snapshot.reviewMonths.indexOf(Math.max(...snapshot.reviewMonths));
      return Math.round(interpolate(progress, [[0, 0], [0.45, peak], [0.65, peak], [0.95, c.cutoff.month]]));
    }
    case "moments":
    case "debut":
      return Math.round(progress * (c.events.length - 1));
    default:
      return 0;
  }
}

export function featureCaption(story: AnnualStory, index: number) {
  const { calendar: c, feature, snapshot } = story;
  switch (feature.kind) {
    case "streak": {
      const { from, to, length, weekly, full, active, total, weekend, weekendDays } = story.reels[index];
      const unit = weekly ? "周" : "天";
      return {
        title: weekly ? `连续 ${length} 周，准时报到。` : `连着 ${length} 天，一天没断。`,
        deck: weekly ? `这 ${length} 周里，有 ${active} 天留下公开贡献。` : "一格一天，金色亮着的就是周末。",
        date: `${from.date} — ${to.date}`,
        metric: `${format(total)} 次贡献`,
        detail: weekly ? `从 ${from.cn}到 ${to.cn}，每周都没落空。`
          : full ? `连中间 ${full} 个完整周末都没歇。` : `从 ${from.cn}到 ${to.cn}，每天都在推进。`,
        note: weekendDays ? `其中 ${weekendDays} 天在周末，顺手攒下 ${format(weekend)} 次贡献。`
          : `连续 ${length} ${unit}，${active} 个活跃日。`,
      };
    }
    case "month": {
      const day = c.month[index];
      const work = c.monthWorks.find(w => w.day === day);
      return {
        title: `${c.monthName}，火力最猛的 ${c.monthActive} 天。`,
        deck: c.monthWorks.length ? "金色刻度标着新仓库亮相的日子。" : `单月一口气攒下 ${format(c.monthTotal)} 次贡献。`,
        date: day.date,
        metric: `${format(day.count)} 次贡献`,
        detail: work ? `这天，${work.repo.name} 正式亮相。` : day === c.monthPeak ? `本月最猛的一天，正好赶上${day.week}。` :
          day.streak > 1 ? `连着第 ${day.streak} 天没停手。` :
            day.count ? `年内第 ${day.active} 个活跃日。` : `${day.cn}，${day.week}。`,
        note: `本月共 ${format(c.monthTotal)} 次贡献，左右拨动看看每天。`,
      };
    }
    case "weekend":
      return {
        title: `${c.weekends} 个周末，一个没歇。`,
        deck: "把整年折成一周，看看周末有多忙。",
        date: "周" + "一二三四五六日"[index],
        metric: `${format(c.weekdays[index])} 次`,
        detail: story.highlight,
        note: `周六周日加一块，足足 ${format(c.weekend)} 次贡献。`,
      };
    case "review": {
      const counts = snapshot.reviewMonths;
      const peak = counts && Math.max(...counts);
      return {
        title: `帮着把关 ${format(snapshot.reviewed)} 个 PR。`,
        deck: counts ? "每一束光，都连着别人提的公开 PR。" : "这一年，花在别人代码上的眼光。",
        date: counts ? pad(index + 1) + " 月" : String(snapshot.year),
        metric: `${format(counts ? counts[index] : snapshot.reviewed)} 个 PR`,
        detail: counts ? `${index + 1} 月新开的公开 PR，帮着评了 ${format(counts[index])} 个。` : story.highlight,
        note: counts ? (counts[index] === peak ? "本年最多。 " : "") + "按他人创建 PR 的月份汇总，每个只计一次。" : "分月明细暂不可用，仅统计年内他人发起的公开 PR。",
      };
    }
    case "moments": {
      const day = c.events[index];
      return {
        title: `难得露面的 ${c.active} 天。`, deck: "次数虽少，每次都是真家伙。",
        date: day.date, metric: `${format(day.count)} 次贡献`,
        detail: `${day.cn}，${day.week}。今年的第 ${day.active} 个活跃日。`,
        note: story.highlight,
      };
    }
    case "debut": {
      const day = c.events[index];
      return {
        title: `刚入坑的头 ${accountDays(snapshot)} 天。`,
        deck: "上手很快，这几天都亮着。",
        date: day.date,
        metric: `第 ${day.active} 格`,
        detail: `${day.cn}，有 ${day.count} 次贡献。到这一天，累计 ${format(day.total)} 次。`,
        note: `注册于 ${snapshot.joined.replaceAll("-", ".")}\u3000·\u3000共 ${format(c.total)} 次贡献`,
      };
    }
    case "single": {
      const day = c.events[0];
      return {
        title: "全年就看这一天。",
        deck: `${day.cn}，${day.week}。`, date: day.date, metric: `${format(day.count)} 次贡献`,
        detail: story.highlight, note: `年度限定，留给 ${day.cn}。`,
      };
    }
    case "empty":
      return {
        title: "镜头之外。", deck: "今年公开日历干干净净，还没留记录。",
        date: c.cutoff.date, metric: "截至这一天", detail: story.highlight, note: "仅统计 GitHub 对外展示的日期。",
      };
  }
}
