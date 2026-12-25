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
                  <p className="gp-project-desc" title={repo.description}>
                    {repo.description}
                  </p>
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
