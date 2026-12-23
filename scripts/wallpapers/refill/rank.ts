import { digest } from "../release";
import assert from "node:assert/strict";
import sharp from "sharp";
import type { Render } from "./render";
import type { Photo } from "./types";

export type Tile = Render & { index: number; photo: Photo; jpeg: Buffer };

// Match the existing no-reference, low-resolution Decision receipt protocol.
// Only the digest is retained. No network requests or credentials.
const model = "gemini-decision-2";
const weights = [25, 20, 20, 15, 10, 10];
const checks = [
  "Excellent crisp landscape photograph?",
  "Well framed with an intact focal subject or convincing depth?",
  "Evocative atmospheric scenery?",
  "Harmonious colors throughout?",
  "Type and layout integrated without covering the main scenery?",
  "Distinctive and worth sharing?",
];
export function inputDigest(images: Buffer[]) {
  const input: object[] = [{
    type: "text",
    text: "Judge each labeled Chinese landscape poster independently for a premium gallery. The label immediately precedes its image. Be selective. Ignore gray avatar dots and judge the visible scenery, not the deliberately softened margins. Real mist is valid. Reject accidental blur, empty backgrounds and awkward cuts.",
  }];
  const questions: Record<string, object> = {};
  images.forEach((image, i) => {
    const label = "P" + (i + 1);
    input.push({ type: "text", text: label }, {
      type: "image", mime_type: "image/jpeg", resolution: "low", data: image.toString("base64"),
    });
    checks.forEach((q, j) => {
      questions["p" + (i + 1) + "_" + j] = { type: "noul", instructions: label + ": " + q };
    });
  });
  return digest(Buffer.from(JSON.stringify({ model, input, questions })));
}

export function decisionScores(receipt: {
  hash: string; model: string; status: number; error?: string; answers: number; values: number[][];
}, hash: string) {
  assert(receipt.hash === hash && receipt.model === model, "Decision 输入摘要或模型不符");
  assert(receipt.status === 200 && !receipt.error && receipt.answers === 192);
  assert(Array.isArray(receipt.values) && receipt.values.length === 32);
  return receipt.values.map(values => {
    assert(Array.isArray(values) && values.length === 6 &&
      values.every(v => Number.isFinite(v) && v >= 0 && v <= 1), "六问分值无效");
    return values.reduce((total, v, i) => total + weights[i] * v, 0);
  });
}

const clamp = (n: number) => Math.max(0, Math.min(1, n));

// Evaluate the clear band of the final poster, excluding type, the waveform
// and blurred margins. Compare broad contours with small-scale texture.
async function measure({ jpeg, mode, after, fullAfter }: Tile) {
  const width = 96;
  const height = 40;
  const pixels = await sharp(jpeg)
    .extract({ left: 9, top: mode === 3 ? 35 : 85, width: 205, height: mode === 3 ? 97 : 77 })
    .resize(width, height, { fit: "fill" }).removeAlpha().toColourspace("srgb").raw().toBuffer();
  const luma: number[] = [];
  let chroma = 0, clipped = 0;
  for (let i = 0; i < pixels.length; i += 3) {
    const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
    const y = 0.213 * r + 0.715 * g + 0.072 * b;
    luma.push(y);
    chroma += Math.max(r, g, b) - Math.min(r, g, b);
    if (y < 12 || y > 244) clipped++;
  }
  let fine = 0, lateral = 0, layers = 0, focal = 0, count = 0;
  for (let y = 4; y < height - 4; y++) {
    for (let x = 8; x < width - 8; x++) {
      const i = y * width + x;
      const delta = (d: number) => Math.min(90, Math.abs(luma[i] - luma[i + d]));
      fine += (delta(1) + delta(width)) / 2;
      lateral += delta(8);
      layers += delta(4 * width);
      focal += Math.min(delta(-8), delta(8));
      count++;
    }
  }
  const color = chroma / luma.length;
  const texture = fine / count;
  luma.sort((a, b) => a - b);
  const range = luma[Math.floor(0.94 * luma.length)] - luma[Math.floor(0.06 * luma.length)];
  const contrast = after && fullAfter ?
    Math.min(after[0] / 3, after[1] / 4.5, fullAfter[0] / 3, fullAfter[1] / 4.5) : 0;
  const composition = 0.4 * clamp(focal / count / 13) + 0.3 * clamp(lateral / count / 22)
    + 0.3 * clamp(layers / count / 25);
  const detail = clamp(texture / 7) * (1 - clamp((texture - 14) / 16));
  const palette = clamp(color / 55) * (1 - clamp((color - 100) / 100));
  const exposure = clamp(range / 115) * (1 - clamp(3 * clipped / luma.length));
  const readable = contrast >= 1;
  const local = readable ? 35 * composition + 15 * detail + 17 * palette +
    23 * exposure + 10 * clamp((contrast - 1) * 3) : 0;
  return { composition, detail, palette, exposure, contrast, readable, local };
}

// Compare original dHashes with a looser tolerance than intake deduplication.
// This is a review prompt, not a claim of scene identity.
function similar(a: string, b: string) {
  return (BigInt("0x" + a) ^ BigInt("0x" + b)).toString(2).replaceAll("0", "").length <= 11;
}

export async function rank(tiles: Tile[], inputHash: string, raw?: Buffer) {
  const receipt = raw && JSON.parse(raw.toString());
  const scores = raw && decisionScores(receipt, inputHash);
  const remaining = await Promise.all(tiles.map(async tile => {
    const { index, photo, move } = tile;
    const features = await measure(tile);
    const sameScene = tiles.filter(t => t.index !== index && similar(t.photo.visual, photo.visual))
      .map(t => t.index);
    return { index, photo, move, features, sameScene };
  }));
  const picked: number[] = [];
  const topics = new Set<string>();
  const ranking = [];
  while (remaining.length) {
    const candidates = remaining.map((row, position) => {
      const { features, sameScene, photo, index } = row;
      const repeated = photo.topic !== "unknown" && topics.has(photo.topic);
      const overlap = sameScene.some(i => picked.includes(i));
      const flags: string[] = [];
      if (!features.readable) flags.push("low-contrast");
      if (sameScene.length) flags.push("possible-same-scene");
      if (repeated) flags.push("repeated-topic");
      // External rankings are immutable even for flagged photos. No backfill.
      const score = scores ? scores[index - 1] : Math.max(0, features.local -
        (repeated ? 8 : 0) - (overlap ? 30 : 0));
      return { ...row, position, score, flags };
    });
    candidates.sort((a, b) => b.score - a.score || a.index - b.index);
    const { position, ...best } = candidates[0];
    remaining.splice(position, 1);
    picked.push(best.index);
    topics.add(best.photo.topic);
    ranking.push({ ...best, rank: picked.length });
  }
  return {
    method: scores ? "decision" : "local",
    status: "pending-review",
    decision: raw ? { sha256: digest(raw), model, weights, values: receipt.values } : undefined,
    ranking, top4: ranking.slice(0, 4),
  };
}
