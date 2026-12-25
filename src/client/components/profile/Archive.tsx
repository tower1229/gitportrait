import {
  cleanRoleText,
  formatFrameNumber,
  hasRoleText,
  isHistoricalPortrait,
} from "@/shared/poster";
import { selectedRepos } from "@/lib/profile";
import type {
  PortraitRecord,
  PrideMetricKey,
  ProfileView,
  SoulPortraitResult,
} from "@/shared/types/profile";
import { ContributionsBlock } from "./archive/ContributionsBlock";
import { ProjectsColumn } from "./archive/ProjectsColumn";
import { StillDossierList, type NumberedPortrait } from "./archive/StillDossierList";

export function Archive({
  profile,
  soul,
  portraits,
  activePortraitId,
  onInspectPortrait,
}: {
  metrics?: PrideMetricKey[];
  profile: ProfileView;
  soul?: SoulPortraitResult | null;
  portraits?: PortraitRecord[];
  activePortraitId?: string | null;
  onInspectPortrait?: (portrait: PortraitRecord) => void;
}) {
  const { identity, scores, languages, yearlyTrend } = profile;
  const numberedPortraits: NumberedPortrait[] = (portraits ?? []).map(
    (portrait, idx) => ({ portrait, frameNumber: formatFrameNumber(idx) }),
  );
  const hasPortraits = numberedPortraits.length > 0;
  const hasRoleBlock = Boolean(
    soul && hasRoleText(soul.movieWork) && hasRoleText(soul.movieRole),
  );
  const currentRoleStills =
    hasRoleBlock && soul
      ? numberedPortraits.filter(
          ({ portrait }) => !isHistoricalPortrait(portrait, soul),
        )
      : [];
  const historicalStills =
    hasRoleBlock && soul
      ? numberedPortraits.filter(({ portrait }) =>
          isHistoricalPortrait(portrait, soul),
        )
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
  const showSpread1 = Boolean(soul || hasPortraits);
  const showTraits = Boolean(soul && soul.traits.length > 0);
  const showSpread2 = Boolean(showTraits || scores);

  const joinYear = identity.createdAt.slice(0, 4);
  const latestYear =
    yearlyTrend.length > 0
      ? String(yearlyTrend[yearlyTrend.length - 1].year)
      : String(new Date().getFullYear());
  const spanLabel =
    joinYear && latestYear && joinYear !== latestYear
      ? `${joinYear} — ${latestYear}`
      : joinYear;

  return (
    <section
      aria-label="深度档案"
      className="gp-archive gp-folio-section"
    >
      <div className="gp-archive-titlebar">
        <span aria-hidden="true" className="gp-slate-stripe" />
        <h2>深度档案</h2>
        <span aria-hidden="true" className="gp-archive-rule" />
        <span className="gp-archive-index">01 — 07</span>
      </div>

      {profile.meta.publicCalendar && (
        <p className="gp-public-disclaimer">
          本机预览仅使用公开资料生成判词；使用免费模型时，服务提供商可能保留输入和输出用于改进模型。
        </p>
      )}

      <div className="gp-folio">
        {/* Spread 1: 01 深度凝视 | 02 角色映射与电影剧照 */}
        {showSpread1 && (
          <div
            className="gp-folio-spread gp-folio-spread-lead"
            data-cols={soul && showRoleCol ? "2" : "1"}
          >
            {soul && (
              <article className="gp-folio-cell gp-folio-gaze">
                <div className="gp-folio-head">
                  <h3>深度凝视</h3>
                  <span className="gp-folio-num">01</span>
                </div>
                <p className="gp-folio-prose">{soul.gazeParagraph}</p>
                <div className="gp-folio-foot">
                  <span>灵魂原型 · {soul.archetypeTitle}</span>
                  <span className="gp-mono-accent">{spanLabel}</span>
                </div>
              </article>
            )}

            {showRoleCol && (
              <article className="gp-folio-cell gp-folio-role">
                <div className="gp-folio-head">
                  <h3>
                    {hasRoleBlock
                      ? currentRoleStills.length > 0
                        ? "角色映射与电影剧照"
                        : "角色映射"
                      : "电影剧照"}
                  </h3>
                  <span className="gp-folio-num">02</span>
                </div>

                {hasRoleBlock && soul ? (
                  currentRoleStills.length === 1 ? (
                    <StillDossierList
                      login={identity.login}
                      items={currentRoleStills}
                      activePortraitId={activePortraitId}
                      roleOverride={{
                        work: cleanRoleText(soul.movieWork),
                        role: cleanRoleText(soul.movieRole),
                        reason: hasRoleText(soul.roleReason)
                          ? cleanRoleText(soul.roleReason)
                          : "",
                      }}
                      onInspectPortrait={onInspectPortrait}
                    />
                  ) : (
                    <div className="gp-folio-role-body">
                      <div className="gp-role-text-card">
                        <div className="gp-folio-role-text">
                          <strong>
                            {cleanRoleText(soul.movieWork)} ·{" "}
                            {cleanRoleText(soul.movieRole)}
                          </strong>
                          {hasRoleText(soul.roleReason) && (
                            <p>{cleanRoleText(soul.roleReason)}</p>
                          )}
                        </div>
                      </div>
                      {currentRoleStills.length > 1 && (
                        <StillDossierList
                          login={identity.login}
                          items={currentRoleStills}
                          activePortraitId={activePortraitId}
                          compact
                          onInspectPortrait={onInspectPortrait}
                        />
                      )}
                    </div>
                  )
                ) : (
                  <StillDossierList
                    login={identity.login}
                    items={numberedPortraits}
                    activePortraitId={activePortraitId}
                    compact
                    onInspectPortrait={onInspectPortrait}
                  />
                )}

                {hasRoleBlock && historicalStills.length > 0 && (
                  <div className="gp-folio-historical">
                    <div className="gp-folio-subhead">
                      <h4>过往剧照</h4>
                      <span>此前角色留影</span>
                    </div>
                    <StillDossierList
                      login={identity.login}
                      items={historicalStills}
                      activePortraitId={activePortraitId}
                      compact
                      onInspectPortrait={onInspectPortrait}
                    />
                  </div>
                )}
              </article>
            )}
          </div>
        )}

        {/* Spread 2: 03 代码特质 | 04 四维能力 */}
        {showSpread2 && (
          <div
            className="gp-folio-spread gp-folio-spread-alt"
            data-cols={showTraits && scores ? "2" : "1"}
          >
            {showTraits && soul && (
              <article className="gp-folio-cell">
                <div className="gp-folio-head">
                  <h3>代码特质</h3>
                  <span className="gp-folio-num">03</span>
                </div>
                <div className="gp-trait-list">
                  {soul.traits.map(({ label, evidence }, index) => (
                    <div className="gp-trait" key={index}>
                      <span className="gp-trait-idx">
                        {formatFrameNumber(index)}
                      </span>
                      <strong>{label}</strong>
                      <p>{evidence}</p>
                    </div>
                  ))}
                </div>
              </article>
            )}

            {scores && (
              <article className="gp-folio-cell gp-skills">
                <div className="gp-folio-head">
                  <h3>四维能力</h3>
                  <div className="gp-folio-head-right">
                    <div className="gp-grade-mini">
                      <span>{scores.overallGrade}</span>
                      <em>{scores.totalScore.toFixed(1)}</em>
                    </div>
                    <span className="gp-folio-num">04</span>
                  </div>
                </div>
                <span className="sr-only">
                  综合评级 {scores.overallGrade} · {scores.totalScore.toFixed(1)}
                </span>
                <div className="gp-skills-bars">
                  {dimensions.map(({ name, score }) => (
                    <div className="gp-skill-row" key={name}>
                      <span>{name}</span>
                      <div className="gp-scale-track">
                        <i
                          style={{
                            width: `${Math.max(0, Math.min(100, score))}%`,
                          }}
                        />
                      </div>
                      <b>{score.toFixed(1)}</b>
                    </div>
                  ))}
                </div>
              </article>
            )}
          </div>
        )}

        {/* Spread 3: 05 语言分布 & 06 历年贡献 + 四阶显影热力图 */}
        <article className="gp-folio-data">
          <div className="gp-folio-languages">
            <div className="gp-folio-head">
              <h3>语言分布</h3>
              <span className="gp-folio-num">
                05{languages.length ? ` · ${languages.length} 种语言` : ""}
              </span>
            </div>
            {languages.length ? (
              <>
                <div className="gp-languages" aria-hidden="true">
                  {languages.map((lang) => (
                    <i
                      key={lang.name}
                      style={{
                        width: `${lang.percentage}%`,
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
              <p className="gp-folio-empty">暂无记录</p>
            )}
          </div>

          <div aria-hidden="true" className="gp-folio-hairline" />

          <ContributionsBlock profile={profile} />
        </article>

        {/* Spread 4: 07 代表作 | 最近活跃 */}
        <div className="gp-folio-spread gp-projects" data-cols="2">
          <ProjectsColumn
            title="代表作"
            meta="07"
            repos={selectedRepos(profile)}
            spanPrefix="维护"
            accentIndex
          />
          <ProjectsColumn
            title="最近活跃"
            meta="近期更新"
            repos={profile.recentRepos}
            spanPrefix="跨度"
          />
        </div>
      </div>
    </section>
  );
}
