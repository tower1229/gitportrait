import { useState } from "react";
import { ArrowUpRight, ChevronDown, Star } from "lucide-react";
import { useTranslation } from "react-i18next";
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
  const { t } = useTranslation();
  return (
    <section>
      <h3>{title}</h3>
      {!repos.length && <p>{t("cinema.empty")}</p>}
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
  const { t } = useTranslation();
  const { yearlyTrend, peakYear, calendarWeeks, rhythm } = profile;
  const rollingOnly = profile.meta.publicCalendar && profile.meta.yearsPartial;
  const calendarLabel = t(profile.meta.publicCalendar ? "cinema.rollingYear" : "cinema.calendar");
  const maxYear = Math.max(1, ...yearlyTrend.map((y) => y.total));
  const maxDay = Math.max(1, rhythm.peakDay.count);
  const days = calendarWeeks.flatMap((week) => week.days);
  const [day, setDay] = useState(days.length - 1);
  const current = days[day];
  const hint = current
    ? current.date + " · " + t("cinema.contributions", { n: current.count })
    : "";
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
          {t(rollingOnly ? "cinema.calendarSource" : "cinema.trend")}
          {peakYear && !profile.meta.yearsPartial && (
            <span>{t("cinema.peakYear", { year: peakYear.year })}</span>
          )}
        </h3>
        {profile.meta.publicCalendar && <p>{t("cinema.publicCalendar")}</p>}
        {profile.meta.yearsPartial && <p>{t("cinema.partial")}</p>}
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
          <span>
            {t("cinema.contributions", {
              n: rhythm.lastYearTotal.toLocaleString("zh-CN"),
            })}
          </span>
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
                  const hint =
                    date + " · " + t("cinema.contributions", { n: count });
                  return (
                    <i
                      key={date}
                      title={hint}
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
        ) : <p>{t("cinema.empty")}</p>}
        {current && <output>{hint}</output>}
        <h3>
          {t(profile.meta.publicCalendar ? "cinema.rollingRhythm" : "cinema.rhythm")}
          <span>{rhythm.rhythmTypeZh}</span>
        </h3>
        <div className="gp-legend">
          <span>{t("cinema.streak")} <b>{rhythm.longestStreak} 天</b></span>
          <span>
            {t("cinema.peak")}{" "}
            <b>
              {rhythm.peakDay.date
                ? `${rhythm.peakDay.date} (${rhythm.peakDay.count})`
                : "—"}
            </b>
          </span>
          <span>{t("cinema.weekend")} <b>{rhythm.weekendRatioPct}%</b></span>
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
  const { t } = useTranslation();
  const { identity, scores, languages } = profile;
  const dimensions = scores ? [
    { name: "commit", score: scores.commitScore },
    { name: "collab", score: scores.collaborationScore },
    { name: "influence", score: scores.influenceScore },
    { name: "exploration", score: scores.explorationScore },
  ] : [];
  return (
    <details className="gp-archive">
      <summary>
        {t("cinema.archive")}
        <ChevronDown size={20} />
      </summary>
      <section className="gp-record">
        <h3>
          {identity.name || identity.login}
          <span>@{identity.login}</span>
        </h3>
        <p>
          {identity.createdAt.slice(0, 10)} {t("cinema.since")} ·{" "}
          {identity.followers.toLocaleString("zh-CN")} {t("cinema.followers")}
        </p>
        {profile.meta.publicCalendar && (
          <p><small>{t("cinema.localSoulNotice")}</small></p>
        )}
        <blockquote>{soul?.tagline || profile.stats.influenceArchetypeZh}</blockquote>
        <dl>
          {metrics.map((key) => {
            const metric = profile.prideMetrics.find((m) => m.key === key);
            return metric && (
              <div key={key}>
                <dt>{metric.labelZh}</dt>
                <dd>
                  {metric.key === "accountYears" || metric.key === "longestStreak"
                    ? metric.displayValue
                    : metric.value.toLocaleString("zh-CN")}
                </dd>
              </div>
            );
          })}
        </dl>
      </section>
      {soul && (
        <>
          <section>
            <h3>{soul.archetypeTitle}<span>{t("cinema.gaze")}</span></h3>
            <p>{soul.gazeParagraph}</p>
            {hasRoleText(soul.movieWork) && hasRoleText(soul.movieRole) && (
              <>
                <h3>{t("cinema.reason")}</h3>
                <strong>{soul.movieWork} · {soul.movieRole}</strong>
                {hasRoleText(soul.roleReason) && <p>{soul.roleReason}</p>}
              </>
            )}
          </section>
          {soul.traits.length > 0 && (
            <section>
              <h3>{t("cinema.traits")}</h3>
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
        <h3>{t("cinema.languages")}</h3>
        {languages.length ? (
          <>
            <div className="gp-languages" aria-hidden="true">
              {languages.map((lang) => (
                <i
                  key={lang.name}
                  style={{ width: lang.percentage + "%", backgroundColor: lang.color }}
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
        ) : <p>{t("cinema.empty")}</p>}
      </section>
      <Contributions profile={profile} />
      {scores && (
        <section className="gp-skills">
          <h3>
            {t("cinema.dimensions")}
            <span>{t("cinema.rating")} {scores.overallGrade} · {scores.totalScore.toFixed(1)}</span>
          </h3>
          {dimensions.map(({ name, score }) => (
            <div key={name}>
              {t("cinema." + name)}
              <div>
                <i style={{ width: `${Math.max(0, Math.min(100, score))}%` }} />
              </div>
              <b>{score.toFixed(1)}</b>
            </div>
          ))}
        </section>
      )}
      <div className="gp-projects">
        <Projects
          title={t("cinema.featuredRepos")}
          repos={selectedRepos(profile)}
        />
        <Projects title={t("cinema.recent")} repos={profile.recentRepos} />
      </div>
    </details>
  );
}
