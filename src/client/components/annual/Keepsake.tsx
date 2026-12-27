import { useState } from "react";
import { useFilmScrub } from "@/hooks/use-film-scrub";
import { format, pad, type Day } from "@/lib/annual/calendar";
import { ease, type Frame } from "@/lib/annual/motion";
import type { AnnualStory } from "@/lib/annual/story";
import { Chapter, Scene } from "./Film";
import "./keepsake.css";

interface Props {
  story: AnnualStory;
  picked: Day | null;
  onPoster: () => void;
}

function recordMetrics({ calendar: c, feature, snapshot: s, reviewOnly }: AnnualStory) {
  switch (feature.kind) {
    case "streak": return [
      ["最长连续天数", c.longest.streak], ["最长连续周数", c.longestWeeks.length],
      ["有贡献的周末", c.weekends], ["周末贡献次数", format(c.weekend)],
    ];
    case "weekend": return [
      ["有贡献的周末", c.weekends], ["两天都在的周末", c.fullWeekends],
      ["周六贡献次数", format(c.weekdays[5])], ["周日贡献次数", format(c.weekdays[6])],
    ];
    case "review": {
      const reviews = [["参与评审的公开 PR", format(s.reviewed)]];
      if (reviewOnly) return reviews;
      return [...reviews, ["最长连续周数", c.longestWeeks.length],
        ["贡献次数", format(c.total)], ["活跃天数", c.active]];
    }
    case "month": return [
      [c.monthName + "贡献次数", format(c.monthTotal)], [c.monthName + "活跃天数", c.monthActive],
      ["最长连续天数", c.longest.streak], ["名下当年新仓库", format(s.repositoryCount)],
    ];
    default: return [
      ["贡献次数", format(c.total)], ["活跃天数", c.active],
      ["名下当年新仓库", s.repositoryCount], ["参与评审的公开 PR", s.reviewed],
    ].filter(([, value]) => Number(value) !== 0);
  }
}

function RecordSide({ story }: { story: AnnualStory }) {
  const { snapshot } = story;
  const metrics = recordMetrics(story);
  return (
    <>
      <header><em>{snapshot.year}</em>放映记录</header>
      <strong>@{snapshot.login}</strong>
      {metrics.length ? <dl>
        {metrics.map(([title, value]) => <div key={title}><dt>{title}</dt><dd>{value}</dd></div>)}
      </dl> : <p className="gp-film-private">这一年的公开日历里，暂时没有贡献记录。</p>}
      <footer><h3>{story.title}</h3><p>{story.highlight}</p></footer>
    </>
  );
}

function imprint(story: AnnualStory, picked: Day | null) {
  if (picked) return {
    date: picked.date, label: "你选中的日期",
    detail: `${picked.week}，${picked.count ? `这一天有 ${format(picked.count)} 次贡献。` : "这一天没有公开贡献。"}`,
  };
  const month = story.stampMonth;
  return {
    date: story.stamp?.date ?? (month === undefined ? "" : pad(month + 1) + " 月"),
    label: story.stampLabel, detail: story.stampDetail,
  };
}

function TicketSide({ story, mark }: { story: AnnualStory; mark: ReturnType<typeof imprint> }) {
  const { snapshot, photo, calendar } = story;
  const summary = story.reviewOnly ? `参与评审 ${format(snapshot.reviewed)} 个公开 PR` : "GitHub 公开记录";
  return (
    <>
      <header>GitPortrait<span>{snapshot.year}&emsp;/&emsp;{story.number}</span></header>
      <div className="gp-film-print">
        <img src={photo.url} alt="" loading="lazy" decoding="async" />
        <h3>{story.title}</h3>
      </div>
      <strong>@{snapshot.login}</strong>
      <p>{calendar.active ? `${format(calendar.total)} 次贡献\u3000·\u3000${calendar.active} 个活跃日` : summary}</p>
      <div className="gp-film-seal">
        年度留影<em>{mark.date || snapshot.year}</em><span>{mark.date ? snapshot.year : "留念"}</span>
      </div>
      <footer>
        <p>{mark.label}</p>
        <strong>{mark.detail}</strong>
        <div><i aria-hidden className="gp-film-barcode" /><em>{snapshot.year}{mark.date && " · " + mark.date}</em></div>
      </footer>
    </>
  );
}

export function Keepsake({ story, picked, onPoster }: Props) {
  const { snapshot, calendar, showTime, works } = story;
  const [back, setBack] = useState(true);
  const [manual, setManual] = useState(false);
  const reverse = manual ? !back : back;
  function turn({ travel, reduced }: Frame, stage: HTMLElement) {
    const next = travel < .285;
    if (next !== back) {
      setManual(false);
      setBack(next);
    }
    stage.style.setProperty("--seal", String(reduced ? 1 : ease(.57, .82, travel)));
  }
  const scrub = useFilmScrub({
    value: reverse ? 1 : 0, min: 0, max: 1, flip: true, onSelect: () => setManual(v => !v),
  });
  const mark = imprint(story, picked);
  return (
    <Scene className="gp-film-end" distance={.64} onFrame={turn}>
      <Chapter number={2 + Number(showTime) + Number(story.showWeekends) + Number(works.length > 0)} title="放映留念" year={snapshot.year} />
      <h2 className="gp-film-subject">{story.closing}</h2>
      <div className="gp-film-keepsake gp-film-scrub" {...scrub} aria-label="左右轻扫翻看年度票根"
        aria-valuetext={`${reverse ? "年度明细" : "年度票根"}，@${snapshot.login}，${mark.date}，${mark.label}，${mark.detail}`}>
        <div className="gp-film-card" data-back={reverse}>
          <article aria-hidden={reverse} className="gp-film-paper"><TicketSide story={story} mark={mark} /></article>
          <article aria-hidden={!reverse} className="gp-film-record"><RecordSide story={story} /></article>
        </div>
      </div>
      <footer className="gp-film-actions">
        <p className="gp-film-tip" style={{ opacity: manual ? 1 : undefined }}>
          左右轻扫票根，{reverse ? "翻回正面" : "查看明细"}
        </p>
        <button type="button" onClick={onPoster} aria-haspopup="dialog">
          <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor"
            strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round">
            <rect x="4" y="2.5" width="16" height="19" rx="2" />
            <path d="M4 15l5-5 4 4 2.5-2.5L20 16M8 18h8" />
            <circle cx="14.5" cy="7.5" r="1" />
          </svg>生成年度海报
        </button>
        <a href={`/p/${snapshot.login}`}>查看个人档案
          <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor"
            strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="m14 5 7 7-7 7M3 12h18" />
          </svg>
        </a>
        <small>GitHub 公开数据&ensp;·&ensp;截至 {snapshot.year}.{calendar.cutoff.date}</small>
      </footer>
    </Scene>
  );
}
