import {
  cleanRoleText,
  formatFrameNumber,
  hasRoleText,
  isHistoricalPortrait,
} from "@/shared/poster";
import { pairedArchiveRepos } from "@/lib/profile";
import { roleProject } from "./portrait-text";
import type { PortraitRecord, ProfileView, SoulPortraitResult } from "@/shared/types/profile";
import { ContributionsBlock } from "./archive/ContributionsBlock";
import { ProjectsColumn } from "./archive/ProjectsColumn";
import { StillDossierList, type NumberedPortrait } from "./archive/StillDossierList";

import { ArrowUp } from "lucide-react";
import type { CSSProperties } from "react";
import "../../styles/archive.css";

function backToPoster() {
  document.getElementById("poster")?.focus({ preventScroll: true });
  window.scrollTo({
    top: 0,
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
  });
}

export function Archive({
  profile,
  hue = 212,
  soul,
  portraits,
  activePortraitId,
  onInspectPortrait,
}: {
  hue?: number;
  profile: ProfileView;
  soul?: SoulPortraitResult | null;
  portraits?: PortraitRecord[];
  activePortraitId?: string | null;
  onInspectPortrait?: (portrait: PortraitRecord) => void;
}) {
  const { identity, scores, languages, yearlyTrend } = profile;
  const numberedPortraits: NumberedPortrait[] = (portraits ?? []).map((portrait, idx) => ({
    portrait,
    frameNumber: formatFrameNumber(idx),
  }));
  const hasPortraits = numberedPortraits.length > 0;
  const hasRoleBlock = Boolean(soul && hasRoleText(soul.movieWork) && hasRoleText(soul.movieRole));
  const currentRoleStills =
    hasRoleBlock && soul
      ? numberedPortraits.filter(({ portrait }) => !isHistoricalPortrait(portrait, soul))
      : [];
  const historicalStills =
    hasRoleBlock && soul
      ? numberedPortraits.filter(({ portrait }) => isHistoricalPortrait(portrait, soul))
      : [];
  const dimensions = scores
    ? [
        { name: "提交", score: scores.commitScore },
        { name: "协作", score: scores.collaborationScore },
        { name: "影响力", score: scores.influenceScore },
        { name: "探索", score: scores.explorationScore },
      ]
    : [];

  const showRoleCol = hasRoleBlock || hasPortraits;
  const showSpread1 = Boolean(soul?.gazeParagraph || showRoleCol);
  const showTraits = Boolean(soul && soul.traits.length > 0);
  const showSpread2 = Boolean(showTraits || scores);
  const { featured: featuredRepos, recent: recentRepos } = pairedArchiveRepos(profile);

  const joinYear = identity.createdAt.slice(0, 4);
  const latestYear =
    yearlyTrend.length > 0
      ? String(yearlyTrend[yearlyTrend.length - 1].year)
      : String(new Date().getFullYear());
  const spanLabel =
    joinYear && latestYear && joinYear !== latestYear ? `${joinYear} — ${latestYear}` : joinYear;

  const stillProps = { login: identity.login, activePortraitId, onInspectPortrait };
  return (
    <section
      className="gp-arc"
      aria-labelledby="archive"
      style={{ "--gp-tint": `hsl(${hue} 44% 23% / 26%)` } as CSSProperties}
    >
      <div className="gp-arc-inner">
        <header className="gp-arc-h">
          <h2 id="archive" tabIndex={-1}>
            深度档案
          </h2>
          <span className="gp-arc-rule" aria-hidden />
          <span className="gp-arc-index">01 — 07</span>
          <button
            className="gp-arc-back"
            onClick={backToPoster}
            aria-label="返回海报"
            title="返回海报"
          >
            <ArrowUp size={17} aria-hidden />
          </button>
        </header>
        {profile.meta.publicCalendar && (
          <p className="gp-arc-note">
            本机预览仅使用公开资料生成判词。使用免费模型时，服务提供商可能保留输入和输出用于改进模型。
          </p>
        )}
        {showSpread1 && (
          <div className="gp-arc-group" data-paired={Boolean(soul?.gazeParagraph && showRoleCol)}>
            {soul?.gazeParagraph && (
              <section className="gp-arc-story">
                <div className="gp-arc-title">
                  <span>01</span>
                  <h3>深度凝视</h3>
                </div>
                <p className="gp-arc-gaze">{soul.gazeParagraph}</p>
                <div className="gp-arc-source">
                  <span>灵魂原型</span>
                  <strong>{soul.archetypeTitle}</strong>
                  <span className="gp-arc-code">{spanLabel}</span>
                </div>
              </section>
            )}
            {showRoleCol && (
              <section>
                <div className="gp-arc-title">
                  <span>02</span>
                  <h3>
                    {hasRoleBlock ? (hasPortraits ? "角色映射与电影剧照" : "角色映射") : "电影剧照"}
                  </h3>
                </div>
                {hasRoleBlock && soul ? (
                  <StillDossierList
                    {...stillProps}
                    items={currentRoleStills}
                    roleOverride={{
                      work: cleanRoleText(soul.movieWork),
                      role: cleanRoleText(soul.movieRole),
                      reason: cleanRoleText(soul.roleReason),
                      project: roleProject(profile, soul),
                    }}
                  />
                ) : (
                  <StillDossierList
                    {...stillProps}
                    items={numberedPortraits}
                    kickerLabel="电影剧照"
                  />
                )}
                {historicalStills.length > 0 && (
                  <>
                    <div className="gp-arc-past">
                      <h4>过往剧照</h4>
                      <span>此前角色留影</span>
                    </div>
                    <StillDossierList
                      {...stillProps}
                      items={historicalStills}
                      kickerLabel="过往角色留影"
                    />
                  </>
                )}
              </section>
            )}
          </div>
        )}
        {showSpread2 && (
          <div className="gp-arc-group" data-paired={Boolean(showTraits && scores)}>
            {showTraits && soul && (
              <section>
                <div className="gp-arc-title">
                  <span>03</span>
                  <h3>代码特质</h3>
                </div>
                <div className="gp-arc-traits">
                  {soul.traits.map(({ label, evidence }, i) => (
                    <div key={i} className="gp-arc-trait">
                      <strong>{label}</strong>
                      <p>{evidence}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}
            {scores && (
              <section>
                <div className="gp-arc-title">
                  <span>04</span>
                  <h3>四维能力</h3>
                  <span className="gp-arc-score">
                    <span className="gp-skip">综合评级</span>
                    <b>{scores.overallGrade}</b>
                    <span>{scores.totalScore.toFixed(1)}</span>
                  </span>
                </div>
                <div className="gp-arc-skills">
                  {dimensions.map(({ name, score }) => (
                    <div key={name} className="gp-arc-skill">
                      <span>{name}</span>
                      <span aria-hidden>
                        <i style={{ width: `${Math.max(0, Math.min(100, score))}%` }} />
                      </span>
                      <b>{score.toFixed(1)}</b>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
        <section className="gp-arc-section">
          <div className="gp-arc-title">
            <span>05</span>
            <h3>语言分布</h3>
            {languages.length > 0 && (
              <span className="gp-arc-side">
                <b>{languages.length}</b> 种语言
              </span>
            )}
          </div>
          {languages.length ? (
            <>
              <div className="gp-arc-spectrum" aria-hidden>
                {languages.map((lang) => (
                  <i
                    key={lang.name}
                    style={{ width: `${lang.percentage}%`, background: lang.color }}
                  />
                ))}
              </div>
              <div className="gp-arc-legend">
                {languages.map((lang) => (
                  <span key={lang.name} className="gp-arc-lang">
                    <i style={{ background: lang.color }} />
                    {lang.name} <b>{lang.percentage}%</b>
                  </span>
                ))}
              </div>
            </>
          ) : (
            <p className="gp-arc-empty">暂无记录</p>
          )}
        </section>
        <ContributionsBlock profile={profile} />
        <div className="gp-arc-group gp-arc-projects">
          <ProjectsColumn
            title="代表作"
            meta="07"
            repos={featuredRepos}
            spanPrefix="维护"
            accentIndex
          />
          <ProjectsColumn title="最近活跃" meta="近期更新" repos={recentRepos} spanPrefix="跨度" />
        </div>
        <div className="gp-arc-end">
          <span>
            @{identity.login}
            {spanLabel && `\u3000/\u3000${spanLabel}`}
          </span>
          <button className="gp-arc-back" onClick={backToPoster}>
            <ArrowUp size={16} aria-hidden />
            回到海报
          </button>
        </div>
      </div>
    </section>
  );
}
