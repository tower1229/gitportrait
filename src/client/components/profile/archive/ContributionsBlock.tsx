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
  const [day, setDay] = useState(Math.max(0, days.length - 1));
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
  const yearRange =
    yearlyTrend.length > 1
      ? `（${yearlyTrend[0].year} — ${yearlyTrend[yearlyTrend.length - 1].year}）`
      : "";

  return (
    <div className="gp-folio-contrib">
      <div className="gp-folio-head">
        <h3>
          {rollingOnly ? "贡献数据说明" : `历年贡献${yearRange}`}
        </h3>
        <div className="gp-folio-head-right">
          {peakYear && !profile.meta.yearsPartial && (
            <span className="gp-peak-note">
              峰值年份 ·{" "}
              <em>
                {peakYear.year}（{peakYear.total.toLocaleString("zh-CN")} 次）
              </em>
            </span>
          )}
          <span className="gp-folio-num">06</span>
        </div>
      </div>

      {profile.meta.publicCalendar && (
        <p className="gp-folio-notice">
          贡献总数来自 GitHub 公开贡献日历。日历未提供提交、PR、Issue
          和代码审查（Review）的明细，因此无法计算能力评分。
        </p>
      )}
      {profile.meta.yearsPartial && (
        <p className="gp-folio-notice">
          多年记录暂不可用，当前仅展示可获取的数据。
        </p>
      )}

      {!rollingOnly && yearlyTrend.length > 0 && (
        <div className="gp-years-chart">
          <div className="gp-years" style={{ ["--gp-year-cols" as string]: yearlyTrend.length }}>
            {yearlyTrend.map(({ year, total }) => {
              const isPeak = year === peakYear?.year;
              const barHeight = Math.max(4, Math.round((total / maxYear) * 130));
              return (
                <div
                  key={year}
                  className="gp-year-col"
                  data-peak={isPeak ? "true" : "false"}
                >
                  <b>{total.toLocaleString("zh-CN")}</b>
                  <div className="gp-year-track">
                    <i style={{ height: `${barHeight}px` }} />
                  </div>
                  <span>{year}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="gp-heatmap-block">
        <div className="gp-heatmap-head">
          <span className="gp-heatmap-total">
            {calendarLabel} ·{" "}
            <strong>
              {rhythm.lastYearTotal.toLocaleString("zh-CN")} 次贡献
            </strong>
          </span>
          <div className="gp-heatmap-scale" aria-hidden="true">
            <span>低</span>
            <i data-level="0" />
            <i data-level="1" />
            <i data-level="2" />
            <i data-level="3" />
            <i data-level="4" />
            <span>
              高 · {profile.meta.publicCalendar ? "近一年活跃度" : "52 周活跃度"}
            </span>
          </div>
        </div>

        {current ? (
          <div className="gp-calendar-well">
            <div
              className="gp-calendar"
              tabIndex={0}
              role="slider"
              aria-label={calendarLabel}
              aria-valuemin={0}
              aria-valuemax={days.length - 1}
              aria-valuenow={day}
              aria-valuetext={hint}
              onKeyDown={(event) => {
                const delta = movement[event.key];
                if (!delta) return;
                event.preventDefault();
                setDay(Math.max(0, Math.min(day + delta, days.length - 1)));
              }}
            >
              {calendarWeeks.map((week, i) => (
                <div key={i}>
                  {week.days.map((entry) => {
                    const { date, count, weekday } = entry;
                    const entryHint = `${date} · ${count} 次贡献`;
                    const level = heatLevel(count, maxDay);
                    return (
                      <i
                        key={date}
                        title={entryHint}
                        data-level={level}
                        data-current={entry === current}
                        onPointerEnter={() => setDay(days.indexOf(entry))}
                        style={{ gridRow: weekday + 1 }}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="gp-folio-empty">暂无记录</p>
        )}

        {current && <output className="gp-calendar-output">{hint}</output>}

        <div className="gp-rhythm-stats">
          <div>
            <span>最长连击</span>
            <strong>{rhythm.longestStreak} 天</strong>
          </div>
          <div>
            <span>峰值日</span>
            <strong>
              {rhythm.peakDay.date
                ? `${rhythm.peakDay.date} (${rhythm.peakDay.count})`
                : "—"}
            </strong>
          </div>
          <div>
            <span>周末比</span>
            <strong>{rhythm.weekendRatioPct}%</strong>
          </div>
          <div>
            <span>节奏类型</span>
            <strong className="gp-rhythm-type">{rhythm.rhythmTypeZh}</strong>
          </div>
        </div>
      </div>
    </div>
  );
}
