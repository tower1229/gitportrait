import { useEffect, useRef, useState } from "react";
import { useBackgroundStore } from "@/stores";
import alpine from "../assets/alpine.webp";
import skyline from "../assets/skyline.webp";
import temple from "../assets/temple.webp";
import signalPhoto from "../assets/signal.webp";

// Keep this order stable so a historical share ID always resolves to the same photo.
const backgrounds = [
  { id: "legacy-wallpaper-alpine", src: alpine },
  { id: "legacy-wallpaper-skyline", src: skyline },
  { id: "legacy-wallpaper-temple", src: temple },
  { id: "legacy-wallpaper-signal", src: signalPhoto },
];

function resolveBackground(id: string) {
  const localBackground = backgrounds.find((background) => background.id === id);
  if (localBackground) return localBackground;

  let hash = 0;
  for (let index = 0; index < id.length; index++) {
    hash = (Math.imul(hash, 31) + id.charCodeAt(index)) >>> 0;
  }
  return backgrounds[hash % backgrounds.length];
}

type BackgroundProps = {
  className?: string;
  backgroundId?: string | null;
  templateType: string;
};

function BackgroundImage({
  className,
  backgroundId,
  templateType,
  src,
}: Required<Omit<BackgroundProps, "backgroundId">> & {
  backgroundId: string;
  src: string;
}) {
  const [failed, setFailed] = useState(false);
  const attributes = {
    className,
    id: "bg-id",
    "data-bg-id": backgroundId,
    "data-template": templateType,
  };

  return failed ? (
    <div {...attributes} aria-hidden="true" />
  ) : (
    <img {...attributes} src={src} alt="背景图片" onError={() => setFailed(true)} />
  );
}

export function BingImg({
  className = "",
  backgroundId,
  templateType,
}: BackgroundProps) {
  // A share supplies an ID or null. Only editable templates use the local store.
  const storedId = useBackgroundStore((state) =>
    backgroundId === undefined ? state.backgrounds[templateType] ?? null : null
  );
  const refreshRequested = storedId?.startsWith("refresh-");
  const defaultBackground = resolveBackground(templateType);
  const id = backgroundId || (refreshRequested ? null : storedId) || defaultBackground.id;
  const background = resolveBackground(id);
  const previous = useRef<{ template: string; id: string } | null>(null);

  useEffect(() => {
    if (backgroundId !== undefined) return;

    const store = useBackgroundStore.getState();
    if ((store.backgrounds[templateType] ?? null) !== storedId) return;

    if (refreshRequested) {
      const currentId = previous.current?.template === templateType
        ? previous.current.id
        : defaultBackground.id;
      const alternatives = backgrounds.filter(({ id }) => id !== currentId);
      const next = alternatives[Math.floor(Math.random() * alternatives.length)];
      store.setBackgroundId(templateType, next.id);
      return;
    }

    previous.current = { template: templateType, id: background.id };
    if (!storedId) store.setBackgroundId(templateType, background.id);
  }, [backgroundId, templateType, storedId, refreshRequested, defaultBackground.id, background.id]);

  return (
    <BackgroundImage
      key={id}
      className={className}
      backgroundId={id}
      templateType={templateType}
      src={background.src}
    />
  );
}
