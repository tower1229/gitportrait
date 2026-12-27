import { useState } from "react";
import { ArrowUpRight, Download, Expand } from "lucide-react";
import toast from "react-hot-toast";
import { cleanRoleText } from "@/shared/poster";
import type { PortraitRecord } from "@/shared/types/profile";
import { formatPortraitDate, stripOuterQuotes, workTitle, type RoleProject } from "../portrait-text";
import { downloadPortraitImage } from "../poster-frame";

export interface NumberedPortrait {
  portrait: PortraitRecord;
  frameNumber: string;
}

interface Props {
  login: string;
  items: NumberedPortrait[];
  activePortraitId?: string | null;
  kickerLabel?: string;
  roleOverride?: {
    work: string;
    role: string;
    reason: string;
    project?: RoleProject;
  } | null;
  onInspectPortrait?: (portrait: PortraitRecord) => void;
}

export function StillDossierList(props: Props) {
  // Current stills share one caption. Earlier roles keep their own copy and date.
  if (props.roleOverride) return <Dossier {...props} />;
  return (
    <>
      {props.items.map((item) => (
        <Dossier key={item.portrait.id} {...props} items={[item]} />
      ))}
    </>
  );
}

function Dossier({
  login,
  items,
  activePortraitId,
  kickerLabel = "当前角色映射",
  roleOverride,
  onInspectPortrait,
}: Props) {
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  async function handleDownload(portrait: PortraitRecord, frame: string) {
    if (downloadingId) return;
    setDownloadingId(portrait.id);
    try {
      await downloadPortraitImage(portrait.imageUrl, `gitportrait-still-${login}-${frame}`);
      toast.success("原图已开始下载");
    } catch {
      toast.error("原图下载失败，请稍后重试。");
    } finally {
      setDownloadingId(null);
    }
  }

  const active = items.find(({ portrait }) => portrait.id === activePortraitId);
  const primary = active ?? items[0];
  const work = workTitle(roleOverride?.work ?? primary?.portrait.movieWork);
  const role = cleanRoleText(roleOverride?.role ?? primary?.portrait.movieRole);
  const tagline = primary?.portrait.tagline;
  const project = roleOverride?.project;
  const date = formatPortraitDate(Math.max(0, ...items.map(({ portrait }) => portrait.createdAt)));
  const multiple = items.length > 1;
  const range =
    multiple && !active
      ? `${items[0].frameNumber}–${items[items.length - 1].frameNumber}`
      : primary?.frameNumber;
  return (
    <div className="gp-arc-role">
      {primary && (
        <div className="gp-arc-strip" data-pair={multiple}>
          {items.map(({ portrait, frameNumber: frame }) => {
            const isCover = portrait.id === activePortraitId;
            return (
              <figure key={portrait.id} className="gp-arc-film" data-cover={isCover}>
                <button
                  className="gp-arc-image"
                  onClick={() => onInspectPortrait?.(portrait)}
                  aria-label={`放大查看剧照 ${frame}`}
                  aria-haspopup="dialog"
                >
                  <img
                    loading="lazy"
                    src={portrait.imageUrl}
                    alt={`@${login} 的电影剧照 ${role || work || frame}`}
                  />
                  <span className="gp-arc-frame-no">{frame}</span>
                  <span className="gp-arc-magnify" aria-hidden>
                    <Expand size={14} />
                  </span>
                </button>
                <figcaption>
                  <span>{isCover ? "封面" : "剧照"}</span>
                  <button
                    className="gp-arc-command"
                    title="下载原图"
                    aria-label={`下载剧照 ${frame} 原图`}
                    disabled={!!downloadingId}
                    aria-busy={downloadingId === portrait.id}
                    onClick={() => void handleDownload(portrait, frame)}
                  >
                    <Download size={13} aria-hidden />
                    {downloadingId === portrait.id ? "下载中" : "原图"}
                  </button>
                </figcaption>
              </figure>
            );
          })}
        </div>
      )}
      <div className="gp-arc-storyline">
        <div className="gp-arc-kicker">
          <span>
            {kickerLabel}
            {multiple && ` · ${items.length} 张剧照`}
          </span>
          {date && <time dateTime={date}>{date}</time>}
        </div>
        <h4>
          {work && <span>{work}</span>}
          {work && role && <span className="gp-arc-sep"> · </span>}
          {role && <span className="gp-arc-person">{role}</span>}
          {!role && !work && `剧照 ${range}`}
        </h4>
        {project ? (
          <div className="gp-arc-example">
            <a href={project.url} target="_blank" rel="noopener noreferrer">
              <span>{project.label}</span>
              <b>{project.name}<ArrowUpRight size={14} aria-hidden /></b>
            </a>
            <p>{project.caption}</p>
          </div>
        ) : roleOverride ? (
          roleOverride.reason && (
            <details className="gp-arc-reason">
              <summary>选角理由</summary>
              <p>{roleOverride.reason}</p>
            </details>
          )
        ) : (
          <p>{tagline ? `「${stripOuterQuotes(tagline)}」` : "绘制于此前角色侧写留影"}</p>
        )}
        {primary && (
          <div className="gp-arc-state">
            <span>
              第 {range} 帧 · {active ? "当前封面" : "3:4 剧照"}
            </span>
            <button
              onClick={() => onInspectPortrait?.(primary.portrait)}
              aria-label={`查看剧照 ${primary.frameNumber} 大图`}
              aria-haspopup="dialog"
            >
              <Expand size={13} aria-hidden />
              查看
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
