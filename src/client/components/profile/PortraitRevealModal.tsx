import { useEffect, useRef, useState } from "react";
import {
  Check,
  CircleUserRound,
  Download,
  Image as ImageIcon,
  LoaderCircle,
  X,
} from "lucide-react";
import {
  cleanRoleText,
  formatFrameNumber,
  isHistoricalPortrait,
  type PosterAvatarMode,
  type PosterBackgroundMode,
} from "@/shared/poster";
import type { PortraitRecord, SoulPortraitResult } from "@/shared/types/profile";
import { downloadPortraitImage } from "./poster-frame";

function formatPortraitDate(timestamp: number) {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return "";
  try {
    return new Date(timestamp).toISOString().slice(0, 10);
  } catch {
    return "";
  }
}

export function PortraitRevealModal({
  open,
  isNew = false,
  login,
  githubAvatarUrl,
  portraits,
  previewId,
  activePortraitId,
  soul,
  backgroundMode,
  avatarMode,
  onPreviewPortrait,
  onApplyCover,
  onUseWallpaper,
  onApplyAvatar,
  onUseGithubAvatar,
  onClose,
}: {
  open: boolean;
  isNew?: boolean;
  login: string;
  githubAvatarUrl?: string;
  portraits: PortraitRecord[];
  previewId: string | null;
  activePortraitId: string | null;
  soul?: SoulPortraitResult | null;
  backgroundMode: PosterBackgroundMode;
  avatarMode: PosterAvatarMode;
  onPreviewPortrait: (id: string) => void;
  onApplyCover: (id: string) => void;
  onUseWallpaper: () => void;
  onApplyAvatar: (id: string) => void;
  onUseGithubAvatar: () => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);

  const activeIndex = Math.max(
    0,
    portraits.findIndex((item) => item.id === previewId),
  );
  const current = portraits[activeIndex] ?? null;

  function showFeedback(kind: "ok" | "error", text: string) {
    setFeedback({ kind, text });
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = setTimeout(() => {
      feedbackTimerRef.current = null;
      setFeedback(null);
    }, 2600);
  }

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && current) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, current]);

  if (!current) {
    return <dialog ref={dialogRef} className="gp-reveal" aria-hidden="true" />;
  }

  const historical = isHistoricalPortrait(current, soul);
  const movieWork =
    cleanRoleText(current.movieWork) ||
    (historical ? "" : cleanRoleText(soul?.movieWork));
  const movieRole =
    cleanRoleText(current.movieRole) ||
    (historical ? "" : cleanRoleText(soul?.movieRole));
  const roleTitle =
    movieWork && movieRole
      ? `${movieWork} · ${movieRole}`
      : movieRole ||
        movieWork ||
        (historical ? `@${login}` : soul?.archetypeTitle || `@${login}`);
  const validSoulRole = cleanRoleText(soul?.movieRole);
  const portraitTagline = current.tagline?.trim() || "";
  const isThisCover =
    backgroundMode === "portrait" && activePortraitId === current.id;
  const isThisAvatar =
    avatarMode === "portrait" && activePortraitId === current.id;
  const dateLabel = formatPortraitDate(current.createdAt);

  async function handleDownload() {
    if (!current || downloading) return;
    setDownloading(true);
    try {
      await downloadPortraitImage(
        current.imageUrl,
        `gitportrait-still-${login}-${formatFrameNumber(activeIndex)}`,
      );
      showFeedback("ok", "原图已开始下载");
    } catch {
      showFeedback("error", "原图下载失败，请稍后重试。");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="gp-reveal"
      data-new={isNew ? "true" : "false"}
      aria-labelledby="gp-reveal-title"
      onCancel={(event) => {
        event.preventDefault();
        setFeedback(null);
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) {
          setFeedback(null);
          onClose();
        }
      }}
    >
      <div className="gp-reveal-shell">
        <header className="gp-reveal-head">
          <span className="gp-reveal-kicker">
            {isNew
              ? "显影完成 · 专属剧照"
              : historical
                ? "过往角色剧照"
                : "电影剧照"}
          </span>
          <button
            type="button"
            className="gp-reveal-close"
            onClick={() => {
              setFeedback(null);
              onClose();
            }}
            aria-label="关闭剧照预览"
          >
            <X size={18} />
          </button>
        </header>

        <div className="gp-reveal-body">
          <div className="gp-reveal-media">
            <div className="gp-reveal-frame">
              <img
                key={current.id}
                src={current.imageUrl}
                alt={`@${login} 的电影剧照 ${roleTitle}`}
              />
              {isThisCover && (
                <span className="gp-reveal-cover-tag">当前封面</span>
              )}
              {portraits.length > 1 && (
                <span className="gp-reveal-badge">
                  {formatFrameNumber(activeIndex)} /{" "}
                  {String(portraits.length).padStart(2, "0")}
                </span>
              )}
            </div>

            {portraits.length > 1 && (
              <div
                className="gp-reveal-strip"
                role="listbox"
                aria-label="历史剧照"
              >
                {portraits.map((item, idx) => {
                  const selected = item.id === current.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      data-active={selected ? "true" : "false"}
                      className="gp-film-thumb"
                      onClick={() => {
                        setFeedback(null);
                        onPreviewPortrait(item.id);
                      }}
                    >
                      <img
                        src={item.imageUrl}
                        alt={`剧照 ${formatFrameNumber(idx)}`}
                      />
                      <span className="gp-film-badge">
                        {formatFrameNumber(idx)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="gp-reveal-info">
            <p className="gp-reveal-handle">@{login}</p>
            <h2 id="gp-reveal-title">{roleTitle}</h2>
            {!historical &&
              soul?.archetypeTitle &&
              soul.archetypeTitle !== roleTitle && (
                <p className="gp-reveal-archetype">{soul.archetypeTitle}</p>
              )}
            {!historical && cleanRoleText(soul?.roleReason) && (
              <p className="gp-reveal-reason">{soul!.roleReason}</p>
            )}
            {historical && portraitTagline && (
              <p className="gp-reveal-reason">「{portraitTagline}」</p>
            )}
            {historical && (
              <p className="gp-reveal-note">
                {validSoulRole
                  ? `绘制于此前角色侧写，当前角色已更新为「${validSoulRole}」。`
                  : "绘制于此前角色侧写。"}
              </p>
            )}
            {dateLabel && (
              <p className="gp-reveal-meta">
                {formatFrameNumber(activeIndex)} · {dateLabel}
              </p>
            )}

            {/* Visual Dual-Avatar Switcher */}
            <div className="gp-reveal-avatar-bar">
              <span>海报头像</span>
              <div role="group" aria-label="海报头像">
                <button
                  type="button"
                  className="gp-avatar-pill"
                  data-active={!isThisAvatar ? "true" : "false"}
                  aria-pressed={!isThisAvatar}
                  onClick={() => {
                    onUseGithubAvatar();
                    showFeedback("ok", "已恢复 GitHub 原头像");
                  }}
                >
                  {githubAvatarUrl ? (
                    <img src={githubAvatarUrl} alt="" />
                  ) : (
                    <CircleUserRound size={15} />
                  )}
                  原头像
                </button>
                <button
                  type="button"
                  className="gp-avatar-pill"
                  data-active={isThisAvatar ? "true" : "false"}
                  aria-pressed={isThisAvatar}
                  onClick={() => {
                    onApplyAvatar(current.id);
                    showFeedback("ok", "海报头像已切换为剧照");
                  }}
                >
                  <img src={current.imageUrl} alt="" />
                  剧照
                </button>
              </div>
            </div>

            <div className="gp-reveal-actions">
              <button
                type="button"
                className="gp-brass-btn"
                onClick={() => {
                  if (isThisCover) {
                    onUseWallpaper();
                    showFeedback("ok", "已切换回风景壁纸");
                  } else {
                    onApplyCover(current.id);
                    showFeedback("ok", "已设为海报封面");
                  }
                }}
              >
                {isThisCover ? <Check size={16} /> : <ImageIcon size={16} />}
                {isThisCover ? "切回风景壁纸" : "设为海报封面"}
              </button>

              <button
                type="button"
                className="gp-key-btn"
                disabled={downloading}
                onClick={() => void handleDownload()}
              >
                {downloading ? (
                  <LoaderCircle size={16} className="gp-spin" />
                ) : (
                  <Download size={16} />
                )}
                {downloading ? "正在下载原图…" : "下载原图"}
              </button>
            </div>

            {feedback && (
              <p
                className="gp-reveal-feedback"
                data-kind={feedback.kind}
                role="status"
                aria-live="polite"
              >
                {feedback.text}
              </p>
            )}
          </div>
        </div>
      </div>
    </dialog>
  );
}
