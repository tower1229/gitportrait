import { memo, useRef, useState, type CSSProperties } from "react";
import { MoveHorizontal } from "lucide-react";
import { useFilmScrub } from "@/hooks/use-film-scrub";
import { format, nearestDay, pad, type Day } from "@/lib/annual/calendar";
import { ease, timelineIndex, type Frame } from "@/lib/annual/motion";
import type { AnnualStory } from "@/lib/annual/story";
import { Chapter, Rule, Scene } from "./Film";
import "./timeline.css";

const LightColumns = memo(function LightColumns({ story }: { story: AnnualStory }) {
  const { calendar, tags } = story;
  return (
    <>
      <div className="gp-film-columns" aria-hidden>
        {calendar.bars.map((height, i) => (
          <i
            key={i}
            style={{ height: height * 94 + "%", "--stagger": i / 250 } as CSSProperties}
            data-mark={tags.some(t => t.day.column === i)}
          />
        ))}
      </div>
      <svg className="gp-film-lines" viewBox="0 0 342 214" fill="none" aria-hidden>
        {tags.map(tag => {
          const x = tag.x * 342, top = 204 - calendar.bars[tag.day.column] * 126;
          const anchor = tag.anchor * 342;
          return (
            <g key={tag.day.index}>
              <path d={`M${anchor} 55 C${anchor} 70 ${x} 57 ${x} 74 V${top}`} stroke="currentColor" />
              <circle cx={x} cy={top} r="2.4" fill="currentColor" />
            </g>
          );
        })}
      </svg>
      <div className="gp-film-months" aria-hidden>
        {Array.from({ length: 12 }, (_, i) => <span key={i}>{pad(i + 1)}</span>)}
      </div>
    </>
  );
});

interface Props {
  story: AnnualStory;
  onPick: (day: Day) => void;
}

export function Timeline({ story, onPick }: Props) {
  const { tags, snapshot, calendar } = story;
  const [index, setIndex] = useState(tags[0].day.index);
  const selectedAt = useRef<number | null>(null);
  const day = calendar.days[index];
  const tag = tags.find(item => item.day.index === index);
  const [picked, setPicked] = useState(false);
  const scrub = useFilmScrub({
    min: 0, max: calendar.days.length - 1, value: index,
    atOffset: offset => nearestDay(calendar.days, offset),
    onSelect(next) {
      selectedAt.current = window.scrollY;
      setIndex(next);
      setPicked(true);
    },
    onCommit: next => onPick(calendar.days[next]),
  });
  function advance({ travel, enter, scroll, reduced }: Frame, stage: HTMLElement) {
    const rise = reduced ? 1 : ease(0.28, 0.96, enter);
    stage.style.setProperty("--rise", String(rise));
    if (selectedAt.current !== null) {
      if (Math.abs(scroll - selectedAt.current) < 42) return;
      selectedAt.current = null;
      setPicked(false);
    }
    const next = timelineIndex(tags, calendar.events, travel, reduced);
    if (next !== index) setIndex(next);
  }

  const detail = story.feature.kind === "streak" && day.streak > 1
    ? `连续第 ${day.streak} 天。`
    : day.count ? `这天有 ${format(day.count)} 次贡献。` : "这天没有公开贡献。";
  const caption = tag?.caption ?? `${day.cn}，${day.week}。\n${detail}`;
  return (
    <Scene className="gp-film-time" distance={1.28} onFrame={advance}>
      <Chapter number={1} title="这一年的刻度" year={snapshot.year} />
      <div className="gp-film-time-caption">
        <div><span>{snapshot.year}.{day.date}</span><i aria-hidden />已活跃 {day.active} 天</div>
        <h2>{caption}</h2>
      </div>
      <div className="gp-film-totals">
        <div>年内累计贡献<span><b>{format(day.total)}</b> 次</span></div>
        <div>当天贡献<span><b>{format(day.count)}</b> 次</span></div>
      </div>
      <div
        className="gp-film-chart gp-film-scrub"
        {...scrub}
        aria-label="年度时间轴，左右滑动或按左右方向键选日"
        aria-valuetext={`${day.cn}，${day.count} 次贡献`}
      >
        <LightColumns story={story} />
        <div className="gp-film-annotations" aria-hidden>
          {tags.map(item => (
            <div key={item.day.index} data-current={item === tag}>
              <em>{item.day.date}</em>{item.label}
            </div>
          ))}
        </div>
        <div className="gp-film-cursor" aria-hidden style={{ transform: `translateX(${day.x * 100}%)` }} />
      </div>
      <p className="gp-film-scrub-note">
        <MoveHorizontal size={15} aria-hidden />
        {picked ? `${day.cn}，已印在片尾票根上` : "左右轻扫，可以留住一天"}
      </p>
      <div className="gp-film-time-note">
        <div>截至 {calendar.cutoff.cn}<span>{calendar.active} 个活跃日</span></div>
        <p>{story.highlight}</p>
      </div>
      <Rule />
    </Scene>
  );
}
