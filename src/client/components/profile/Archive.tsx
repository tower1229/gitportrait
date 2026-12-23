import { useState } from "react";
import { ArrowUpRight, ChevronDown, Star } from "lucide-react";
import { useTranslation } from "react-i18next";
import { selectedRepos } from "@/lib/profile";
import type {
  ProfileDataResponse,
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
          {repo.description && <span>{repo.description}</span>}
        </a>
      ))}
    </section>
  );
}

function Contributions({ profile }: { profile: ProfileDataResponse }) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState("");
  const { yearlyTrend, peakYear, calendarWeeks, rhythm } = profile;
  const maxYear = Math.max(1, ...yearlyTrend.map((y) => y.total));
  const maxDay = Math.max(1, rhythm.peakDay.count);
  return (
    <>
      <section>
        <h3>
          {t("cinema.trend")}
          {peakYear && !profile.meta.yearsPartial && (
            <span>{t("cinema.peakYear", { year: peakYear.year })}</span>
          )}
        </h3>
        {profile.meta.yearsPartial && <p>{t("cinema.partial")}</p>}
        <div className="gp-years">
          {yearlyTrend.map(({ year, total }) => (
            <div key={year} data-peak={year === peakYear?.year}>
              <b>{total.toLocaleString("zh-CN")}</b>
              <i style={{ height: `${(100 * total) / maxYear}px` }} />
              {year}
            </div>
          ))}
        </div>
      </section>
      <section>
        <h3>
          {t("cinema.calendar")}
          <span>
            {t("cinema.contributions", {
              n: rhythm.lastYearTotal.toLocaleString("zh-CN"),
            })}
          </span>
        </h3>
        <div className="gp-calendar" onPointerLeave={() => setSelected("")}>
          {calendarWeeks.map((week, i) => (
            <div key={i}>
              {week.days.map(({ date, count, weekday }) => {
                const hint =
                  date + " · " + t("cinema.contributions", { n: count });
                return (
                  <i
                    key={date}
                    title={hint}
                    onPointerEnter={() => setSelected(hint)}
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
        <output>{selected}</output>
      </section>
    </>
  );
}

export function Archive({
  profile,
  soul,
}: {
  profile: ProfileDataResponse;
  soul?: SoulPortraitResult | null;
}) {
  const { t } = useTranslation();
  const { scores } = profile;
  const dimensions = [
    { name: "commit", score: scores.commitScore },
    { name: "collab", score: scores.collaborationScore },
    { name: "influence", score: scores.influenceScore },
    { name: "exploration", score: scores.explorationScore },
  ];
  return (
    <details className="gp-archive">
      <summary>
        {t("cinema.archive")}
        <ChevronDown size={20} />
      </summary>
      {soul && (
        <section>
          <h3>{t("cinema.gaze")}</h3>
          <p>{soul.gazeParagraph}</p>
          {soul.roleReason && (
            <>
              <h3>{t("cinema.reason")}</h3>
              <p>{soul.roleReason}</p>
            </>
          )}
        </section>
      )}
      <Contributions profile={profile} />
      <section className="gp-skills">
        <h3>{t("cinema.dimensions")}</h3>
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
