import { renderPoster, type PosterInput } from "@/lib/poster";

export interface PreviewMeta {
  mode: number;
  hue: number;
}

// Keep the last successfully painted inputs together. A pending wallpaper,
// metric draft or portrait must never leak into a download.
export function paintPreview(
  canvas: HTMLCanvasElement,
  input: PosterInput,
  width: 540 | 720,
  previous: PosterInput | null,
  onMeta?: (meta: PreviewMeta) => void
): PosterInput {
  const frame = document.createElement("canvas");
  let result: { mode: number; hue?: number } | undefined;
  try {
    result = renderPoster(frame, input, width);
  } catch {
    // A bad photo must not block subsequent text or avatar updates.
    const reuse = previous?.picture && (
      previous.picture !== input.picture ||
      previous.move !== input.move ||
      (previous.method ?? "original") !== (input.method ?? "original") ||
      previous.plan !== input.plan
    );
    input = {
      ...input,
      picture: reuse ? previous.picture : null,
      move: reuse ? previous.move : false,
      method: reuse ? previous.method : "original",
      plan: reuse ? previous.plan : undefined,
    };
    result = renderPoster(frame, input, width);
  }
  const context = canvas.getContext("2d");
  if (!context) throw new Error("海报画布不可用");
  canvas.width = frame.width;
  canvas.height = frame.height;
  context.drawImage(frame, 0, 0);
  onMeta?.({
    mode: result?.mode ?? 1,
    hue: typeof result?.hue === "number" ? result.hue : 212,
  });
  return input;
}

export async function downloadPoster(input: PosterInput) {
  const canvas = document.createElement("canvas");
  try {
    // Render synchronously from the last visible frame before awaiting encoding.
    renderPoster(canvas, input, 1800);
    const png = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject()), "image/png")
    );
    const link = document.createElement("a");
    link.download = `gitportrait-${input.profile.identity.login}.png`;
    const url = URL.createObjectURL(png);
    try {
      link.href = url;
      link.click();
    } finally {
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    }
  } finally {
    canvas.width = canvas.height = 0;
  }
}

function decodeAvatar(url: string, signal: AbortSignal) {
  return new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image();
    const timer = setTimeout(cancel, 3500);
    function finish(value: HTMLImageElement | null) {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      resolve(value);
    }
    function cancel() {
      image.removeAttribute("src");
      finish(null);
    }
    signal.addEventListener("abort", cancel, { once: true });
    // Set CORS mode before src so an unreadable image fails here, not at export.
    image.crossOrigin = "anonymous";
    image.referrerPolicy = "no-referrer";
    image.src = url;
    image.decode().then(() => finish(image), () => finish(null));
  });
}

export async function loadAvatar(
  portrait: string | undefined,
  github: string,
  signal: AbortSignal
) {
  for (const url of new Set([portrait, github])) {
    if (signal.aborted) break;
    if (!url) continue;
    const image = await decodeAvatar(url, signal);
    if (image && !signal.aborted) return image;
  }
  return null;
}

export function loadPosterImage(
  url: string,
  signal: AbortSignal
): Promise<HTMLImageElement | null> {
  if (signal.aborted || !url) return Promise.resolve(null);
  return new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image();
    const timer = setTimeout(cancel, 8000);
    function finish(value: HTMLImageElement | null) {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      resolve(value);
    }
    function cancel() {
      image.removeAttribute("src");
      finish(null);
    }
    signal.addEventListener("abort", cancel, { once: true });
    // Set CORS mode before src so an unreadable image fails here, not at export.
    image.crossOrigin = "anonymous";
    image.referrerPolicy = "no-referrer";
    image.src = url;
    image.decode().then(
      () => finish(image.naturalWidth > 0 && image.naturalHeight > 0 ? image : null),
      () => finish(null)
    );
  });
}

function extensionFromMime(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes("jpeg") || lower.includes("jpg")) return "jpg";
  if (lower.includes("webp")) return "webp";
  return "png";
}

export async function downloadPortraitImage(
  url: string,
  filenameBase: string
): Promise<void> {
  const response = await fetch(url, { credentials: "same-origin" });
  if (!response.ok) {
    throw new Error(`Failed to fetch portrait image: ${response.status}`);
  }
  const blob = await response.blob();
  const ext = extensionFromMime(blob.type || response.headers.get("content-type") || "");
  const safeBase = filenameBase.replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "portrait";
  const link = document.createElement("a");
  link.download = `${safeBase}.${ext}`;
  const objectUrl = URL.createObjectURL(blob);
  try {
    link.href = objectUrl;
    link.click();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
  }
}
