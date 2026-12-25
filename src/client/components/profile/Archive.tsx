import { useState } from "react";
import { ArrowUpRight, Download, Expand, Star } from "lucide-react";
import toast from "react-hot-toast";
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
  ProfileRepoItem,
  SoulPortraitResult,
} from "@/shared/types/profile";
import { downloadPortraitImage } from "./poster-frame";

type NumberedPortrait = { portrait: PortraitRecord; frameNumber: string };

function heatLevel(count: number, maxDay: number): 0 | 1 | 2 | 3 | 4 {
  if (!count || count <= 0) return 0;
  const ratio = Math.sqrt(count / Math.max(1, maxDay));
  if (ratio > 0.72) return 4;
  if (ratio > 0.48) return 3;
  if (ratio > 0.26) return 2;
  return 1;
}

function formatStillDate(timestamp: number): string {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return "";
  try {
    return new Date(timestamp).toISOString().slice(0, 10);
  } catch {
    return "";
  }
}

function stripStillQuotes(raw: string): string {
  return raw
    .trim()
    .replace(/^[“”"「『]+/, "")
    .replace(/[“”"」』]+$/, "")
    .trim();
}

function StillDossierList({
  login,
  items,
  activePortraitId,
  compact = false,
  roleOverride,
  onInspectPortrait,
}: {
  login: string;
  items: NumberedPortrait[];
  activePortraitId?: string | null;
  compact?: boolean;
  roleOverride?: { work: string; role: string; reason: string } | null;
  onInspectPortrait?: (portrait: PortraitRecord) => void;
}) {
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  async function handleDownload(portrait: PortraitRecord, frame: string) {
    if (downloadingId) return;
    setDownloadingId(portrait.id);
    try {
      await downloadPortraitImage(
        portrait.imageUrl,
        `gitportrait-still-${login}-${frame}`,
      );
      toast.success("原图已开始下载");
    } catch {
      toast.error("原图下载失败，请稍后重试。");
    } finally {
      setDownloadingId(null);
    }
  }

  return (
    <div
      className="gp-archive-stills"
      data-count={items.length > 1 ? "multi" : "single"}
      data-compact={compact ? "true" : "false"}
    >
      {items.map(({ portrait: item, frameNumber: frame }) => {
        const isActive = item.id === activePortraitId;
        const itemWork = cleanRoleText(item.movieWork);
        const itemRole = cleanRoleText(item.movieRole);
        const heading = roleOverride
          ? `${roleOverride.work} · ${roleOverride.role}`
          : itemWork && itemRole
            ? `${itemWork} · ${itemRole}`
            : itemRole || itemWork || `剧照 ${frame}`;
        const altLabel =
          itemRole || itemWork || roleOverride?.role || `剧照 ${frame}`;
        const bodyText = roleOverride
          ? roleOverride.reason
          : item.tagline
            ? `「${stripStillQuotes(item.tagline)}」`
            : "绘制于此前角色侧写留影";
        const dateLabel = formatStillDate(item.createdAt);

        return (
          <div
            key={item.id}
            className={
              compact
                ? "gp-still-dossier gp-still-dossier-compact"
                : "gp-still-dossier"
            }
            data-active={isActive ? "true" : "false"}
          >
            <figure
              className="gp-archive-still"
              data-active={isActive ? "true" : "false"}
            >
              <button
                type="button"
                className="gp-archive-still-view"
                onClick={() => onInspectPortrait?.(item)}
                aria-label={`放大查看剧照 ${frame}`}
              >
                <img
                  src={item.imageUrl}
                  alt={`@${login} 的电影剧照 ${altLabel}`}
                />
                <span className="gp-archive-still-frame">{frame}</span>
                <span className="gp-archive-still-zoom" aria-hidden="true">
                  <Expand size={12} />
                </span>
              </button>
            </figure>

            <div className="gp-still-dossier-body">
              <div className="gp-still-dossier-top">
                <div className="gp-still-dossier-kicker">
                  <span>{roleOverride ? "当前角色映射" : "过往角色留影"}</span>
                  {dateLabel && <em>{dateLabel}</em>}
                </div>
                <div className="gp-folio-role-text">
                  <strong>{heading}</strong>
                  {bodyText && <p>{bodyText}</p>}
                </div>
              </div>

              <div className="gp-still-dossier-foot">
                <span
                  className="gp-still-dossier-spec"
                  data-active={isActive ? "true" : "false"}
                >
                  {isActive ? `FRAME ${frame} · 当前封面` : `FRAME ${frame} · 3:4 剧照`}
                </span>
                <div className="gp-still-dossier-actions">
                  <button
                    type="button"
                    className="gp-still-action-btn"
                    onClick={() => onInspectPortrait?.(item)}
                    aria-label={`查看剧照 ${frame} 大图`}
                  >
                    <Expand size={12} />
                    查看
                  </button>
                  <button
                    type="button"
                    className="gp-still-action-btn gp-still-action-gold"
                    disabled={downloadingId === item.id}
                    onClick={() => void handleDownload(item, frame)}
                    aria-label={`下载剧照 ${frame} 原图`}
                    title="下载原图"
                  >
                    <Download size={12} />
                    原图
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ProjectsColumn({
  title,
  meta,
  repos,
  spanPrefix,
  accentIndex = false,
}: {
  title: string;
  meta: string;
  repos: ProfileRepoItem[];
  spanPrefix: string;
  accentIndex?: boolean;
}) {
  return (
    <section className="gp-folio-cell gp-folio-projects-col">
      <div className="gp-folio-head">
        <h3>{title}</h3>
        <span className={accentIndex ? "gp-folio-num" : "gp-folio-sub"}>
          {meta}
        </span>
      </div>
      {!repos.length ? (
        <p className="gp-folio-empty">暂无记录</p>
      ) : (
        <div className="gp-folio-repo-list">
          {repos.map((repo, idx) => (
            <a
              key={repo.url}
              href={repo.url}
              target="_blank"
              rel="noopener noreferrer"
              className="gp-project-row"
            >
              <span
                className="gp-project-idx"
                data-accent={accentIndex ? "true" : "false"}
              >
                {formatFrameNumber(idx)}
              </span>
              <div className="gp-project-body">
                <div className="gp-project-top">
                  <strong>{repo.name}</strong>
                  <span
                    className="gp-project-stars"
                    data-accent={accentIndex ? "true" : "false"}
                  >
                    <Star size={11} />
                    {repo.stars.toLocaleString("zh-CN")}
                    <ArrowUpRight size={13} />
                  </span>
                </div>
                {repo.description && (
                  <p className="gp-project-desc">{repo.description}</p>
                )}
                <div className="gp-project-meta">
                  {repo.language && (
                    <span className="gp-project-lang">
                      <i
                        aria-hidden="true"
                        style={{
                          backgroundColor: repo.languageColor || "#8b949e",
                        }}
                      />
                      {repo.language}
                    </span>
                  )}
                  {repo.language && <span aria-hidden="true">·</span>}
                  <span>
                    {spanPrefix} {repo.spanYears} 年
                  </span>
                </div>
              </div>
            </a>
          ))}
        </div>
      )}
    </section>
  );
}

function ContributionsBlock({ profile }: { profile: ProfileView }) {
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
