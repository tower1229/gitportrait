import { useState, type Ref } from "react";
import { Aperture, Star } from "lucide-react";
import { useTranslation } from "react-i18next";
import type {
  PrideMetricKey,
  ProfileDataResponse,
  SoulPortraitResult,
} from "@/shared/types/profile";
import { selectedRepos } from "@/lib/profile";
import "./poster.css";

type Identity = ProfileDataResponse["identity"];

function FilmFrame({
  identity,
  portrait,
}: {
  identity: Identity;
  portrait?: string;
}) {
  const [src, setSrc] = useState(portrait || identity.avatarUrl);
  return (
    <figure
      className="film-frame"
      data-portrait={!!portrait && src === portrait}
    >
      <div>
        <span aria-hidden>{identity.login.slice(0, 2).toUpperCase()}</span>
        {src && (
          <img
            crossOrigin="anonymous"
            src={src}
            alt={identity.name || identity.login}
            onError={() =>
              setSrc(src === identity.avatarUrl ? "" : identity.avatarUrl)
            }
          />
        )}
      </div>
      <figcaption>
        35 毫米 <i /> {identity.createdAt.slice(0, 10).replaceAll("-", "")}
      </figcaption>
    </figure>
  );
}

function LanguageBar({ languages }: Pick<ProfileDataResponse, "languages">) {
  const { t } = useTranslation();
  return (
    <section className="film-languages">
      <h3>{t("cinema.languages")}</h3>
      {languages.length ? (
        <>
          <div className="film-bar">
            {languages.map((lang) => (
              <i
                key={lang.name}
                title={`${lang.name} · ${lang.percentage}%`}
                style={{
                  width: `${lang.percentage}%`,
                  backgroundColor: lang.color,
                }}
              />
            ))}
          </div>
          <div className="film-legend">
            {languages.slice(0, 5).map((lang) => (
              <span key={lang.name}>
                <i style={{ backgroundColor: lang.color }} />
                {lang.name} <b>{lang.percentage}%</b>
              </span>
            ))}
          </div>
        </>
      ) : (
        <p>{t("cinema.empty")}</p>
      )}
    </section>
  );
}

function Rhythm({
  rhythm,
  calendarWeeks,
}: Pick<ProfileDataResponse, "rhythm" | "calendarWeeks">) {
  const { t } = useTranslation();
  const weeks = calendarWeeks.slice(-52);
  const peak = Math.max(1, ...weeks.map((w) => w.total));
  return (
    <section className="film-rhythm">
      <h3>
        {t("cinema.rhythm")}
        <span>{rhythm.rhythmTypeZh}</span>
      </h3>
      <div className="film-wave">
        {weeks.map((week, index) => (
          <i
            key={index}
            style={{
              height: `${Math.max(5, (100 * week.total) / peak)}%`,
              opacity: week.total ? 1 : 0.3,
            }}
            title={`${week.days[0]?.date} · ${week.total}`}
          />
        ))}
      </div>
      <div className="film-legend">
        <span>
          {t("cinema.streak")} <b>{rhythm.longestStreak} 天</b>
        </span>
        <span>
          {t("cinema.peak")}{" "}
          <b>
            {rhythm.peakDay.date
              ? `${rhythm.peakDay.date} (${rhythm.peakDay.count})`
              : "—"}
          </b>
        </span>
        <span>
          {t("cinema.weekend")} <b>{rhythm.weekendRatioPct}%</b>
        </span>
      </div>
    </section>
  );
}

export function SoulPosterCard({
  ref,
  profile,
  soul,
  portrait,
  metrics,
}: {
  ref: Ref<HTMLElement>;
  profile: ProfileDataResponse;
  soul?: SoulPortraitResult | null;
  portrait?: string;
  metrics: PrideMetricKey[];
}) {
  const { t } = useTranslation();
  const { identity, scores } = profile;
  const repos = selectedRepos(profile).slice(0, 3);
  return (
    <article ref={ref} className="film" data-palette={soul?.palette || "noir"}>
      <div className="film-stock">
        <header className="film-head">
          <span>
            GITPORTRAIT <i /> {identity.createdAt.slice(0, 4)}
          </span>
          <b>
            {scores.overallGrade} · {scores.totalScore.toFixed(1)}
          </b>
        </header>
        <div className="film-lead">
          <FilmFrame key={portrait} identity={identity} portrait={portrait} />
          <div>
            <h1>
              {identity.name || identity.login} <span>@{identity.login}</span>
            </h1>
            {soul ? (
              <div className="film-soul">
                <p>
                  {soul.movieWork} · {soul.movieRole}
                </p>
                <strong>{soul.archetypeTitle}</strong>
                <h2>{soul.tagline}</h2>
              </div>
            ) : (
              <div className="film-bio">
                <h2>{profile.stats.influenceArchetypeZh}</h2>
                <p>
                  {t("cinema.since")} {identity.createdAt.slice(0, 4)} ·{" "}
                  {identity.followers.toLocaleString("zh-CN")} {t("cinema.followers")}
                </p>
              </div>
            )}
          </div>
        </div>
        {soul && (
          <div className="film-traits">
            {soul.traits.slice(0, 3).map(({ label, evidence }, i) => (
              <div key={i}>
                <strong>
                  <span>0{i + 1}</span> {label}
                </strong>
                <p>{evidence}</p>
              </div>
            ))}
          </div>
        )}
        <dl className="film-metrics">
          {metrics.map((key) => {
            const item = profile.prideMetrics.find((m) => m.key === key);
            if (!item) return null;
            return (
              <div key={key}>
                <dt>{item.labelZh}</dt>
                <dd title={item.value.toLocaleString("zh-CN")}>{item.displayValue}</dd>
              </div>
            );
          })}
        </dl>
        <LanguageBar languages={profile.languages} />
        <Rhythm rhythm={profile.rhythm} calendarWeeks={profile.calendarWeeks} />
        <section className="film-repos">
          <h3>{t("cinema.featuredRepos")}</h3>
          <div>
            {repos.map((repo) => (
              <div key={repo.url}>
                <strong>{repo.name}</strong>
                <span>
                  {repo.language && (
                    <>
                      <i
                        style={{
                          backgroundColor: repo.languageColor || "#aaa",
                        }}
                      />
                      {repo.language}
                    </>
                  )}
                  <Star size={12} />
                  {repo.stars.toLocaleString("zh-CN")} · {repo.spanYears} 年
                </span>
              </div>
            ))}
            {!repos.length && <p>{t("cinema.empty")}</p>}
          </div>
        </section>
        <footer>
          <Aperture size={17} />
          gitportrait · /p/{identity.login}
          <i />
        </footer>
      </div>
    </article>
  );
}
