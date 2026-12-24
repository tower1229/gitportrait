import { useState } from "react";
import { ArrowUpRight, ChevronDown, Star } from "lucide-react";
import { selectedRepos } from "@/lib/profile";
import type {
  PrideMetricKey,
  ProfileView,
  ProfileRepoItem,
  SoulPortraitResult,
} from "@/shared/types/profile";

function Projects({
  title,
  repos,
}: {
  title: string;
  repos: ProfileRepoItem[];
}) {
  return (
    <section>
      <h3>{title}</h3>
      {!repos.length && <p>暂无记录</p>}
      {repos.map((repo) => (
        <a
          key={repo.url}
          href={repo.url}
          target="_blank"
          rel="noopener noreferrer"
          className="gp-project"
        >
          <strong>{repo.name}</strong>
          <Star size={13} />
          {repo.stars.toLocaleString("zh-CN")}
          <ArrowUpRight size={16} />
          <span>
            {repo.language && (
              <>
                <i style={{ backgroundColor: repo.languageColor || "#aaa" }} />
                {repo.language} ·{" "}
              </>
            )}
            {repo.spanYears} 年
          </span>
          {repo.description && <span>{repo.description}</span>}
        </a>
      ))}
    </section>
  );
}

function Contributions({ profile }: { profile: ProfileView }) {
  const { yearlyTrend, peakYear, calendarWeeks, rhythm } = profile;
  const rollingOnly = profile.meta.publicCalendar && profile.meta.yearsPartial;
  const calendarLabel = profile.meta.publicCalendar ? "近一年" : "近 365 天";
  const maxYear = Math.max(1, ...yearlyTrend.map((y) => y.total));
  const maxDay = Math.max(1, rhythm.peakDay.count);
  const days = calendarWeeks.flatMap((week) => week.days);
  const [day, setDay] = useState(days.length - 1);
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
  return (
    <>
      <section>
        <h3>
          {rollingOnly ? "贡献数据说明" : "历年贡献"}
          {peakYear && !profile.meta.yearsPartial && (
            <span>峰值年份 · {peakYear.year}</span>
          )}
        </h3>
        {profile.meta.publicCalendar && (
          <p>
            贡献总数来自 GitHub 公开贡献日历。日历未提供提交、PR、Issue 和代码审查（Review）的明细，因此无法计算能力评分。
          </p>
        )}
        {profile.meta.yearsPartial && (
          <p>多年记录暂不可用，当前仅展示可获取的数据。</p>
        )}
        {!rollingOnly && (
          <div className="gp-years">
            {yearlyTrend.map(({ year, total }) => (
              <div key={year} data-peak={year === peakYear?.year}>
                <b>{total.toLocaleString("zh-CN")}</b>
                <i style={{ height: `${(100 * total) / maxYear}px` }} />
                {year}
              </div>
            ))}
          </div>
        )}
      </section>
      <section>
        <h3>
          {calendarLabel}
          <span>{rhythm.lastYearTotal.toLocaleString("zh-CN")} 次贡献</span>
        </h3>
        {current ? (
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
                  return (
                    <i
                      key={date}
                      title={entryHint}
                      data-current={entry === current}
                      onPointerEnter={() => setDay(days.indexOf(entry))}
                      style={{
                        gridRow: weekday + 1,
                        opacity: count
                          ? 0.24 + 0.76 * Math.sqrt(count / maxDay)
                          : 0.1,
                      }}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        ) : (
          <p>暂无记录</p>
        )}
        {current && <output>{hint}</output>}
        <h3>
          {profile.meta.publicCalendar ? "近一年活跃度" : "52 周活跃度"}
          <span>{rhythm.rhythmTypeZh}</span>
        </h3>
        <div className="gp-legend">
          <span>
            最长连击 <b>{rhythm.longestStreak} 天</b>
          </span>
          <span>
            峰值日{" "}
            <b>
              {rhythm.peakDay.date
                ? `${rhythm.peakDay.date} (${rhythm.peakDay.count})`
                : "—"}
            </b>
          </span>
          <span>
            周末比 <b>{rhythm.weekendRatioPct}%</b>
          </span>
        </div>
      </section>
    </>
  );
}

function hasRoleText(field?: string | null) {
  const text = typeof field === "string" ? field.trim() : "";
  return text !== "" && text !== "—";
}

export function Archive({
  profile,
  soul,
  metrics,
}: {
  metrics: PrideMetricKey[];
  profile: ProfileView;
  soul?: SoulPortraitResult | null;
}) {
  const { identity, scores, languages } = profile;
  const dimensions = scores
    ? [
        { name: "提交", score: scores.commitScore },
        { name: "协作", score: scores.collaborationScore },
        { name: "影响力", score: scores.influenceScore },
        { name: "探索", score: scores.explorationScore },
      ]
    : [];
  return (
    <details className="gp-archive">
      <summary>
        深度档案
        <ChevronDown size={20} />
      </summary>
      <section className="gp-record">
        <h3>
          {identity.name || identity.login}
          <span>@{identity.login}</span>
        </h3>
        <p>
          {identity.createdAt.slice(0, 10)} 加入 GitHub ·{" "}
          {identity.followers.toLocaleString("zh-CN")} 关注者
        </p>
        {profile.meta.publicCalendar && (
          <p>
            <small>
              本机预览仅使用公开资料生成判词；使用免费模型时，服务提供商可能保留输入和输出用于改进模型。
            </small>
          </p>
        )}
        <blockquote>
          {soul?.tagline || profile.stats.influenceArchetypeZh}
        </blockquote>
        <dl>
          {metrics.map((key) => {
            const metric = profile.prideMetrics.find((m) => m.key === key);
            return (
              metric && (
                <div key={key}>
                  <dt>{metric.labelZh}</dt>
                  <dd>
                    {metric.key === "accountYears" ||
                    metric.key === "longestStreak"
                      ? metric.displayValue
                      : metric.value.toLocaleString("zh-CN")}
                  </dd>
                </div>
              )
            );
          })}
        </dl>
      </section>
      {soul && (
        <>
          <section>
            <h3>
              {soul.archetypeTitle}
              <span>深度凝视</span>
            </h3>
            <p>{soul.gazeParagraph}</p>
            {hasRoleText(soul.movieWork) && hasRoleText(soul.movieRole) && (
              <>
                <h3>角色映射</h3>
                <strong>
                  {soul.movieWork} · {soul.movieRole}
                </strong>
                {hasRoleText(soul.roleReason) && <p>{soul.roleReason}</p>}
              </>
            )}
          </section>
          {soul.traits.length > 0 && (
            <section>
              <h3>代码特质</h3>
              {soul.traits.map(({ label, evidence }, index) => (
                <div className="gp-trait" key={index}>
                  <strong>{label}</strong>
                  <p>{evidence}</p>
                </div>
              ))}
            </section>
          )}
        </>
      )}
      <section>
        <h3>语言分布</h3>
        {languages.length ? (
          <>
            <div className="gp-languages" aria-hidden="true">
              {languages.map((lang) => (
                <i
                  key={lang.name}
                  style={{
                    width: lang.percentage + "%",
                    backgroundColor: lang.color,
                  }}
                />
              ))}
            </div>
            <div className="gp-legend">
              {languages.map((lang) => (
                <span key={lang.name}>
                  <i style={{ backgroundColor: lang.color }} />
                  {lang.name} <b>{lang.percentage}%</b>
                </span>
              ))}
            </div>
          </>
        ) : (
          <p>暂无记录</p>
        )}
      </section>
      <Contributions profile={profile} />
      {scores && (
        <section className="gp-skills">
          <h3>
            四维能力
            <span>
              综合评级 {scores.overallGrade} · {scores.totalScore.toFixed(1)}
            </span>
          </h3>
          {dimensions.map(({ name, score }) => (
            <div key={name}>
              {name}
              <div>
                <i style={{ width: `${Math.max(0, Math.min(100, score))}%` }} />
              </div>
              <b>{score.toFixed(1)}</b>
            </div>
          ))}
        </section>
      )}
      <div className="gp-projects">
        <Projects title="代表作" repos={selectedRepos(profile)} />
        <Projects title="最近活跃" repos={profile.recentRepos} />
      </div>
    </details>
  );
}
