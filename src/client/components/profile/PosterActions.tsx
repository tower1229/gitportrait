import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Download,
  Link2,
  RotateCw,
  SlidersHorizontal,
} from "lucide-react";
import toast from "react-hot-toast";
import type { PrideMetricKey, ProfileView, SoulPortraitResult } from "@/shared/types/profile";
import { usePortraitOffer } from "@/hooks/use-portrait-offer";
import { downloadPoster, type PosterFrame } from "./poster-frame";
import { PortraitAction, type EditorStage } from "./PortraitAction";
import { SharePoster } from "./PosterDialogs";

interface ActionProps {
  frame: PosterFrame;
  profile: ProfileView;
  soul?: SoulPortraitResult | null;
  metrics: PrideMetricKey[];
  onMetrics: (keys: PrideMetricKey[]) => void;
  stage: EditorStage;
  editing: boolean;
  onEdit: (edit: boolean) => void;
  wallpaperThumbUrl?: string;
  changingWallpaper: boolean;
}

interface PickerProps {
  profile: ProfileView;
  draft: PrideMetricKey[];
  choose: (keys: PrideMetricKey[]) => void;
  back: () => void;
}

export function MetricPicker({ profile, draft, choose, back }: PickerProps) {
  const full = draft.length === 4;
  return (
    <div className="gp-choose">
      <div className="gp-choose-head">
        <span aria-live="polite">
          已选 {draft.length} / 4{"\u3000"}
          {full ? "取消一项，再选新指标。" : `再选 ${4 - draft.length} 项即可更新海报。`}
        </span>
        <button onClick={() => choose(profile.defaultPrideKeys)}>
          <RotateCw size={15} aria-hidden />
          恢复默认
        </button>
      </div>
      <div className="gp-metric-options" role="group" aria-label="选择海报指标">
        {profile.prideMetrics.map(({ key, labelZh, displayValue }) => {
          const selected = draft.includes(key);
          return (
            <button
              key={key}
              className="gp-metric"
              aria-pressed={selected}
              disabled={!selected && (full || displayValue === "—")}
              onClick={() => choose(selected ? draft.filter((x) => x !== key) : [...draft, key])}
            >
              <span>{labelZh}</span>
              <b>{displayValue}</b>
            </button>
          );
        })}
      </div>
      <button className="gp-stat-back" onClick={back}>
        <ArrowLeft size={16} aria-hidden /> 返回调整海报
      </button>
    </div>
  );
}

