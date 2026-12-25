import { memo, useState, type RefObject } from "react";
import {
  Check,
  Download,
  Link2,
  LoaderCircle,
  Shuffle,
  SlidersHorizontal,
} from "lucide-react";
import toast from "react-hot-toast";
import type { PosterAvatarMode, PosterBackgroundMode } from "@/shared/poster";
import type { PrideMetricKey, ProfileView } from "@/shared/types/profile";
import type { PosterHandle } from "./SoulPosterCard";
import { downloadPoster } from "./poster-frame";
import { buildShareUrl } from "@/lib/poster/share-state";

interface ActionProps {
  card: RefObject<PosterHandle | null>;
  wallpaperId?: string | null;
  backgroundMode?: PosterBackgroundMode;
  portraitId?: string | null;
  latestPortraitId?: string | null;
  avatarMode?: PosterAvatarMode;
  changing: boolean;
  onChange: () => void;
  hideWallpaperButton?: boolean;
  profile: ProfileView;
  metrics: PrideMetricKey[];
  onMetrics: (keys: PrideMetricKey[]) => void;
}

export function PosterActions({
  card,
  wallpaperId,
  backgroundMode,
  portraitId,
  latestPortraitId,
  avatarMode,
  changing,
  onChange,
  hideWallpaperButton = false,
  profile,
  metrics,
  onMetrics,
}: ActionProps) {
  return (
    <div className="gp-console-export">
      {profile.meta.includesPrivate && (
        <p className="gp-private">
          海报和导出的 PNG 含私有仓库统计，链接仅分享公开资料。
        </p>
      )}
      <PosterControls
        card={card}
        wallpaperId={wallpaperId}
        backgroundMode={backgroundMode}
        portraitId={portraitId}
        latestPortraitId={latestPortraitId}
        avatarMode={avatarMode}
        changing={changing}
        onChange={onChange}
        hideWallpaperButton={hideWallpaperButton}
        profile={profile}
        metrics={metrics}
        onMetrics={onMetrics}
      />
    </div>
  );
}

// Saving reads the last visible snapshot through the stable card ref.
const PosterControls = memo(function PosterControls({
  card,
  wallpaperId,
  backgroundMode,
  portraitId,
  latestPortraitId,
  avatarMode,
  changing,
  onChange,
  hideWallpaperButton,
  profile,
  metrics,
  onMetrics,
}: ActionProps) {
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [draft, setDraft] = useState(metrics);
  const [choosing, setChoosing] = useState(false);
  const { login } = profile.identity;

  function choose(keys: PrideMetricKey[]) {
    setDraft(keys);
    if (keys.length === 4) onMetrics(keys);
  }
  async function save() {
    if (saving) return;
    const snapshot = card.current?.snapshot();
    if (!snapshot) {
      toast.error("图片导出失败，请重试。");
      return;
    }
    setSaving(true);
    try {
      await downloadPoster(snapshot);
    } catch {
      toast.error("图片导出失败，请重试。");
    } finally {
      setSaving(false);
    }
  }
  async function copy() {
    const url = buildShareUrl({
      origin: window.location.origin,
      login,
      wallpaperId,
      backgroundMode,
      portraitId,
      latestPortraitId,
      avatarMode,
      metrics,
      defaultMetrics: profile.defaultPrideKeys,
    });
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
      toast.success("已复制海报链接，打开即可看到相同画面和指标。");
    } catch {
      window.prompt("请手动复制链接", url);
    }
  }

  const activeCount = choosing ? draft.length : metrics.length;

  return (
    <div className="gp-console-actions">
      <div
        className="gp-console-row"
        data-cols={hideWallpaperButton ? "2" : "3"}
      >
        {!hideWallpaperButton && (
          <button
            type="button"
            className="gp-key-btn"
            onClick={onChange}
            aria-busy={changing}
            title={backgroundMode === "portrait" ? "切换为风景壁纸" : undefined}
          >
            {changing ? (
              <LoaderCircle className="gp-spin" size={15} />
            ) : (
              <Shuffle size={15} />
            )}
            {backgroundMode === "portrait" ? "换风景" : "换背景"}
          </button>
        )}

        <button
          type="button"
          className="gp-key-btn"
          aria-expanded={choosing}
          aria-controls="pride-picker"
          onClick={() => {
            setDraft(metrics);
            setChoosing(!choosing);
          }}
        >
          <SlidersHorizontal size={14} />
          选指标 · {activeCount} / 4
        </button>

        <button
          type="button"
          className="gp-key-btn"
          onClick={copy}
          title="复制当前海报分享链接（含已选背景和指标）"
        >
          {copied ? <Check size={14} /> : <Link2 size={14} />}
          {copied ? "已复制链接" : "复制链接"}
        </button>
      </div>

      <div className="gp-choose" id="pride-picker" hidden={!choosing}>
        <header>
          <strong aria-live="polite">{draft.length} / 4</strong>
          <span>取消一项，再选新指标。选满 4 项即更新海报。</span>
          <button
            type="button"
            onClick={() => choose(profile.defaultPrideKeys)}
          >
            恢复默认
          </button>
        </header>
        <div>
          {profile.prideMetrics.map(({ key, labelZh, displayValue }) => {
            const selected = draft.includes(key);
            return (
              <label key={key} data-selected={selected ? "true" : "false"}>
                <input
                  type="checkbox"
                  checked={selected}
                  disabled={!selected && draft.length === 4}
                  onChange={() =>
                    choose(
                      selected
                        ? draft.filter((x) => x !== key)
                        : [...draft, key],
                    )
                  }
                />
                <span>{labelZh}</span>
                <b>{displayValue}</b>
              </label>
            );
          })}
        </div>
      </div>

      <button
        type="button"
        className="gp-brass-btn gp-save"
        onClick={save}
        disabled={saving}
        title="PNG · 1800 × 2304"
      >
        <Download size={15} />
        <span>{saving ? "导出中…" : "保存海报"}</span>
        <em className="gp-save-spec">PNG · 1800×2304</em>
      </button>
    </div>
  );
});
