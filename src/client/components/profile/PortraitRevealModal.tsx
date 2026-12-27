import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Download, Film, Info, X, ZoomIn, ZoomOut } from "lucide-react";
import {
  cleanRoleText,
  formatFrameNumber,
  isHistoricalPortrait,
  type PosterBackgroundMode,
} from "@/shared/poster";
import type { PortraitRecord, SoulPortraitResult } from "@/shared/types/profile";
import { Dialog } from "@/components/ui/Dialog";
import { useStillLens } from "@/hooks/use-still-lens";
import { formatPortraitDate, stripOuterQuotes, workTitle } from "./portrait-text";
import { downloadPortraitImage } from "./poster-frame";
import { FramingStatus } from "./PortraitFraming";
import "../../styles/portrait-reveal.css";

interface Props {
  open: boolean;
  isNew?: boolean;
  locating?: boolean;
  login: string;
  portraits: PortraitRecord[];
  previewId: string | null;
  activePortraitId: string | null;
  soul?: SoulPortraitResult | null;
  backgroundMode: PosterBackgroundMode;
  onPreviewPortrait: (id: string) => void;
  onClose: () => void;
}
function Turn({ step, back = false }: { step: (delta: number) => void; back?: boolean }) {
  const label = back ? "上一张剧照" : "下一张剧照";
  return (
    <button
      className="gp-lens-turn"
      aria-label={label}
      title={label + (back ? "（←）" : "（→）")}
      onClick={() => step(back ? -1 : 1)}
    >
      {back ? <ChevronLeft size={24} aria-hidden /> : <ChevronRight size={24} aria-hidden />}
    </button>
  );
}
function StillInfo({
  visible,
  record,
  login,
  soul,
}: {
  visible: boolean;
  record: PortraitRecord;
  login: string;
  soul?: SoulPortraitResult | null;
}) {
  const historical = isHistoricalPortrait(record, soul);
  const date = formatPortraitDate(record.createdAt);
  const role = cleanRoleText(soul?.movieRole);
  const reason = cleanRoleText(soul?.roleReason);
  return (
    <section className="gp-lens-info" id="still-info" hidden={!visible} aria-label="剧照详情">
      <div className="gp-lens-meta">
        <span>@{login}</span>
        <span>3 : 4</span>
      </div>
      {historical ? (
        <>
          {record.tagline?.trim() && <p>「{stripOuterQuotes(record.tagline)}」</p>}
          <p>
            {role ? `绘制于此前角色侧写，当前角色已更新为「${role}」。` : "绘制于此前角色侧写。"}
          </p>
        </>
      ) : (
        <>
          {soul?.archetypeTitle && <h3>{soul.archetypeTitle}</h3>}
          {reason && <p>{reason}</p>}
        </>
      )}
      {date && <p>{date}</p>}
    </section>
  );
}

export function PortraitRevealModal(props: Props) {
  if (!props.open || !props.portraits.length) return null;
  return <StillBrowser {...props} />;
}

