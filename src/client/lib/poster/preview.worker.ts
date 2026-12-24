import { finishBackground } from "./background";
import { width, height } from "./canvas";
import { develop, type Photo, type scanPhoto } from "./compose";

export type PreviewRequest = {
  id: number;
  picture: ImageBitmap;
} & ({ exposure: Photo } | { scan: ReturnType<typeof scanPhoto> });
export interface PreviewResult {
  id: number;
  exposure: Photo;
  layer: ImageBitmap;
}

// No user data or fonts cross this boundary. Use the same software raster
// path and logical grid as renderPoster, and return the crop for PNG redraws.
self.onmessage = ({ data }: MessageEvent<PreviewRequest>) => {
  const { id, picture } = data;
  let plate: OffscreenCanvas | undefined;
  try {
    const exposure = "scan" in data ? develop(data.scan) : data.exposure;
    const canvas = new OffscreenCanvas(picture.width, picture.height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw Error("无法创建离屏画布");
    plate = new OffscreenCanvas(picture.width, picture.height);
    const plateCtx = plate.getContext("2d", { willReadFrequently: true });
    if (!plateCtx) throw Error("无法创建离屏画布");
    plateCtx.drawImage(picture, 0, 0);
    ctx.scale(canvas.width / width, canvas.height / height);
    finishBackground(ctx, plate, exposure);
    const layer = canvas.transferToImageBitmap();
    self.postMessage({ id, exposure, layer } satisfies PreviewResult, { transfer: [layer] });
  } finally {
    if (plate) plate.width = 0;
    picture.close();
  }
};
