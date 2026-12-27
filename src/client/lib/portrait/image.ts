const PREVIEW_TIMEOUT_MS = 8_000;
export const GENERATED_IMAGE_TIMEOUT_MS = 60_000;

export function loadPosterImage(
  url: string,
  signal: AbortSignal,
  timeoutMs = PREVIEW_TIMEOUT_MS,
): Promise<HTMLImageElement | null> {
  if (signal.aborted || !url) return Promise.resolve(null);
  return new Promise(resolve => {
    const image = new Image();
    const timer = setTimeout(cancel, timeoutMs);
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
      () => finish(null),
    );
  });
}

export async function loadPortraitPreview(
  url: string, signal: AbortSignal, onSlow: () => void,
  shared?: Promise<HTMLImageElement | null>,
) {
  if (signal.aborted) return null;
  if (!shared) return loadPosterImage(url, signal);
  const timer = setTimeout(onSlow, PREVIEW_TIMEOUT_MS);
  const stop = () => clearTimeout(timer);
  signal.addEventListener("abort", stop, { once: true });
  try {
    const image = await shared;
    return signal.aborted ? null : image;
  } finally {
    stop();
    signal.removeEventListener("abort", stop);
  }
}