export function PosterActions(props: ActionProps) {
  const snapshot = props.frame === "failed" ? null : props.frame;
  const shareUrl = snapshot?.shareUrl;
  const { profile, soul, metrics, onMetrics, stage, editing, onEdit } = props;
  const offer = usePortraitOffer(profile, !!soul, stage);
  const { verifying, cancel } = offer;
  const [draft, setDraft] = useState<PrideMetricKey[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [sharing, setSharing] = useState<string>();
  const adjust = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const metricButton = useRef<HTMLButtonElement>(null);
  const offset = useRef(0);
  const choosing = !!draft;
  const mode = choosing ? "picker" : editing ? "edit" : "view";
  const lastMode = useRef(mode);

  // Keep the small poster and the current tools together. Return to the original button on exit.
  useLayoutEffect(() => {
    const previous = lastMode.current;
    if (mode === previous) return;
    lastMode.current = mode;
    const mobile = window.matchMedia("(max-width:740px)").matches;
    if (mode === "view") {
      window.scrollTo(0, mobile ? offset.current : 0);
      adjust.current?.focus({ preventScroll: true });
      if (mobile) adjust.current?.scrollIntoView({ block: "nearest" });
    } else {
      if (mobile) heading.current?.closest(".gp-exhibition")?.scrollIntoView({ block: "start" });
      else window.scrollTo(0, 0);
      (previous === "picker" ? metricButton : heading).current?.focus({ preventScroll: true });
    }
  }, [mode]);

  function changeMode(next: boolean) {
    if (verifying) cancel();
    if (next) offset.current = window.scrollY;
    setDraft(null);
    onEdit(next);
  }

  useEffect(() => {
    if (!editing && !verifying) return;
    function escape(event: KeyboardEvent) {
      if (
        event.key !== "Escape" ||
        event.defaultPrevented ||
        document.querySelector("dialog[open]")
      )
        return;
      event.preventDefault();
      if (verifying) cancel();
      else if (choosing) setDraft(null);
      else onEdit(false);
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [editing, verifying, cancel, choosing, onEdit]);

  function choose(keys: PrideMetricKey[]) {
    setDraft(keys);
    if (keys.length === 4) onMetrics(keys);
  }
  async function save() {
    if (saving || !snapshot) return;
    setSaving(true);
    try {
      await downloadPoster(snapshot);
    } catch {
      toast.error("图片导出失败，请重试。");
    } finally {
      setSaving(false);
    }
  }

  let saveLabel = "保存海报";
  if (saving) saveLabel = "导出中…";
  else if (props.frame === "failed") saveLabel = "请更换封面";
  else if (!snapshot) saveLabel = "准备中…";

  const privacy = profile.meta.includesPrivate && (
    <p className="gp-privacy">海报和导出的 PNG 含私有仓库统计，链接仅分享公开资料。</p>
  );
  const portraits = (
    <PortraitAction
      profile={profile}
      soul={soul}
      stage={stage}
      offer={offer}
      editing={editing}
      wallpaperThumbUrl={props.wallpaperThumbUrl}
      changingWallpaper={props.changingWallpaper}
    />
  );
  if (editing)
    return (
      <div className="gp-workbench">
        <div className="gp-edit-head">
          <h2 tabIndex={-1} ref={heading}>
            {choosing ? "选择海报指标" : "调整海报"}
          </h2>
          <button
            className="gp-finish"
            disabled={!!draft && draft.length !== 4}
            onClick={() => changeMode(false)}
          >
            <Check size={17} aria-hidden />
            完成
          </button>
        </div>
        {draft ? (
          <MetricPicker
            profile={profile}
            draft={draft}
            choose={choose}
            back={() => setDraft(null)}
          />
        ) : (
          <div className="gp-settings">
            {portraits}
            <button
              className="gp-setting gp-stat-open"
              ref={metricButton}
              onClick={() => {
                if (verifying) cancel();
                setDraft(metrics);
              }}
              aria-label={`选指标 ${metrics.length}/4`}
            >
              <span className="gp-setting-name">
                <SlidersHorizontal size={17} aria-hidden /> 海报指标
              </span>
              <span className="gp-stat-text">
                {metrics.length} / 4 <ChevronRight size={17} aria-hidden />
              </span>
            </button>
            <div className="gp-current-picks" aria-live="polite">
              {metrics
                .map((key) => profile.prideMetrics.find((item) => item.key === key)?.labelZh)
                .join("　·　")}
            </div>
          </div>
        )}
        {privacy}
      </div>
    );
  return (
    <>
      {portraits}
      <div className="gp-actions">
        <div className="gp-export">
          <button
            className="gp-save-main"
            onClick={save}
            disabled={!snapshot || saving}
            aria-busy={props.frame === null || saving}
            title="PNG · 1800 × 2304"
          >
            <Download size={18} aria-hidden />
            {saveLabel}
          </button>
          <button className="gp-secondary gp-adjust" onClick={() => changeMode(true)} ref={adjust}>
            <SlidersHorizontal size={17} aria-hidden />
            调整海报
          </button>
          <button
            className="gp-copy-open"
            aria-label="复制链接"
            aria-haspopup="dialog"
            title="复制链接"
            disabled={!shareUrl}
            onClick={() => setSharing(shareUrl)}
          >
            <Link2 size={18} aria-hidden />
            <span>复制链接</span>
          </button>
        </div>
        <div className="gp-export-size">
          <span>PNG{"\u3000"}1800 × 2304</span>
          <i aria-hidden />
          <span>1 : 1.28</span>
        </div>
        {privacy}
      </div>
      {sharing && (
        <SharePoster
          url={sharing}
          includesPrivate={!!profile.meta.includesPrivate}
          onClose={() => setSharing(undefined)}
        />
      )}
    </>
  );
}