// Browsing only changes previewId. The chosen cover and avatar belong to the editor.
function StillBrowser({
  isNew,
  locating,
  login,
  portraits,
  previewId,
  activePortraitId,
  soul,
  backgroundMode,
  onPreviewPortrait,
  onClose,
}: Props) {
  const [info, setInfo] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [note, setNote] = useState("");
  const explain = useRef<HTMLButtonElement>(null);
  const exit = useRef<HTMLButtonElement>(null);
  const [first] = useState(previewId);
  const multiple = portraits.length > 1;
  const index = Math.max(
    0,
    portraits.findIndex((item) => item.id === previewId),
  );
  const current = portraits[index];
  const lens = useStillLens(multiple, step);
  const historical = isHistoricalPortrait(current, soul);
  const work = workTitle(current.movieWork) || (!historical && workTitle(soul?.movieWork));
  const role = cleanRoleText(current.movieRole) || (!historical && cleanRoleText(soul?.movieRole));
  const title = isNew && first === current.id ? "显影完成" : historical ? "过往剧照" : "剧照原图";
  const actor = role || (!historical && soul?.archetypeTitle) || `@${login}`;
  const frame = formatFrameNumber(index);
  const position = `第 ${index + 1} 张，共 ${portraits.length} 张`;
  const zoomLabel = lens.zoomed ? "还原大小" : "放大原图";
  const alt = `@${login} 的电影剧照 ${frame} · ${work || ""} ${actor}`;
  const cover = backgroundMode === "portrait" && activePortraitId === current.id;
  useEffect(() => {
    exit.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (!note) return;
    const id = window.setTimeout(() => setNote(""), 2600);
    return () => window.clearTimeout(id);
  }, [note]);

  function choose(i: number) {
    if (index === i) return;
    setInfo(false);
    setNote("");
    lens.reset();
    onPreviewPortrait(portraits[i].id);
  }
  function step(delta: number) {
    choose((index + portraits.length + delta) % portraits.length);
  }
  function dismiss() {
    if (info) {
      setInfo(false);
      explain.current?.focus();
      return;
    }
    onClose();
  }

  async function download() {
    if (downloading) return;
    setNote("");
    setDownloading(true);
    try {
      await downloadPortraitImage(current.imageUrl, `gitportrait-still-${login}-${frame}`);
      setNote(`剧照 ${frame} · 原图已开始下载`);
    } catch {
      setNote("原图下载失败，请稍后重试。");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <Dialog label="剧照原图" className="gp-viewer gp-still-browser" onDismiss={dismiss}>
      <section
        className="gp-inspect"
        data-pair={multiple}
        onKeyDown={lens.keydown}
        onPointerDown={(event) => {
          const target = event.target;
          if (!(target instanceof Element)) return;
          if (info && !target.closest(".gp-lens-info,.gp-lens-explain")) {
            setInfo(false);
            return;
          }
          if (target === event.currentTarget || target.classList.contains("gp-lens-stage")) {
            event.preventDefault();
            onClose();
          }
        }}
      >
        <div className="gp-lens-head">
          <h2 className="gp-inspect-title">
            {locating ? (
              <FramingStatus />
            ) : (
              <>
                <Film size={18} aria-hidden />
                {title}
              </>
            )}
          </h2>
          {multiple && (
            <span className="gp-lens-count" aria-label={position}>
              <b>{frame}</b>
              <i aria-hidden />
              {String(portraits.length).padStart(2, "0")}
            </span>
          )}
          <div className="gp-lens-controls">
            <button
              className="gp-lens-explain"
              ref={explain}
              aria-expanded={info}
              aria-controls="still-info"
              title="剧照信息"
              aria-label="剧照信息"
              onClick={() => setInfo(!info)}
            >
              <Info size={19} aria-hidden />
            </button>
            <button
              aria-label={zoomLabel}
              title={zoomLabel}
              aria-pressed={lens.zoomed}
              onClick={() => {
                setInfo(false);
                lens.toggle();
              }}
            >
              {lens.zoomed ? <ZoomOut size={20} aria-hidden /> : <ZoomIn size={20} aria-hidden />}
            </button>
            <i aria-hidden />
            <button
              ref={exit}
              className="gp-inspect-close"
              aria-label="关闭剧照预览"
              title="关闭（Esc）"
              onClick={onClose}
            >
              <X size={22} aria-hidden />
            </button>
          </div>
          <StillInfo visible={info} record={current} login={login} soul={soul} />
        </div>
        <div className="gp-lens-stage">
          {multiple && <Turn step={step} back />}
          <div className="gp-lens-mat" data-zoom={lens.zoomed}>
            <button
              className="gp-lens-viewport"
              aria-label={zoomLabel + " · " + alt}
              {...lens.handlers}
            >
              <span
                className="gp-crop-frame"
                data-drag={lens.dragging}
                style={{ transform: lens.transform }}
              >
                <img key={current.id} src={current.imageUrl} alt={alt} draggable={false} />
              </span>
            </button>
          </div>
          {multiple && <Turn step={step} />}
        </div>
        <div className="gp-lens-foot">
          <div className="gp-lens-identity" aria-live="polite" aria-atomic="true">
            <span className="gp-skip">{position}</span>
            <h2 title={actor}>{actor}</h2>
            <div className="gp-lens-status">
              {work && <span title={work}>{work}</span>}
              {cover && <b>当前封面</b>}
            </div>
          </div>
          <div className="gp-lens-picker">
            {multiple && (
              <>
                <Turn step={step} back />
                <div className="gp-reel-strip" role="group" aria-label="浏览剧照">
                  {portraits.map((record, i) => {
                    const label = `查看剧照 ${formatFrameNumber(i)}`;
                    return (
                      <button
                        key={record.id}
                        aria-pressed={i === index}
                        onClick={() => choose(i)}
                        aria-label={label}
                        title={label}
                      >
                        <span className="gp-crop-frame">
                          <img src={record.imageUrl} alt="" draggable={false} />
                        </span>
                      </button>
                    );
                  })}
                </div>
                <Turn step={step} />
              </>
            )}
          </div>
          <button
            className="gp-lens-download"
            aria-disabled={downloading}
            aria-busy={downloading}
            onClick={download}
          >
            <Download size={17} aria-hidden />
            {downloading ? "下载中…" : "下载原图"}
          </button>
        </div>
        <div className="gp-inspect-note" role="status">
          {note}
        </div>
      </section>
    </Dialog>
  );
}
