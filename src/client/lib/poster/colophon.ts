import type { Exposure } from "./analyze";
import { type Context, POSTER_GRID, width, height, ink, gradient } from "./canvas";
import type { PosterInput } from "./index";
import { encodeQr, type QrMatrix } from "./qr";

const COLOPHON_TOP = POSTER_GRID.colophonTopY;
const SEAL_SIZE = 64;
const SEAL_X = 530;
const SEAL_Y = 731;
const PLATE_INSET = 3;
const PLATE_SIZE = SEAL_SIZE - PLATE_INSET * 2; // 58 logical px (163.1px at 1800px export -> 4px/mod V4, 3px/mod V5-V8)
const TEXT_LEFT = 46;
const TEXT_RIGHT_LIMIT = SEAL_X - 18; // 512

const SANS_FONT = '"Inter","PingFang SC","Noto Sans SC",-apple-system,sans-serif';
const MONO_FONT = '"JetBrains Mono","SF Mono",ui-monospace,Menlo,monospace';
const ARCHIVAL_IVORY = "#f6efe2";
const ARCHIVAL_INK = "#0b1220";

function roundBox(
  ctx: Context,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  if (typeof ctx.roundRect === "function" && r > 0) {
    ctx.roundRect(x, y, w, h, r);
  } else {
    ctx.rect(x, y, w, h);
  }
}

function fitMono(ctx: Context, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const chars = Array.from(text);
  let lo = 0;
  let hi = chars.length;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (ctx.measureText(chars.slice(0, mid).join("") + "…").width <= maxWidth) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return chars.slice(0, lo).join("") + "…";
}

