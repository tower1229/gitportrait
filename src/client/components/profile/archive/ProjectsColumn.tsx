import { ArrowUpRight, Star } from "lucide-react";
import { formatFrameNumber } from "@/shared/poster";
import type { ProfileRepoItem } from "@/shared/types/profile";

export function ProjectsColumn({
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
    <section>
      <div className="gp-arc-title">
        {accentIndex && <span>{meta}</span>}
        <h3>{title}</h3>
        {!accentIndex && <span className="gp-arc-side">{meta}</span>}
      </div>
      {!repos.length ? (
        <p className="gp-arc-empty">暂无记录</p>
      ) : (
        <div className="gp-arc-projlist" data-highlight={accentIndex}>
          {repos.map((repo, idx) => (
            <a
              key={repo.url}
              href={repo.url}
              target="_blank"
              rel="noopener noreferrer"
              className="gp-arc-proj"
            >
              <span aria-hidden>{formatFrameNumber(idx)}</span>
              <div className="gp-arc-projbody">
                <div className="gp-arc-projhead">
                  <strong>{repo.name}</strong>
                  <span className="gp-arc-stars">
                    <span className="gp-skip">星标</span>
                    <Star size={12} aria-hidden />
                    {repo.stars.toLocaleString("zh-CN")}
                    <ArrowUpRight size={13} />
                  </span>
                </div>
                {repo.description && <p title={repo.description}>{repo.description}</p>}
                <div className="gp-arc-projmeta">
                  {repo.language && (
                    <span className="gp-arc-lang">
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
