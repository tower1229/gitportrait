import { annualPath, type AnnualEdition } from "./annual.ts";
import { annualCovers, annualFeature, annualRhythm, type AnnualFeature } from "./annual-theme.ts";

function describe({ snapshot }: AnnualEdition, kind: AnnualFeature["kind"], rhythm: ReturnType<typeof annualRhythm>) {
  const { active, total, weekends, weekend, continuity, longestWeeks, runs } = rhythm;
  const count = total.toLocaleString("zh-CN");
  switch (kind) {
    case "streak": {
      const duration = continuity === "day"
        ? `连续 ${runs[0].length} 天提交不断档，一定在做什么大项目吧。`
        : `连续 ${longestWeeks.length} 周准时报到，稳如闹钟。`;
      return duration + (weekends ? `全年 ${weekends} 个周末也没闲着，攒下 ${weekend.toLocaleString("zh-CN")} 次贡献。` : `全年共 ${count} 次贡献。`);
    }
    case "weekend": return `全年 ${weekends} 个周末没闲着，折腾出 ${weekend.toLocaleString("zh-CN")} 次贡献。`;
    case "review": return `帮着把关了 ${snapshot.reviewed.toLocaleString("zh-CN")} 个他人公开 PR，妥妥的靠谱评审。`;
    case "debut": return `刚来 GitHub 报到的第一卷胶片，已经活跃了 ${active} 天。`;
    case "single": {
      const date = new Date(Date.UTC(snapshot.year, 0, runs[0].start + 1));
      return `${date.getUTCMonth() + 1} 月 ${date.getUTCDate()} 日，全年限定出场这一天。`;
    }
    case "empty": return "年度留念。公开日历一尘不染，大概都在幕后干大事吧。";
    default: return `${active} 个活跃日，${count} 次贡献。` +
      (snapshot.repositoryCount ? `当年名下冒出 ${snapshot.repositoryCount} 个新公开仓库。` : "滑一下，看看今年折腾了些什么。");
  }
}

/** The worker renders these fields before any script runs. The creation page updates them after POST. */
export function annualMeta(edition: AnnualEdition, origin: string) {
  const { snapshot, id } = edition;
  const rhythm = annualRhythm(snapshot);
  const { kind } = annualFeature(snapshot, rhythm);
  const cover = annualCovers[kind];
  const title = `@${snapshot.login} 的 ${snapshot.year} 年度回顾 · GitPortrait`;
  const description = describe(edition, kind, rhythm);
  const url = new URL(annualPath(snapshot.year, id), origin).href;
  const image = new URL(`/annual-covers/${cover}.jpg`, origin).href;
  const fields = {
    'meta[name="description"]': description,
    'meta[property="og:title"]': title,
    'meta[property="og:description"]': description,
    'meta[property="og:url"]': url,
    'meta[property="og:image"]': image,
    'meta[property="og:image:alt"]': title,
    'meta[name="twitter:title"]': title,
    'meta[name="twitter:description"]': description,
    'meta[name="twitter:image"]': image,
    'meta[name="twitter:image:alt"]': title,
  };
  return { cover, title, url, fields };
}
