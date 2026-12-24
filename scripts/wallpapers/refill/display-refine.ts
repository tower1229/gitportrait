import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { decisionPoolPolicy, type DecisionRow } from "./decision-pool";
import { selectSubjectReserve } from "./subject-reserve";

type DisplayRow = DecisionRow & { thumb: string; raw?: string };

// Compare the two halves at small disparities after removing the horizon
// (each scanline's own mean). Flat skies alone must not trigger the test.
function stereoCorrelation(gray: Buffer) {
  let best = 0;
  for (let shift = -5; shift <= 5; shift++) {
    let xy = 0, xx = 0, yy = 0;
    for (let y = 5; y < 59; y++) {
      let left = 0, right = 0;
      for (let x = 6; x < 58; x++) {
        const i = y * 128 + x;
        const a = gray[i], b = gray[i + 64 + shift];
        left += a;
        right += b;
        xy += a * b;
        xx += a * a;
        yy += b * b;
      }
      xy -= left * right / 52;
      xx -= left * left / 52;
      yy -= right * right / 52;
    }
    if (xx > 0 && yy > 0) best = Math.max(best, xy / Math.sqrt(xx * yy));
  }
  return best;
}

function quantiles(values: number[]) {
  values.sort((a, b) => a - b);
  return (p: number) => values[Math.floor(values.length * p)];
}

// Only the common picture band between the upper and lower title layouts.
// A horizontal difference over 8 px discounts fine grain and a flat horizon.
function photoBand(rgb: Buffer) {
  const light: number[] = [], color: number[] = [], edges: number[] = [];
  const border = Array<number>(16).fill(0);
  let sum = 0;
  for (let y = 80; y < 135; y++) {
    const start = light.length;
    for (let x = 0; x < 223; x++) {
      const i = 3 * (y * 223 + x);
      const r = rgb[i], g = rgb[i + 1], b = rgb[i + 2];
      const value = 0.21 * r + 0.72 * g + 0.07 * b;
      const spread = Math.max(r, g, b) - Math.min(r, g, b);
      sum += spread;
      color.push(spread);
      light.push(value);
      if (x >= 8) edges.push(Math.abs(value - light[start + x - 8]));
    }
    // A narrow black or white strip ending at the same column across most rows.
    for (const direction of [1, -1]) {
      const outer = direction === 1 ? start : start + 222;
      const first = light[outer];
      if (first > 24 && first < 231) continue;
      for (let w = 0; w < 8; w++) {
        const i = outer + direction * w;
        if (Math.abs(first - light[i]) > 20) break;
        if (Math.abs(light[i] - light[i + direction]) >= 40) {
          border[w + (direction === 1 ? 0 : 8)]++;
          break;
        }
      }
    }
  }
  const luma = quantiles(light);
  return {
    spread: sum / color.length, accent: quantiles(color)(0.99),
    shadow: luma(0.05), highlight: luma(0.99), range: luma(0.95) - luma(0.05),
    horizontal: quantiles(edges)(0.95), sideBorder: Math.max(...border) / 55,
  };
}

export async function assessDisplay(row: DisplayRow) {
  const { data, info } = await sharp(row.thumb, { limitInputPixels: 223 * 286 })
    .removeAlpha().raw().toBuffer({ resolveWithObject: true });
  assert(info.width === 223 && info.height === 286 && info.channels === 3, "需要 223×286 海报缩略图");
  const band = photoBand(data);
  let stereo = null;
  if (row.raw !== undefined) {
    const raw = await readFile(row.raw);
    assert.equal(createHash("sha256").update(raw).digest("hex"), row.sha256, "原图摘要不符");
    stereo = stereoCorrelation(await sharp(raw).resize(128, 64, { fit: "fill" }).greyscale().raw().toBuffer());
  }
  const reasons: string[] = [];
  if (stereo !== null && stereo >= 0.8) reasons.push("stereo-pair");
  if (band.sideBorder >= 0.8) reasons.push("side-border");
  const defect = reasons.length > 0;
  // Never exclude a picture on low colour alone. Preserve local colour accents.
  if (band.spread < 32 && band.accent < 100) {
    if (band.shadow < 24 && band.highlight > 230) reasons.push("muted-deep-shadows-and-glare");
    if (band.horizontal < 32 || (band.horizontal < 50 && band.range < 100)) reasons.push("muted-weak-contours");
  }
  return { sha256: row.sha256, ...band, stereo, defect, reasons };
}

function topics(rows: readonly DecisionRow[]) {
  return new Set(rows.map(r => r.neutral.topic).filter(t => t !== "其他")).size;
}

// One group per call. This is a permutation of the existing deduplicated
// pool. Review-only subject reserves and the index are never promoted.
export async function refineDisplay<T extends DisplayRow>(rows: readonly T[]) {
  const { active: originalActive, backup, rescued, indexOnly } = selectSubjectReserve(rows, "adaptive");
  const active = [...originalActive];
  const metrics: Awaited<ReturnType<typeof assessDisplay>>[] = [];
  for (const row of [...active, ...backup]) metrics.push(await assessDisplay(row));
  const byHash = new Map(metrics.map(m => [m.sha256, m]));
  const metric = (r: T) => byHash.get(r.sha256)!;
  const candidates = backup.filter(r => {
    const m = metric(r);
    return !rescued.includes(r) && !m.reasons.length && r.neutral.topic !== "其他" &&
      r.neutral.confidence >= decisionPoolPolicy.confidenceMin && r.neutral.score >= 75 &&
      Math.max(r.neutral.score, r.landscape.score) >= decisionPoolPolicy.backupMin &&
      m.spread >= 32 && m.range >= 100 && m.horizontal >= 50;
  }).sort((a, b) => b.neutral.score - a.neutral.score || a.batch - b.batch || a.index - b.index);
  const risks = active.filter(r => metric(r).reasons.length)
    .sort((a, b) => Number(metric(b).defect) - Number(metric(a).defect) || a.neutral.score - b.neutral.score);
  const swaps: { out: T; in: T; reasons: string[] }[] = [];
  for (const out of risks) {
    if (swaps.length >= 2) break;
    const rest = active.filter(r => r !== out);
    const before = topics(active);
    const eligible = candidates.filter(r => backup.includes(r) && topics([...rest, r]) >= before);
    const next = eligible.find(r => topics([...rest, r]) > before) ?? eligible[0];
    if (!next) continue;
    active[active.indexOf(out)] = next;
    backup[backup.indexOf(next)] = out;
    swaps.push({ out, in: next, reasons: metric(out).reasons });
  }
  return {
    originalActive, active, backup, rescued, indexOnly, swaps, metrics,
    topicsBefore: topics(originalActive), topicsAfter: topics(active),
  };
}
