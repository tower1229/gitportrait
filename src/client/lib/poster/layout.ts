import type { ProfileCalendarWeek } from "@/shared/types/profile";
import type { PosterInput } from "./index";
import {
  type Context,
  POSTER_GRID,
  ink,
  roman,
  serif,
  width,
  height,
} from "./canvas";

const segmenter =
  typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter("zh", { granularity: "grapheme" })
    : null;

function glyphs(text: string) {
  return segmenter
    ? Array.from(segmenter.segment(text), ({ segment }) => segment)
    : Array.from(text);
}

function clean(text: string) {
  return text.replace(/\s+/g, " ").trim();
}

export function posterContent({ profile, soul, metrics }: PosterInput) {
  const { identity, stats, prideMetrics } = profile;
  const display = clean(identity.name || "");
  const name =
    display.replace(/^@/, "").toLowerCase() === identity.login.toLowerCase()
      ? ""
      : display;
  const influence = stats.influenceArchetypeZh;
  const shortTitle = influence.replace(/\s*[（(][^（）()]*[）)]\s*$/, "");
  return {
    name,
    initial: glyphs(name || identity.login)[0]?.toUpperCase() || "?",
    handle: "@" + identity.login,
    title: clean(soul?.tagline || "") || shortTitle || influence,
    role:
      clean(soul?.archetypeTitle || "") ||
      identity.createdAt.slice(0, 4) + " 年加入 GitHub",
    metrics: metrics
      .slice(0, 4)
      .map((key) => prideMetrics.find((m) => m.key === key)),
  };
}

export function weeklyHeights(weeks: ProfileCalendarWeek[]) {
  const recent = weeks
    .slice(-52)
    .map(({ total }) => (Number.isFinite(total) && total > 0 ? total : 0));
  // Keep small active weeks visible alongside an outlier. Empty weeks stay flat.
  const peak = Math.max(...recent, 1);
  return [
    ...Array<number>(52 - recent.length).fill(0),
    ...recent.map((v) => (v ? 2 + 30 * Math.sqrt(v / peak) : 0)),
  ];
}

type Measure = (text: string, size: number, tracking: number) => number;

function truncate(
  text: string,
  max: number,
  measure: (text: string) => number,
) {
  if (measure(text) <= max) return text;
  const parts = glyphs(text);
  let lo = 0,
    hi = parts.length;
  while (lo + 1 < hi) {
    const n = (lo + hi) >> 1;
    if (measure(parts.slice(0, n).join("") + "…") <= max) lo = n;
    else hi = n;
  }
  return parts.slice(0, lo).join("").trimEnd() + "…";
}

