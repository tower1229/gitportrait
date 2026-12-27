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
        title: weekly ? `连续 ${length} 周，都在。` : `连续 ${length} 天，每天都在。`,
        deck: weekly ? `这 ${length} 周里，有 ${active} 天留下了贡献。` : "每格一天，周六和周日用金色标记。",
        date: `${from.date} — ${to.date}`,
        metric: `${format(total)} 次贡献`,
        detail: weekly ? `从 ${from.cn}到 ${to.cn}，每周都来过。`
          : full ? `这中间，有 ${full} 个完整的周末。` : `从 ${from.cn}到 ${to.cn}，每天都来过。`,
        note: weekendDays ? `其中 ${weekendDays} 天是周六或周日，留下了 ${format(weekend)} 次贡献。`
          : `连续 ${length} ${unit}，${active} 个活跃日。`,
      };
    }
    case "month": {
      const day = c.month[index];
      const work = c.monthWorks.find(w => w.day === day);
      return {
        title: `${c.monthName}，我来了 ${c.monthActive} 天。`,
        deck: c.monthWorks.length ? "金色的刻度，记下新仓库诞生的日子。" : `这个月，留下了 ${format(c.monthTotal)} 次贡献。`,
        date: day.date,
        metric: `${format(day.count)} 次贡献`,
        detail: work ? `这一天，${work.repo.name} 诞生了。` : day === c.monthPeak ? `这个月贡献最多的一天，是${day.week}。` :
          day.streak > 1 ? `连续第 ${day.streak} 天，在这里留下记录。` :
            day.count ? `这一天是年内第 ${day.active} 个活跃日。` : `${day.cn}，${day.week}。`,
        note: `本月共 ${format(c.monthTotal)} 次贡献，也可左右拨动。`,
      };
    }
    case "weekend":
      return {
        title: `有 ${c.weekends} 个周末，我在。`,
        deck: "把这一年的记录，折成一周。",
        date: "周" + "一二三四五六日"[index],
        metric: `${format(c.weekdays[index])} 次`,
        detail: story.highlight,
        note: `周六和周日，加起来有 ${format(c.weekend)} 次贡献。`,
      };
    case "review": {
      const counts = snapshot.reviewMonths;
      const peak = counts && Math.max(...counts);
      return {
        title: `参与评审 ${format(snapshot.reviewed)} 个 PR。`,
        deck: counts ? "每一束光，连着他人发起的公开 PR。" : "来自这一年，与他人作品的交集。",
        date: counts ? pad(index + 1) + " 月" : String(snapshot.year),
        metric: `${format(counts ? counts[index] : snapshot.reviewed)} 个 PR`,
        detail: counts ? `${index + 1} 月新建的公开 PR 中，参与评审 ${format(counts[index])} 个。` : story.highlight,
        note: counts ? (counts[index] === peak ? "本年最多。 " : "") + "按他人创建 PR 的月份汇总，每个只计一次。" : "分月明细暂不可用，仅统计年内他人发起的公开 PR。",
      };
    }
    case "moments": {
      const day = c.events[index];
      return {
        title: `记下这 ${c.active} 天。`, deck: "每一个日期，都有自己的位置。",
        date: day.date, metric: `${format(day.count)} 次贡献`,
        detail: `${day.cn}，${day.week}。今年的第 ${day.active} 个活跃日。`,
        note: story.highlight,
      };
    }
    case "debut": {
      const day = c.events[index];
      return {
        title: `最初的 ${accountDays(snapshot)} 天。`,
        deck: "亮起的每一个日期，都留一张底片。",
        date: day.date,
        metric: `第 ${day.active} 格`,
        detail: `${day.cn}，有 ${day.count} 次贡献。到这一天，累计 ${format(day.total)} 次。`,
        note: `注册于 ${snapshot.joined.replaceAll("-", ".")}\u3000·\u3000共 ${format(c.total)} 次贡献`,
      };
    }
    case "single": {
      const day = c.events[0];
      return {
        title: "把这一天放大。",
        deck: `${day.cn}，${day.week}。`, date: day.date, metric: `${format(day.count)} 次贡献`,
        detail: story.highlight, note: `这张底片，留给 ${day.cn}。`,
      };
    }
    case "empty":
      return {
        title: "镜头之外。", deck: "这一年，公开日历里还没有贡献记录。",
        date: c.cutoff.date, metric: "截至这一天", detail: story.highlight, note: "仅统计 GitHub 对外展示的日期。",
      };
  }
}
