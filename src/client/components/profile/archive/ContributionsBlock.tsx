import { ChevronLeft, ChevronRight } from "lucide-react";
import type { CSSProperties, SyntheticEvent } from "react";
import { useState } from "react";
import type { ProfileView } from "@/shared/types/profile";

function heatLevel(count: number, maxDay: number): 0 | 1 | 2 | 3 | 4 {
  if (!count || count <= 0) return 0;
  const ratio = Math.sqrt(count / Math.max(1, maxDay));
  if (ratio > 0.72) return 4;
  if (ratio > 0.48) return 3;
  if (ratio > 0.26) return 2;
  return 1;
}

export function ContributionsBlock({ profile }: { profile: ProfileView }) {
  const { yearlyTrend, peakYear, calendarWeeks, rhythm } = profile;
  const rollingOnly = profile.meta.publicCalendar && profile.meta.yearsPartial;
  const calendarLabel = profile.meta.publicCalendar ? "近一年" : "近 365 天";
  const maxYear = Math.max(1, ...yearlyTrend.map((y) => y.total));
  const maxDay = Math.max(1, rhythm.peakDay.count);
  const days = calendarWeeks.flatMap((week) => week.days);
  const [selected, setDay] = useState<number>();
  const day = Math.min(selected ?? days.length - 1, days.length - 1);
  const current = days[day];
  const hint = current ? `${current.date} · ${current.count} 次贡献` : "";
  const movement: Record<string, number> = {
    ArrowLeft: -7,
    ArrowRight: 7,
    ArrowUp: -1,
    ArrowDown: 1,
    Home: -days.length,
    End: days.length,
  };

  function highlight(event: SyntheticEvent) {
    if (!(event.target instanceof HTMLElement)) return;
    const index = event.target.dataset.index;
    if (index !== undefined && Number(index) !== day) setDay(Number(index));
  }
  const showYears = !rollingOnly && yearlyTrend.length > 0;
  // Each row has its own baseline. Balance long histories on narrow screens.
  const n = yearlyTrend.length;
  const perRow = maxYear >= 100000 ? 6 : maxYear >= 10000 ? 8 : 10;
  const width = (limit: number) => Math.ceil(n / Math.ceil(n / limit));
  let offset = 0;
  return (
    <section className="gp-arc-section">
      <div className="gp-arc-title gp-arc-years-head">
        <span>06</span>
        <h3>{rollingOnly ? "贡献数据说明" : "历年贡献"}</h3>
        {showYears && n > 1 && (
          <span className="gp-arc-period">
            {yearlyTrend[0].year} — {yearlyTrend[n - 1].year}
          </span>
        )}
        {peakYear && !profile.meta.yearsPartial && (
          <span className="gp-arc-side">
            峰值年份{" "}
            <b>
              {peakYear.year} · {peakYear.total.toLocaleString("zh-CN")} 次
            </b>
          </span>
        )}
      </div>
      {profile.meta.publicCalendar && (
        <p className="gp-arc-note">
          贡献总数来自 GitHub 公开贡献日历。日历未提供提交、PR、Issue
          和代码审查（Review）的明细，因此无法计算能力评分。
        </p>
      )}
      {profile.meta.yearsPartial && (
        <p className="gp-arc-note">多年记录暂不可用，当前仅展示可获取的数据。</p>
      )}
      {showYears && (
        <div
          className="gp-arc-yearly"
          role="list"
          aria-label="每年贡献次数"
          style={
            {
              "--arc-cols": width(maxYear >= 100000 ? 16 : 20),
              "--arc-mid": width(perRow + 4),
              "--arc-small": width(perRow),
              "--arc-narrow": width(perRow - 2),
            } as CSSProperties
          }
        >
          {yearlyTrend.map(({ year, total }) => {
            const value = total.toLocaleString("zh-CN");
            const title = `${year} 年 · ${value} 次贡献`;
            return (
              <div
                className="gp-arc-year"
                key={year}
                role="listitem"
                data-peak={year === peakYear?.year}
                title={title}
                aria-label={title}
              >
                <b>{value}</b>
                <div className="gp-arc-year-track">
                  <i style={{ height: `${Math.max(3, Math.round((total / maxYear) * 100))}%` }} />
                </div>
                <span>{year}</span>
              </div>
            );
          })}
        </div>
      )}
      <div className="gp-arc-heat-head">
        <span>
          {calendarLabel} · <b>{rhythm.lastYearTotal.toLocaleString("zh-CN")}</b> 次贡献
        </span>
        <div className="gp-arc-scale" aria-hidden>
          <span>低</span>
          {[0, 1, 2, 3, 4].map((level) => (
            <i key={level} data-grade={level} />
          ))}
          <span>
            高
            <span className="gp-arc-label-long">
              {" "}
              · {profile.meta.publicCalendar ? "近一年活跃度" : "52 周活跃度"}
            </span>
          </span>
        </div>
      </div>
      {current ? (
        <>
          <div
            className="gp-arc-calendar"
            role="slider"
            aria-label={calendarLabel + "贡献日历"}
            aria-valuemin={0}
            aria-valuemax={days.length - 1}
            aria-valuenow={day}
            aria-valuetext={hint}
            tabIndex={0}
            style={{ "--arc-weeks": calendarWeeks.length } as CSSProperties}
            onPointerOver={highlight}
            onClick={highlight}
            onKeyDown={(event) => {
              const delta = movement[event.key];
              if (typeof delta !== "number") return;
              event.preventDefault();
              setDay(Math.max(0, Math.min(day + delta, days.length - 1)));
            }}
          >
            {calendarWeeks.map((week, i) => (
              <div className="gp-arc-week" key={i}>
                {week.days.map(({ date, count, weekday }) => {
                  const index = offset++;
                  return (
                    <i
                      className="gp-arc-day"
                      key={date}
                      data-grade={heatLevel(count, maxDay)}
                      data-index={index}
                      data-active={day === index}
                      title={`${date} · ${count} 次贡献`}
                      style={{ gridRow: weekday + 1 }}
                    />
                  );
                })}
              </div>
            ))}
          </div>
          <div className="gp-arc-readout">
            <button
              className="gp-arc-step"
              onClick={() => setDay(day - 1)}
              disabled={day === 0}
              aria-label="前一天"
            >
              <ChevronLeft size={16} aria-hidden />
            </button>
            <output aria-live="polite">{hint}</output>
            <button
              className="gp-arc-step"
              onClick={() => setDay(day + 1)}
              disabled={day === days.length - 1}
              aria-label="后一天"
            >
              <ChevronRight size={16} aria-hidden />
            </button>
            <span>选择日期查看贡献，区间表示活跃等级</span>
          </div>
        </>
      ) : (
        <p className="gp-arc-empty">暂无记录</p>
      )}
      <dl className="gp-arc-summary">
        <div>
          <dt>最长连击</dt>
          <dd>
            {rhythm.longestStreak}
            <small>天</small>
          </dd>
        </div>
        <div>
          <dt>峰值日</dt>
          <dd>
            {rhythm.peakDay.date ? (
              <>
                {rhythm.peakDay.date}
                <small>{rhythm.peakDay.count} 次</small>
              </>
            ) : (
              "—"
            )}
          </dd>
        </div>
        <div>
          <dt>周末比</dt>
          <dd>{rhythm.weekendRatioPct}%</dd>
        </div>
        <div>
          <dt>节奏类型</dt>
          <dd className="gp-arc-rhythm">{rhythm.rhythmTypeZh}</dd>
        </div>
      </dl>
    </section>
  );
}
