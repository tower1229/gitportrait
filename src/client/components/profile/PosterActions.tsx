import { useState, type RefObject } from "react";
import { ChevronDown, Download, Link2, SlidersHorizontal } from "lucide-react";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import type {
  PrideMetricKey,
  ProfileDataResponse,
} from "@/shared/types/profile";

// Use the desktop composition at 2× even when saving from a phone. The live
// card can continue to receive stream updates while this snapshot renders.
async function downloadPoster(card: HTMLElement, login: string) {
  const { toPng } = await import("html-to-image");
  const snapshot = card.cloneNode(true) as HTMLElement;
  snapshot.classList.add("film-print");
  const original = card.querySelector("img");
  const image = snapshot.querySelector("img");
  if (image && original) {
    // Embed the already decoded CORS image. The initials underneath also work
    // offline, on a failed image request, or if the canvas is not readable.
    const timeout = AbortSignal.timeout(3000);
    try {
      await Promise.race([
        original.decode(),
        new Promise((_, reject) =>
          timeout.addEventListener("abort", reject, { once: true })
        ),
      ]);
      const canvas = document.createElement("canvas");
      canvas.width = original.naturalWidth;
      canvas.height = original.naturalHeight;
      canvas.getContext("2d")!.drawImage(original, 0, 0);
      image.src = canvas.toDataURL();
      await image.decode();
    } catch {
      image.remove();
    }
  }
  const holder = document.createElement("div");
  holder.style.cssText =
    "position:fixed;left:-10000px;top:0;width:900px;pointer-events:none";
  holder.setAttribute("aria-hidden", "true");
  holder.appendChild(snapshot);
  document.body.appendChild(holder);
  try {
    const url = await toPng(snapshot, { pixelRatio: 2, skipFonts: true });
    const link = document.createElement("a");
    link.download = `gitportrait-${login}.png`;
    link.href = url;
    link.click();
  } finally {
    holder.remove();
  }
}

export function PosterActions({
  card,
  profile,
  metrics,
  onMetrics,
}: {
  card: RefObject<HTMLElement | null>;
  profile: ProfileDataResponse;
  metrics: PrideMetricKey[];
  onMetrics: (keys: PrideMetricKey[]) => void;
}) {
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
    if (!card.current || saving) return;
    setSaving(true);
    try {
      await downloadPoster(card.current, login);
    } catch {
      toast.error(t("cinema.saveFailed"));
    } finally {
      setSaving(false);
    }
  }
  async function copy() {
    const url = new URL(window.location.pathname, window.location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      toast.success(t("cinema.copied"));
    } catch {
      window.prompt(t("cinema.manual"), url);
    }
  }

  return (
    <>
      {profile.meta.includesPrivate && (
        <p className="gp-private">{t("cinema.privateExport")}</p>
      )}
      <div className="gp-actions">
        <button className="gp-save" onClick={save} disabled={saving}>
          <Download size={17} />
          {t(saving ? "cinema.saving" : "cinema.save")}
        </button>
        <button onClick={copy}>
          <Link2 size={18} />
          {t("cinema.copy")}
        </button>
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
          <ChevronDown size={15} />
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
      </div>
    </>
  );
}
