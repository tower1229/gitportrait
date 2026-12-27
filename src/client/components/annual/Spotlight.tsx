import { useRef, useState, type CSSProperties } from "react";
import { useFilmScrub } from "@/hooks/use-film-scrub";
import { format, pad, type Day } from "@/lib/annual/calendar";
import { duration, featureCaption, featureIndex } from "@/lib/annual/feature";
import { ease, type Frame } from "@/lib/annual/motion";
import type { AnnualStory } from "@/lib/annual/story";
import { Chapter, Rule, Scene } from "./Film";
import "./spotlight.css";

type ShotProps = { story: AnnualStory; index: number };

function FilmStrips({ story, index }: ShotProps) {
  return (
    <div className="gp-film-strips" aria-hidden>
      {story.reels.map(({ from, to, length, weekly }, row) => {
        const top = story.reels.length === 1 ? 50 : 12 + row * 36;
        const style = {
          "--cell": 100 / length + "%",
          "--offset": (5 - from.weekday) * 100 / length + "%",
          "--phase": row,
          "--rows": story.reels.length,
        } as CSSProperties;
        return (
          <div key={from.index} className="gp-film-strip" style={style} data-current={row === index}>
            <div>
              <img src={story.photo.url} style={{ objectPosition: `50% ${top}%` }} loading="lazy" alt="" />
              <header><em>{from.date} — {to.date}</em>连续 {length} {weekly ? "周" : "天"}</header>
              <i data-weekly={weekly} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

interface DialProps extends ShotProps {
  pick: (index: number) => void;
  onPick: (day: Day) => void;
}

function MonthDial({ story, index, pick, onPick }: DialProps) {
  const { month, monthName, monthPeak } = story.calendar;
  const day = month[index];
  const controls = useFilmScrub({
    min: 0, max: month.length - 1, value: index, onSelect: pick, onCommit: next => onPick(month[next]),
  });
  return (
    <div className="gp-film-dial gp-film-scrub" {...controls}
      aria-label={monthName + "的放映盘，左右拨动选日"} aria-valuetext={`${day.cn}，${day.count} 次贡献`}>
      <svg viewBox="0 0 342 342" fill="none" aria-hidden>
        <g transform="translate(171 171)" stroke="var(--accent)">
          <circle r="98" opacity=".24" /><circle r="94" strokeDasharray="1 6" opacity=".55" />
          <circle r="137" opacity=".19" /><circle r="84" opacity=".09" />
        </g>
        {month.map((date, i) => {
          const angle = 360 * i / month.length;
          const radian = angle * Math.PI / 180;
          const work = story.calendar.monthWorks.some(w => w.day === date);
          const stroke = work ? "var(--accent)" : i === index ? "#fff8ea" : date.count ? "var(--cool)" : "#455067";
          const size = date.count ? 6 + 22 * Math.sqrt(date.count / monthPeak.count) : 2;
          return (
            <g key={i}>
              <g transform={`rotate(${angle} 171 171)`}>
                <path d={`M171 67v-${size}`} strokeWidth="3" stroke={stroke} strokeLinecap="round" />
                <circle cx="171" cy="67" r={i === index || work ? 4 : 1.8} fill={stroke} />
              </g>
              {i % 5 === 0 && i < month.length - 2 && (
                <text x={171 + 151 * Math.sin(radian)} y={175 - 151 * Math.cos(radian)}>{pad(i + 1)}</text>
              )}
            </g>
          );
        })}
      </svg>
      <div><span>{monthName}</span><em>{pad(day.day)}</em>{format(day.count)} 次贡献</div>
    </div>
  );
}

function Weekend({ story, index }: ShotProps) {
  const { weekdays } = story.calendar;
  const peak = Math.max(...weekdays);
  return (
    <div className="gp-film-week">
      <img src={story.photo.url} loading="lazy" alt="" />
      {weekdays.map((n, i) => (
        <div key={i} data-current={index === i} style={{ "--i": i } as CSSProperties}>
          <em>{format(n)}</em>
          <i style={{ height: (n ? Math.sqrt(n / peak) * 55 + 1.7 : 0.6) + "%" }} />
          <span>{"一二三四五六日"[i]}</span>
        </div>
      ))}
    </div>
  );
}

function Review({ story, index }: ShotProps) {
  const { reviewed, reviewMonths } = story.snapshot;
  if (!reviewMonths) return <img className="gp-film-signal" loading="lazy" src={story.photo.url} alt="" />;
  const peak = Math.max(...reviewMonths);
  return (
    <svg className="gp-film-routes" viewBox="0 0 342 342" fill="none" aria-hidden>
      {reviewMonths.map((n, i) => {
        const x = 17 + i * 28, y = 300 - Math.sqrt(n / peak) * 95;
        const current = i === index;
        return (
          <g key={i} opacity={i > story.calendar.cutoff.month ? 0.25 : 1}>
            {n > 0 && (
              <g opacity={current ? 1 : 0.55} stroke={current ? "var(--accent)" : "var(--cool)"}>
                <path d={`M171 82 C171 156 ${x} 130 ${x} ${y - 10}`} pathLength="1"
                  strokeWidth={current ? 2.7 : 1.15} strokeDasharray="1" />
                <circle cx={x} cy={y} r="3.4" fill="currentColor" />
                <line x1={x} x2={x} y1={y + 6} y2="300" strokeWidth="6" opacity=".48" />
              </g>
            )}
            <text x={x} y="327">{pad(i + 1)}</text>
          </g>
        );
      })}
      <g transform="translate(171 69)" stroke="var(--accent)">
        <circle r="67" strokeDasharray="1 7" opacity=".5" /><circle r="60" opacity=".45" />
        <circle r="52" fill="var(--accent)" />
      </g>
      <text x="171" y="75" style={{ fontSize: reviewed >= 1000 ? 28 : 41 }}>{format(reviewed)}</text>
      <text x="171" y="96">PR</text>
    </svg>
  );
}

function Debut({ story, index }: ShotProps) {
  const { events, peak } = story.calendar;
  const start = Math.max(0, Math.min(index - 2, events.length - 6));
  return (
    <div className="gp-film-slips">
      <div><img src={story.photo.url} loading="lazy" alt="" /></div>
      {events.slice(start, start + 6).map(day => (
        <div key={day.index} data-current={day === events[index]}>
          <em>{day.date}</em>{day.week}
          <i style={{ width: (day.count / peak.count) * 34 + "%" }} />
          <span>{format(day.count)} 次</span>
        </div>
      ))}
    </div>
  );
}

function Finder({ story }: { story: AnnualStory }) {
  const day = story.calendar.events[0];
  return (
    <div className="gp-film-finder">
      <div>
        <img src={story.photo.url} loading="lazy" alt="" />
        <svg viewBox="0 0 342 205" aria-hidden fill="none" stroke="#fff3da">
          <path d="M16 34v-18h18M308 16h18v18M16 171v18h18M308 189h18v-18" strokeWidth="1.5" />
          <path d="M158 102h26M171 89v26" />
        </svg>
        <i />
      </div>
      {day && <div>{story.calendar.days.filter(d => d.month === day.month).map(d => (
        <span key={d.index} data-current={d === day}>{pad(d.day)}</span>
      ))}</div>}
    </div>
  );
}

function Shot({ story, index, pick, onPick }: DialProps) {
  switch (story.feature.kind) {
    case "streak": return <FilmStrips story={story} index={index} />;
    case "month": return <MonthDial story={story} index={index} pick={pick} onPick={onPick} />;
    case "weekend": return <Weekend story={story} index={index} />;
    case "review": return <Review story={story} index={index} />;
    case "moments":
    case "debut": return <Debut story={story} index={index} />;
    default: return <Finder story={story} />;
  }
}

interface Props {
  story: AnnualStory;
  onPick: (day: Day) => void;
}

export function Spotlight({ story, onPick }: Props) {
  const [index, setIndex] = useState(() => featureIndex(story, 0));
  const selectedAt = useRef<number | null>(null);
  const [picked, setPicked] = useState(false);
  const caption = featureCaption(story, index);
  function advance({ enter, travel, scroll, reduced }: Frame, stage: HTMLElement) {
    stage.style.setProperty("--develop", String(reduced ? 1 : ease(0.31, 0.96, enter)));
    stage.style.setProperty("--travel", String(reduced ? 0 : travel));
    if (selectedAt.current !== null) {
      if (Math.abs(scroll - selectedAt.current) < 42) return;
      selectedAt.current = null;
      setPicked(false);
    }
    const next = featureIndex(story, travel);
    if (next !== index) setIndex(next);
  }
  function pick(next: number) {
    selectedAt.current = window.scrollY;
    setIndex(next);
    setPicked(true);
  }
  return (
    <Scene className="gp-film-feature" distance={duration[story.feature.kind]} onFrame={advance}>
      <Chapter number={story.showTime ? 2 : 1} title={story.chapter} year={story.snapshot.year} />
      <div className="gp-film-subject">
        <h2>{caption.title}</h2>
        <p>{caption.deck}</p>
      </div>
      <figure className="gp-film-shot"><Shot story={story} index={index} pick={pick} onPick={onPick} /></figure>
      <div className="gp-film-summary">
        <div><em>{caption.date}</em>{caption.metric}</div>
        <p>{caption.detail}</p>
        <span>{picked ? "这一格，已印在票根上。" : caption.note}</span>
      </div>
      <Rule />
    </Scene>
  );
}
