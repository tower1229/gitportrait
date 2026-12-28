import type { CSSProperties } from "react";
import { format, type Calendar } from "@/lib/annual/calendar";
import { ease, type Frame } from "@/lib/annual/motion";
import type { AnnualStory } from "@/lib/annual/story";
import { Chapter, Rule, Scene } from "./Film";
import "./weekends.css";

function WeekendLights({ pairs }: { pairs: Calendar["weekendPairs"] }) {
  return (
    <div className="gp-film-lights" aria-hidden>
      {pairs.map(pair => (
        <span key={pair.week}>
          <i data-lit={pair.saturday} /><i data-lit={pair.sunday} />
        </span>
      ))}
    </div>
  );
}

export function Weekends({ story }: { story: AnnualStory }) {
  const { snapshot, calendar: c } = story;
  const sample = snapshot.nightSample;
  const showBoth = sample && c.weekends > 0;
  function develop({ enter, travel, reduced }: Frame, stage: HTMLElement) {
    const fade = reduced ? Number(travel > .5) : ease(.36, .66, travel);
    stage.style.setProperty("--night", String(showBoth ? fade : sample ? 1 : 0));
    stage.style.setProperty("--rise", String(reduced ? 1 : ease(.46, 1, enter)));
    stage.style.setProperty("--zoom", String(reduced ? 0 : travel));
  }
  return (
    <Scene className="gp-film-evening" distance={showBoth ? 1.14 : .48} onFrame={develop}>
      <Chapter number={story.showTime ? 3 : 2} title={sample ? c.weekends ? "周末与夜晚" : "夜里的记录" : "周末的时间"}
        year={snapshot.year} />
      <div className="gp-film-evening-photo">
        <img src={story.photo.url} loading="lazy" decoding="async" alt="" />
      </div>
      {c.weekends > 0 && (
        <div className="gp-film-saturdays">
          <div className="gp-film-subject">
            <h2>{c.weekends} 个没闲着的周末。</h2>
            <p>每一对灯，左边是周六，右边是周日。</p>
          </div>
          <WeekendLights pairs={c.weekendPairs} />
          <div className="gp-film-summary">
            <div><em>{format(c.weekend)}</em>次周末贡献</div>
            <p>{c.fullWeekends ? `其中 ${c.fullWeekends} 个周末，周六周日两天都在，够拼。` : "一盏灯亮起，就是一个没躺平的周末。"}</p>
            <span>周六 {format(c.weekdays[5])} 次&emsp;·&emsp;周日 {format(c.weekdays[6])} 次</span>
          </div>
        </div>
      )}
      {sample && (
        <div className="gp-film-nights">
          <div className="gp-film-subject">
            <h2>亮过灯的 {sample.nights} 个夜晚。</h2>
            <p>每颗星，记下一个有提交的夜晚。</p>
          </div>
          <div className="gp-film-stars" aria-hidden>
            {Array.from({ length: sample.nights }, (_, i) => (
              <i key={i} style={{
                left: 6 + (i * 37 + 11) % 87 + "%", top: 5 + (i * 47 + 22) % 81 + "%",
                "--depth": (i % 4 + 1) * 2,
              } as CSSProperties} />
            ))}
          </div>
          <div className="gp-film-summary">
            <div><em>{sample.commits}</em>次夜间提交</div>
            <p>抽取的 {sample.sampled} 次公开提交里，有 {sample.commits} 次写在夜里。</p>
            <span>按 Git 作者时间 22:00 至次日 05:00 前统计<br />取自最近推送的至多 3 个公开仓库</span>
          </div>
        </div>
      )}
      <Rule />
    </Scene>
  );
}
