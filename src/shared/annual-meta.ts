import { annualPath, type AnnualEdition } from "./annual.ts";
import { annualCovers, annualFeature, annualRhythm, type AnnualFeature } from "./annual-theme.ts";

function describe({ snapshot }: AnnualEdition, kind: AnnualFeature["kind"], rhythm: ReturnType<typeof annualRhythm>) {
  const { active, total, weekends, weekend, continuity, longestWeeks, runs } = rhythm;
  const count = total.toLocaleString("zh-CN");
  switch (kind) {
    case "streak": {
      const duration = continuity === "day" ? `连续 ${runs[0].length} 天，每天都有贡献。` : `连续 ${longestWeeks.length} 周，每周都有贡献。`;
      return duration + (weekends ? `这一年，${weekends} 个周末留下了 ${weekend.toLocaleString("zh-CN")} 次贡献。` : `这一年，共 ${count} 次贡献。`);
    }
    case "weekend": return `在 ${weekends} 个周末，留下了 ${weekend.toLocaleString("zh-CN")} 次贡献。`;
    case "review": return `这一年他人发起的公开 PR 中，有 ${snapshot.reviewed.toLocaleString("zh-CN")} 个留下了我的评审。`;
    case "debut": return `加入 GitHub 后，已经有 ${active} 天留下了记录。来看看我的第一卷胶片。`;
    case "single": {
      const date = new Date(Date.UTC(snapshot.year, 0, runs[0].start + 1));
      return `${date.getUTCMonth() + 1} 月 ${date.getUTCDate()} 日，这场放映留给那天的我。`;
    }
    case "empty": return "年度留念。还有许多故事，在公开日历之外。";
    default: return `${active} 个活跃日，${count} 次贡献。` +
      (snapshot.repositoryCount ? `我名下有 ${snapshot.repositoryCount} 个公开仓库诞生于这一年。` : "向上滑动，放映这一年。");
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
