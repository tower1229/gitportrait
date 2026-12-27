import { useState, type CSSProperties } from "react";
import { format, pad } from "@/lib/annual/calendar";
import { ease, type Frame } from "@/lib/annual/motion";
import type { AnnualStory } from "@/lib/annual/story";
import { Chapter, Rule, Scene } from "./Film";
import "./works.css";

export function Works({ story }: { story: AnnualStory }) {
  const { works, snapshot } = story;
  const [index, setIndex] = useState(0);
  const active = works[index];
  function advance({ travel, reduced }: Frame, stage: HTMLElement) {
    const time = travel * works.length;
    const next = Math.min(works.length - 1, Math.floor(time));
    if (next !== index) setIndex(next);
    let position = 0;
    for (let i = 1; i < works.length; i++) position += ease(i - .17, i + .17, time);
    stage.style.setProperty("--position", String(reduced ? next : position));
    stage.style.setProperty("--time", String(reduced ? next + 1 : time));
  }
  const date = active.day;
  return (
    <Scene className="gp-film-projects" distance={works.length * .65} onFrame={advance}>
      <Chapter number={2 + Number(story.showTime) + Number(story.showWeekends)} title="作品选映" year={snapshot.year} />
      <div className="gp-film-subject">
        <h2>给想法起个名字。</h2>
        <p>选自我名下的 {format(snapshot.repositoryCount)} 个当年新建的公开非复刻仓库</p>
      </div>
      <div className="gp-film-works">
        <div>
          {works.map((work, i) => (
            <article key={work.name} aria-hidden={index !== i} style={{ "--i": i } as CSSProperties}>
              <img src={work.photo.url} loading="lazy" decoding="async" alt=""
                style={{ objectPosition: work.photo.x + "% center" }} />
              <div><em>{work.created.slice(5).replace("-", ".")}</em>{pad(i + 1)} / {pad(works.length)}</div>
              <header>
                <span>{work.language ?? "公开仓库"}</span>
                <h3 style={{ fontSize: work.name.length > 30 ? "5.4cqw" : "7.7cqw" }}>{work.name}</h3>
              </header>
            </article>
          ))}
        </div>
      </div>
      <div className="gp-film-project-note">
        <div>
          <strong>{date?.cn}建仓</strong>
          <a href={active.href} target="_blank" rel="noopener noreferrer" aria-label={`在 GitHub 查看 ${active.name}`}>
            在 GitHub 查看 <span aria-hidden>↗</span>
          </a>
        </div>
        <p>{date?.count
          ? `这一天，公开日历里留下了 ${format(date.count)} 次贡献。`
          : "这一天，一个新仓库有了自己的名字。"}</p>
        <div className="gp-film-reel" aria-hidden>
          {works.map((work, i) => <i key={work.name} style={{ "--i": i } as CSSProperties} />)}
        </div>
      </div>
      <Rule />
    </Scene>
  );
}
