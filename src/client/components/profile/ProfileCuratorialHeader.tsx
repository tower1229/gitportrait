import { ArrowUpRight, Film } from "lucide-react";
import { useAnnualYear } from "@/hooks/use-annual-year";
import { annualPath } from "@/shared/annual";
import { cleanRoleText, hasRoleText } from "@/shared/poster";
import type { ProfileView, SoulPortraitResult } from "@/shared/types/profile";
import { stripOuterQuotes, workTitle } from "./portrait-text";
import { SoulReading } from "./SoulReading";

export function ProfileCuratorialHeader({
  profile,
  hidden,
  soul,
  onSoulReady,
}: {
  profile: ProfileView;
  hidden?: boolean;
  soul?: SoulPortraitResult | null;
  onSoulReady: (result: SoulPortraitResult) => void;
}) {
  const { identity, scores, stats } = profile;
  const year = useAnnualYear();
  const archetypeTitle = soul?.archetypeTitle?.trim() || stats.influenceArchetypeZh;
  const tagline = soul?.tagline ? stripOuterQuotes(soul.tagline) : "";
  const hasRole = Boolean(soul && hasRoleText(soul.movieWork) && hasRoleText(soul.movieRole));
  const roleWork = workTitle(soul?.movieWork);
  const roleName = soul ? cleanRoleText(soul.movieRole) : "";
  const roleReason = soul ? cleanRoleText(soul.roleReason) : "";

  const showName =
    identity.name && identity.name.replace(/^@/, "").toLowerCase() !== identity.login.toLowerCase();
  const scoreLabel =
    scores && `综合评级 ${scores.overallGrade}，${scores.totalScore.toFixed(1)} 分`;
  return (
    <div className="gp-copy" hidden={hidden}>
      <div className="gp-identity">
        <div className="gp-folio">
          <i aria-hidden />
          <span>个人角色档案</span>
          {year && (
            <a href={annualPath(year, "@" + identity.login)} className="gp-annual-link">
              <Film size={15} aria-hidden /> {year} 年度回顾 <ArrowUpRight size={14} aria-hidden />
            </a>
          )}
        </div>
        <div className="gp-role-title">
          <h1>{archetypeTitle || "开源开发者"}</h1>
          {scores && scoreLabel && (
            <div className="gp-rating" role="img" title={scoreLabel} aria-label={scoreLabel}>
              <svg width="83" height="58" viewBox="0 0 88 60" aria-hidden fill="currentColor">
                <Laurel />
                <g transform="translate(88 0) scale(-1 1)">
                  <Laurel />
                </g>
              </svg>
              <strong>{scores.overallGrade}</strong>
              <span>{scores.totalScore.toFixed(1)}</span>
            </div>
          )}
        </div>
        <div className="gp-person" aria-label="开发者">
          <span className="gp-id-line">
            <span className="gp-login-avatar">
              <img src={identity.avatarUrl} alt="" referrerPolicy="no-referrer" />
            </span>
            <span className="gp-id-text">
              {showName && <b>{identity.name}</b>}
              <span className="gp-id-login">@{identity.login}</span>
            </span>
          </span>
          <span className="gp-started">
            {identity.createdAt ? (
              <>
                <span>{identity.createdAt.slice(0, 10)}</span> 加入 GitHub
              </>
            ) : (
              "加入时间暂无记录"
            )}
          </span>
          <span className="gp-followers">
            <span>{identity.followers.toLocaleString("zh-CN")}</span> 关注者
          </span>
        </div>
      </div>
      {soul ? (
        tagline && <blockquote className="gp-tagline">{tagline}</blockquote>
      ) : (
        <div className="gp-reading">
          <SoulReading profile={profile} onReady={onSoulReady} />
        </div>
      )}
      {hasRole && (
        <section className="gp-role">
          <div className="gp-kicker">
            <Film size={15} aria-hidden />
            角色映射
          </div>
          <div className="gp-actor">
            <span>{roleWork}</span> <span>{roleName}</span>
          </div>
          {roleReason && <p>{roleReason}</p>}
        </section>
      )}
    </div>
  );
}
function Laurel() {
  return (
    <>
      <path
        d="M34 55.5C10 49 3 25 21 8"
        stroke="currentColor"
        opacity=".8"
        strokeWidth=".9"
        fill="none"
      ></path>
      <path d="M17 12Q17 7 25 3Q23 9.7 17 12M13.6 17Q9 12.2 13.5 5Q15.8 10 13.6 17M12 21Q14 15 22 13Q19 19 12 21M10 27Q4.6 24 4 15Q10.8 20 10 27M10.2 30Q10.7 24 18 20Q17.5 27 10.2 30M10.6 36Q3 33 2 26Q8 28 10.6 36M12.8 39Q10 33 16 26Q17 35 12.8 39M15.5 44.2Q7 44 4.5 37.5Q13 38 15.5 44.2M18 47Q13.6 41 18.8 33Q21 40 18 47M24 51Q15 52.9 10 47Q19 46.4 24 51M26.8 52Q19.3 49 22 40Q27 45 26.8 52M32.5 55Q27 59 17.5 54.2Q24 52 32.5 55M35 55Q28 53 27.5 45.6Q34 49 35 55Z"></path>
    </>
  );
}
