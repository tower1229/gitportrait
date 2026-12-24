import { memo, useState, type RefObject } from "react";
import { Download, Link2, LoaderCircle, Shuffle, SlidersHorizontal } from "lucide-react";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import type {
  PrideMetricKey,
  ProfileView,
} from "@/shared/types/profile";
import type { PosterHandle } from "./SoulPosterCard";
import { downloadPoster } from "./poster-frame";
import { buildShareUrl } from "@/lib/poster/share-state";

interface ActionProps {
  card: RefObject<PosterHandle | null>;
  wallpaperId?: string | null;
  changing: boolean;
  onChange: () => void;
  profile: ProfileView;
  metrics: PrideMetricKey[];
  onMetrics: (keys: PrideMetricKey[]) => void;
}

export function PosterActions({
  card,
  wallpaperId,
  changing,
  onChange,
  profile,
  metrics,
  onMetrics,
}: ActionProps) {
  const { t } = useTranslation();
  return (
    <>
      {profile.meta.includesPrivate && (
        <p className="gp-private">{t("cinema.privateExport")}</p>
      )}
      <div className="gp-actions">
        <button onClick={onChange} aria-busy={changing}>
          {changing ? <LoaderCircle className="gp-spin" size={17} /> : <Shuffle size={17} />}
          {t("cinema.shuffle")}
        </button>
        <PosterControls
          card={card}
          wallpaperId={wallpaperId}
          profile={profile}
          metrics={metrics}
          onMetrics={onMetrics}
        />
      </div>
    </>
  );
}

// Saving reads the last visible snapshot through the stable card ref.
const PosterControls = memo(function PosterControls({
  card,
  wallpaperId,
  profile,
  metrics,
  onMetrics,
}: Omit<ActionProps, "changing" | "onChange">) {
  const { t } = useTranslation();
  const [saving, setSaving] = useState(false);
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
      toast.error(t("cinema.saveFailed"));
      return;
    }
    setSaving(true);
    try {
      await downloadPoster(snapshot);
    } catch {
      toast.error(t("cinema.saveFailed"));
    } finally {
      setSaving(false);
    }
  }
  async function copy() {
    const url = buildShareUrl({
      origin: window.location.origin,
      login,
      wallpaperId,
      metrics,
      defaultMetrics: profile.defaultPrideKeys,
    });
    try {
      await navigator.clipboard.writeText(url);
      toast.success(t("cinema.copied"));
    } catch {
      window.prompt(t("cinema.manual"), url);
    }
  }

  return (
    <>
      <button
        aria-expanded={choosing}
        aria-controls="pride-picker"
        onClick={() => {
          setDraft(metrics);
          setChoosing(!choosing);
        }}
      >
        <SlidersHorizontal size={16} />
        {t("cinema.choose")}
      </button>
      <button onClick={copy} title={t("cinema.publicLink")}>
        <Link2 size={18} />
        {t("cinema.copy")}
      </button>
      <button className="gp-save" onClick={save} disabled={saving} title="PNG · 1800 × 2304">
        <Download size={17} />
        {t(saving ? "cinema.saving" : "cinema.save")}
      </button>
      <div className="gp-choose" id="pride-picker" hidden={!choosing}>
        <header>
          <strong aria-live="polite">{draft.length} / 4</strong>
          <span>{t("cinema.pickHint")}</span>
          <button onClick={() => choose(profile.defaultPrideKeys)}>
            {t("cinema.reset")}
          </button>
        </header>
        <div>
          {profile.prideMetrics.map(
            ({ key, labelZh, displayValue }) => {
              const selected = draft.includes(key);
              return (
                <label key={key}>
                  <input
                    type="checkbox"
                    checked={selected}
                    disabled={!selected && draft.length === 4}
                    onChange={() =>
                      choose(
                        selected
                          ? draft.filter((x) => x !== key)
                          : [...draft, key]
                      )
                    }
                  />
                  {labelZh}
                  <b>{displayValue}</b>
                </label>
              );
            }
          )}
        </div>
      </div>
    </>
  );
});
