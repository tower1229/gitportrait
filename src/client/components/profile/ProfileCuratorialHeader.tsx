import { BrandMark } from "@/components/ui/brand-mark";
import { cleanRoleText, hasRoleText } from "@/shared/poster";
import type { ProfileView, SoulPortraitResult } from "@/shared/types/profile";
import { SoulReading } from "./SoulReading";

function stripOuterQuotes(raw: string): string {
  return raw
    .trim()
    .replace(/^[“”"「『]+/, "")
    .replace(/[“”"」』]+$/, "")
    .trim();
}

export function ProfileCuratorialHeader({
  profile,
  soul,
  onSoulReady,
}: {
  profile: ProfileView;
  soul?: SoulPortraitResult | null;
  onSoulReady: (result: SoulPortraitResult) => void;
}) {
  const { identity, scores, stats } = profile;
  const archetypeTitle =
    soul?.archetypeTitle?.trim() || stats.influenceArchetypeZh;
  const tagline = soul?.tagline ? stripOuterQuotes(soul.tagline) : "";
  const hasRole = Boolean(
    soul && hasRoleText(soul.movieWork) && hasRoleText(soul.movieRole),
  );
  const roleWork = soul ? cleanRoleText(soul.movieWork) : "";
  const roleName = soul ? cleanRoleText(soul.movieRole) : "";
  const roleReason = soul ? cleanRoleText(soul.roleReason) : "";

  return (
    <div className="gp-curatorial">
      {/* Eyebrow & Brushed Metal Rating Plaque */}
      <div className="gp-curatorial-top">
        <div className="gp-curatorial-eyebrow">
          <BrandMark size={15} optical="small" />
          <span>代码肖像馆 · 个人角色档案</span>
        </div>

        {scores && (
          <div
            className="gp-grade-plaque"
            aria-label={`综合评级 ${scores.overallGrade}，${scores.totalScore.toFixed(1)} 分`}
          >
            <span className="gp-grade-plaque-letter">{scores.overallGrade}</span>
            <span className="gp-grade-plaque-score">
              综合评级 <strong>{scores.totalScore.toFixed(1)}</strong>
            </span>
          </div>
        )}
      </div>

      {/* Display Archetype Title & Identity Metadata Row */}
      <div className="gp-curatorial-identity">
        <h1 className="gp-curatorial-title">{archetypeTitle}</h1>

        <div className="gp-curatorial-meta">
          <div className="gp-meta-cell">
            <span>开发者</span>
            <strong>
              {identity.name &&
              identity.name.replace(/^@/, "").toLowerCase() !==
                identity.login.toLowerCase() ? (
                <>
                  {identity.name}{" "}
                  <em className="gp-mono-accent">@{identity.login}</em>
                </>
              ) : (
                <em className="gp-mono-accent">@{identity.login}</em>
              )}
            </strong>
          </div>
          <i aria-hidden="true" className="gp-meta-sep" />
          <div className="gp-meta-cell">
            <span>加入 GitHub</span>
            <strong className="gp-mono-val">
              {identity.createdAt.slice(0, 10)}
            </strong>
          </div>
          <i aria-hidden="true" className="gp-meta-sep" />
          <div className="gp-meta-cell">
            <span>关注者</span>
            <strong className="gp-mono-val">
              {identity.followers.toLocaleString("zh-CN")}
            </strong>
          </div>
        </div>
      </div>

      {/* Editorial Tagline with Hanging Quote OR Live SSE SoulReading */}
      {soul ? (
        tagline && (
          <div className="gp-curatorial-quote">
            <span aria-hidden="true" className="gp-quote-tick" />
            <p className="gp-curatorial-tagline">
              <span aria-hidden="true" className="gp-hanging-quote">
                “
              </span>
              {tagline}”
            </p>
          </div>
        )
      ) : (
        <div className="gp-curatorial-reading">
          <SoulReading profile={profile} onReady={onSoulReady} />
        </div>
      )}

      {/* Role Mapping */}
      {hasRole && (
        <div className="gp-curatorial-role">
          <span className="gp-role-kicker">角色映射</span>
          <div className="gp-role-heading">
            <span className="gp-role-work">{roleWork}</span>
            <span className="gp-role-name"> · {roleName}</span>
          </div>
          {roleReason && <p className="gp-role-reason">{roleReason}</p>}
        </div>
      )}
    </div>
  );
}