const closing = /^[，。！？；：、）》】」』”’.,!?:;)\]]/;
const opening = /[（《【「『“‘([]$/;
const pause = /[，。！？；：、,.!?:;]$/;

// Reuse the same boundary rules for the headline and wrapped role.
function lineBreaks(parts: string[]) {
  const boundaries = [];
  for (let i = 1; i < parts.length; i++) {
    const prev = parts[i - 1],
      next = parts[i];
    if (opening.test(prev) || closing.test(next) || !prev.trim()) continue;
    const midWord = /[a-zA-Z0-9]$/.test(prev) && /^[a-zA-Z0-9]/.test(next);
    boundaries.push({ i, bonus: pause.test(prev) ? 0.16 : midWord ? -0.3 : 0 });
  }
  return boundaries;
}

function balancedPair(
  text: string,
  max: number,
  measure: (s: string) => number,
) {
  const parts = glyphs(text);
  let best = -Infinity;
  let lines: string[] | null = null;
  for (const { i, bonus } of lineBreaks(parts)) {
    const first = parts.slice(0, i).join("").trimEnd();
    const next = parts.slice(i).join("").trimStart();
    const a = measure(first),
      b = measure(next);
    if (!a || !b || Math.max(a, b) > max) continue;
    const balance = Math.min(a, b) / Math.max(a, b);
    const score = balance * 0.32 + bonus - (balance < 0.36 ? 0.3 : 0);
    if (score > best) {
      lines = [first, next];
      best = score;
    }
  }
  return lines;
}

const maxLine = 542;
export const minHeadlineSize = 32;

// Only search the narrow set of first/last lines that can fit at the floor.
// Measuring each outside line once avoids repeated work for the middle row.
function threeLines(text: string, measure: (s: string) => number) {
  const parts = glyphs(text);
  const breaks = lineBreaks(parts);
  const ends = breaks
    .map(({ i, bonus }) => {
      const last = parts.slice(i).join("").trimStart();
      return { i, last, bonus, span: measure(last) };
    })
    .filter(({ span }) => span > 0 && span <= maxLine);
  let best = -Infinity;
  let lines: string[] | null = null;
  for (const { i, bonus } of breaks) {
    const first = parts.slice(0, i).join("").trimEnd();
    const a = measure(first);
    if (a > maxLine) break;
    for (const end of ends) {
      if (end.i <= i) continue;
      const middle = parts.slice(i, end.i).join("").trim();
      const b = measure(middle);
      if (!b) continue;
      if (b > maxLine) break;
      const balance = Math.min(a, b, end.span) / Math.max(a, b, end.span);
      const score = balance + bonus + end.bonus;
      if (score > best) {
        best = score;
        lines = [first, middle, end.last];
      }
    }
  }
  return lines;
}

function excerpt(text: string, measure: (s: string) => number) {
  const clipped = truncate(text, 3 * maxLine, measure);
  if (clipped === text) return text;
  // The full copy stays in the archive. End at a complete sentence or clause
  // if available, keeping the ellipsis only for unfinished sentences.
  const sentence = clipped.match(/^.*[。！？!?]/u)?.[0];
  const clause = clipped.match(/^.*[，,；;]/u)?.[0];
  return sentence || (clause ? clause.slice(0, -1) + "…" : clipped);
}

export function headline(text: string, advance: Measure, low: boolean) {
  let tracking = /[\u3400-\u9fff]/.test(text) ? 2 : 0;
  const measure = (s: string, size = minHeadlineSize) => advance(s, size, tracking);
  let size = low ? 46 : 56;
  const short = (s: string) => {
    if (measure(s, size) <= maxLine) return [s];
    return measure(s) <= 2 * maxLine ? balancedPair(s, maxLine, measure) : null;
  };
  let lines = short(text);
  if (!lines) {
    tracking = Math.min(1, tracking);
    const copy = excerpt(text, measure);
    lines = short(copy) || threeLines(copy, measure);
    // A punctuation cluster can consume the last available break position.
    if (!lines) {
      const trimmed = truncate(copy, 2.8 * maxLine, measure);
      lines = threeLines(trimmed, measure) || [
        truncate(trimmed, maxLine, measure),
      ];
    }
  }
  if (lines.length === 3) size = low ? minHeadlineSize : 36;
  while (size > minHeadlineSize && lines.some((s) => measure(s, size) > maxLine))
    size--;
  return { size, tracking, lines };
}

export function measureHeadline(ctx: Context, text: string, low: boolean) {
  return headline(text, (s, size, tracking) => {
    ctx.font = "bold " + size + "px " + serif;
    ctx.letterSpacing = tracking + "px";
    return ctx.measureText(s).width;
  }, low);
}

export function headlineGap(lines: number, mode: keyof typeof POSTER_GRID.headlineGap) {
  const gap = POSTER_GRID.headlineGap[mode];
  return lines === 3 ? gap.dense : gap.regular;
}

export interface HeadlineLayout {
  title: ReturnType<typeof headline>;
  centerY: number;
  lineHeight: number;
  splitTop?: number;
}

export function paintWords(ctx: Context, input: PosterInput, low: boolean) {
  const content = posterContent(input);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = ink;
  // Measure on the reference grid, without output-resolution transforms.
  const font = (size: number, family: string, tracking: number) => {
    ctx.font = "bold " + size + "px " + family;
    ctx.letterSpacing = tracking + "px";
  };
  function label(
    text: string,
    x: number,
    y: number,
    max: number,
    size: number,
    min: number,
    family = serif,
    tracking = 0,
  ) {
    font(size, family, tracking);
    const measure = (s: string) => ctx.measureText(s).width;
    while (size > min && measure(text) > max) font(--size, family, tracking);
    const fitted = truncate(text, max, measure);
    ctx.save();
    ctx.scale(ctx.canvas.width / width, ctx.canvas.height / height);
    ctx.fillText(fitted, x + tracking / 2, y);
    ctx.restore();
  }
  const { wordmark } = POSTER_GRID;
  label("GITPORTRAIT", 320, wordmark.y, 360, wordmark.size, wordmark.size, roman, 9);
  const placed = input.headline;
  const title = placed?.title ?? measureHeadline(ctx, content.title, low);
  const center = placed?.centerY ?? (low
    ? POSTER_GRID.headlineCenterY.low
    : POSTER_GRID.headlineCenterY.normal);
  const lineHeight = placed?.lineHeight ??
    (title.size + headlineGap(title.lines.length, low ? "low" : "normal"));
  title.lines.forEach((s, i) => {
    const y = center + (i - (title.lines.length - 1) / 2) * lineHeight;
    label(s, 320, y, maxLine, title.size, title.size, serif, title.tracking);
  });

  const y: number = low ? POSTER_GRID.identityY.low : POSTER_GRID.identityY.normal;
  font(24, serif, 0);
  const nameWidth = ctx.measureText(content.name).width;
  font(16, roman, 0);
  const loginWidth = ctx.measureText(content.handle).width;
  const stacked = !!content.name && nameWidth + loginWidth > 133;
  const wide = nameWidth > 280 || loginWidth > (content.name ? 236 : 162);
  if (!content.name) {
    label(content.handle, wide ? 286 : 270, y, wide ? 316 : 145, 23, 14, roman);
  } else if (stacked) {
    const x = wide ? 286 : 258;
    const span = wide ? 316 : 212;
    label(content.name, x, y - 12, span, 24, wide ? 16 : 18);
    label(content.handle, x, y + 15, span, 16, 14, roman);
  } else {
    label(content.name, 204 + nameWidth / 2, y, 133, 24, 18);
    label(
      content.handle,
      214 + nameWidth + loginWidth / 2,
      y,
      133,
      16,
      14,
      roman,
    );
  }
  const roleWidth = wide ? 126 : 182;
  const roleX = wide ? 529 : 486;
  font(15, serif, 1);
  const measureRole = (s: string) => ctx.measureText(s).width;
  const role = truncate(
    content.role,
    2 * Math.floor(roleWidth / 16) * 16,
    measureRole,
  );
  const roleLines =
    measureRole(role) > roleWidth
      ? balancedPair(role, roleWidth, measureRole)
      : null;
  if (roleLines) {
    label(roleLines[0], roleX, y - 12, roleWidth, 18, 15, serif, 1);
    label(roleLines[1], roleX, y + 12, roleWidth, 18, 15, serif, 1);
  } else {
    label(content.role, roleX, y, roleWidth, 19, 15, serif, 1);
  }

  content.metrics.forEach((metric, i) => {
    if (!metric) return;
    const x = 115 + i * 137;
    const baseline = low
      ? POSTER_GRID.metricBaselineY.low
      : POSTER_GRID.metricBaselineY.normal;
    const gap = low
      ? POSTER_GRID.metricLabelGap.low
      : POSTER_GRID.metricLabelGap.normal;
    label(metric.displayValue, x, baseline, 120, 34, 21, roman);
    label(metric.labelZh, x, baseline + gap, 120, 15, 14, serif, 4);
  });
  return {
    initial: content.initial,
    avatarX: wide ? 82 : stacked ? 103 : 154,
    divider: wide ? 450 : stacked ? 372 : 354,
    dividerEnd: wide ? 460 : 386,
    y,
  };
}