function miniLamp(ctx: Context, cx: number, cy: number, accent: string) {
  const s = 6.2 / 24;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4.6;
  ctx.lineCap = "butt";
  for (let i = 0; i < 4; i++) {
    const a0 = i * (Math.PI / 2) + 0.28;
    const a1 = (i + 1) * (Math.PI / 2) - 0.28;
    ctx.beginPath();
    ctx.arc(0, 0, 21, a0, a1);
    ctx.stroke();
  }
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.moveTo(0, -18);
  ctx.quadraticCurveTo(0, 0, 20, 0);
  ctx.quadraticCurveTo(0, 0, 0, 18);
  ctx.quadraticCurveTo(0, 0, -20, 0);
  ctx.quadraticCurveTo(0, 0, 0, -18);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function resolvePosterShareUrl(input: PosterInput): string | null {
  if (input.shareUrl) return input.shareUrl;
  const login = input.profile.identity.login;
  if (
    typeof window !== "undefined" &&
    window.location?.origin &&
    window.location.origin !== "null"
  ) {
    return new URL(
      `/p/${encodeURIComponent(login)}`,
      window.location.origin,
    ).toString();
  }
  return null;
}

function tryEncodeQr(url: string | null): QrMatrix | null {
  if (!url) return null;
  try {
    return encodeQr(url);
  } catch {
    // If an ultra-long custom query URL exceeds V10 capacity, fall back to the
    // shorter canonical /p/<login> URL so the poster still keeps a scannable seal.
    try {
      const parsed = new URL(url);
      if (parsed.search) {
        parsed.search = "";
        return encodeQr(parsed.href);
      }
    } catch {
      return null;
    }
    return null;
  }
}

function paintQrSeal(ctx: Context, matrix: QrMatrix) {
  const scale = ctx.canvas.width / width;

  // Outer darkroom bezel frame
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
  ctx.shadowBlur = 12 * scale;
  ctx.shadowOffsetY = 4 * scale;
  ctx.fillStyle = "rgba(6, 10, 18, 0.88)";
  roundBox(ctx, SEAL_X, SEAL_Y, SEAL_SIZE, SEAL_SIZE, 5);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = "rgba(255, 244, 223, 0.28)";
  ctx.lineWidth = 0.9;
  roundBox(ctx, SEAL_X + 0.45, SEAL_Y + 0.45, SEAL_SIZE - 0.9, SEAL_SIZE - 0.9, 4.6);
  ctx.stroke();

  // Inner warm archival ivory plate (high contrast > 16:1 with #0b1220 modules)
  const plateX = SEAL_X + PLATE_INSET;
  const plateY = SEAL_Y + PLATE_INSET;
  ctx.fillStyle = ARCHIVAL_IVORY;
  roundBox(ctx, plateX, plateY, PLATE_SIZE, PLATE_SIZE, 3);
  ctx.fill();

  // Render QR modules with a clean warm-ivory quiet zone inside the plate.
  // At high-resolution export (scale >= 2), snap module size to exact integer
  // physical pixels for zero-antialias razor-sharp edges.
  const quietMin = matrix.size >= 45 ? 2 : 2.5;
  const platePx = PLATE_SIZE * scale;
  const integerCellPx = Math.floor(platePx / (matrix.size + quietMin * 2));
  let cell: number;
  let originX: number;
  let originY: number;
  let bleed: number;

  if (scale >= 2 && integerCellPx >= 2) {
    cell = integerCellPx / scale;
    const gridPx = matrix.size * integerCellPx;
    const padPx = Math.floor((platePx - gridPx) / 2);
    originX = (Math.round(plateX * scale) + padPx) / scale;
    originY = (Math.round(plateY * scale) + padPx) / scale;
    bleed = 0;
  } else {
    cell = PLATE_SIZE / (matrix.size + quietMin * 2);
    const pad = (PLATE_SIZE - matrix.size * cell) / 2;
    originX = plateX + pad;
    originY = plateY + pad;
    bleed = 0.06;
  }

  ctx.fillStyle = ARCHIVAL_INK;
  const { size, modules } = matrix;
  for (let r = 0; r < size; r++) {
    const rowOffset = r * size;
    const y = originY + r * cell;
    for (let c = 0; c < size; c++) {
      if (modules[rowOffset + c]) {
        ctx.fillRect(originX + c * cell, y, cell + bleed, cell + bleed);
      }
    }
  }
  ctx.restore();
}

export function paintColophon(
  ctx: Context,
  input: PosterInput,
  exposure: Exposure,
) {
  const qr = tryEncodeQr(resolvePosterShareUrl(input));
  const login = input.profile.identity.login;
  const year = new Date().getFullYear();

  ctx.save();

  // Subtle darkroom grounding band ensures colophon text & hairline stay crisp
  // across bright landscapes and all 3 framing modes.
  if (exposure.mode !== 2) {
    ctx.fillStyle = gradient(
      ctx,
      [
        [0, "rgba(5, 9, 16, 0)"],
        [0.24, "rgba(5, 9, 16, 0.34)"],
        [1, "rgba(5, 9, 16, 0.62)"],
      ],
      COLOPHON_TOP - 14,
      height,
    );
    ctx.fillRect(0, COLOPHON_TOP - 14, width, height - (COLOPHON_TOP - 14));
  }

  // Archival top hairline rule
  ctx.fillStyle = "rgba(255, 244, 223, 0.16)";
  ctx.fillRect(TEXT_LEFT, COLOPHON_TOP, width - TEXT_LEFT * 2, 1);

  const maxTextW = qr ? TEXT_RIGHT_LIMIT - TEXT_LEFT : width - TEXT_LEFT * 2;

  // Row 1: Mini projector-lamp mark + brand kicker in poster theme accent
  miniLamp(ctx, TEXT_LEFT + 6, 744, exposure.accent);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = exposure.accent;
  ctx.font = "600 9.8px " + MONO_FONT;
  ctx.letterSpacing = "1.6px";
  ctx.fillText("GITPORTRAIT · CODE ARCHIVE", TEXT_LEFT + 19, 744.5, maxTextW - 19);

  // Row 2: Action guidance copy (omit "扫码" wording if no QR seal is rendered)
  ctx.fillStyle = "rgba(255, 244, 223, 0.9)";
  ctx.font = "500 12px " + SANS_FONT;
  ctx.letterSpacing = "0.4px";
  ctx.fillText(
    qr
      ? "扫码查看完整代码档案 · 生成你的电影角色海报"
      : "探索完整代码档案 · 生成你的电影角色海报",
    TEXT_LEFT,
    763.5,
    maxTextW,
  );

  // Row 3: Edition & canonical path
  ctx.fillStyle = "rgba(255, 244, 223, 0.64)";
  ctx.font = "400 9.8px " + MONO_FONT;
  ctx.letterSpacing = "0.4px";
  const editionLine = fitMono(ctx, `EDITION ${year} · /p/${login}`, maxTextW);
  ctx.fillText(editionLine, TEXT_LEFT, 782);

  ctx.letterSpacing = "0px";
  ctx.restore();

  if (qr) {
    paintQrSeal(ctx, qr);
  }
}
