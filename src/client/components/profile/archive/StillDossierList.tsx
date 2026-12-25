import { useState } from "react";
import { Download, Expand } from "lucide-react";
import toast from "react-hot-toast";
import { cleanRoleText } from "@/shared/poster";
import type { PortraitRecord } from "@/shared/types/profile";
import { downloadPortraitImage } from "../poster-frame";

export interface NumberedPortrait {
  portrait: PortraitRecord;
  frameNumber: string;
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

export function StillDossierList({
  login,
  items,
  activePortraitId,
  compact = false,
  kickerLabel = "过往角色留影",
  roleOverride,
  onInspectPortrait,
}: {
  login: string;
  items: NumberedPortrait[];
  activePortraitId?: string | null;
  compact?: boolean;
  kickerLabel?: string;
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

  if (roleOverride && items.length > 1) {
    const activeItem =
      items.find(({ portrait }) => portrait.id === activePortraitId) ?? null;
    const primaryItem = activeItem ?? items[0];
    const latestTimestamp = items.reduce(
      (max, { portrait }) => Math.max(max, portrait.createdAt || 0),
      0,
    );
    const dateLabel = formatStillDate(latestTimestamp);
    const heading = `${roleOverride.work} · ${roleOverride.role}`;
    const firstFrame = items[0]?.frameNumber ?? "01";
    const lastFrame = items[items.length - 1]?.frameNumber ?? firstFrame;
    const specLabel = activeItem
      ? `FRAME ${activeItem.frameNumber} · 当前封面`
      : `FRAME ${firstFrame}–${lastFrame} · 3:4 剧照`;

    return (
      <div
        className="gp-archive-stills"
        data-count="multi"
        data-grouped="true"
        data-compact={compact ? "true" : "false"}
      >
        <div
          className="gp-still-dossier gp-still-dossier-multi"
          data-active={activeItem ? "true" : "false"}
        >
          <div className="gp-still-strip">
            {items.map(({ portrait: item, frameNumber: frame }) => {
              const isActive = item.id === activePortraitId;
              const altLabel =
                cleanRoleText(item.movieRole) ||
                cleanRoleText(item.movieWork) ||
                roleOverride.role ||
                `剧照 ${frame}`;

              return (
                <figure
                  key={item.id}
                  className="gp-archive-still gp-archive-still-tile"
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
                      loading="lazy"
                      decoding="async"
                    />
                    <span className="gp-archive-still-frame">{frame}</span>
                    <span className="gp-archive-still-zoom" aria-hidden="true">
                      <Expand size={11} />
                    </span>
                  </button>
                  <figcaption className="gp-archive-still-bar">
                    <span
                      className="gp-archive-still-state"
                      data-active={isActive ? "true" : "false"}
                    >
                      {isActive ? "封面" : "剧照"}
                    </span>
                    <button
                      type="button"
                      className="gp-still-mini-btn"
                      disabled={downloadingId === item.id}
                      onClick={() => void handleDownload(item, frame)}
                      aria-label={`下载剧照 ${frame} 原图`}
                      title="下载原图"
                    >
                      <Download size={10} />
                      原图
                    </button>
                  </figcaption>
                </figure>
              );
            })}
          </div>

          <div className="gp-still-dossier-body">
            <div className="gp-still-dossier-top">
              <div className="gp-still-dossier-kicker">
                <span>当前角色映射 · {items.length} 张剧照</span>
                {dateLabel && <em>{dateLabel}</em>}
              </div>
              <div className="gp-folio-role-text">
                <strong>{heading}</strong>
                {roleOverride.reason && <p>{roleOverride.reason}</p>}
              </div>
            </div>

            <div className="gp-still-dossier-foot">
              <span
                className="gp-still-dossier-spec"
                data-active={activeItem ? "true" : "false"}
              >
                {specLabel}
              </span>
              <div className="gp-still-dossier-actions">
                <button
                  type="button"
                  className="gp-still-action-btn"
                  onClick={() => onInspectPortrait?.(primaryItem.portrait)}
                  aria-label={`查看剧照 ${primaryItem.frameNumber} 大图`}
                >
                  <Expand size={12} />
                  查看
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="gp-archive-stills"
      data-count={items.length > 1 ? "multi" : "single"}
      data-grouped="false"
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
                  loading="lazy"
                  decoding="async"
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
                  <span>{roleOverride ? "当前角色映射" : kickerLabel}</span>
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
