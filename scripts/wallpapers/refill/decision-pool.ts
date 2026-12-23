import assert from "node:assert/strict";

export type DecisionScore = { score: number; topic: string; confidence: number };
export type DecisionRow = {
  batch: number;
  index: number;
  sha256: string;
  visual: string;
  series?: string;
  readable: boolean;
  neutral: DecisionScore;
  landscape: DecisionScore;
};

export const decisionPoolPolicy = Object.freeze({
  activeMin: 88, topicMin: 85, backupMin: 80, confidenceMin: 0.5,
  topicLimit: 10, distanceMax: 11,
});

function validate(row: DecisionRow) {
  assert(Number.isSafeInteger(row?.batch) && row.batch > 0 &&
    Number.isSafeInteger(row.index) && row.index > 0, "批次或序号无效");
  assert(typeof row.sha256 === "string" && /^[a-f0-9]{64}$/.test(row.sha256), "SHA-256 无效");
  assert(typeof row.visual === "string" && /^[a-f0-9]{16}$/i.test(row.visual), "dHash 无效");
  assert(row.series === undefined || typeof row.series === "string", "系列无效");
  assert(typeof row.readable === "boolean", "可读性无效");
  for (const rating of [row.neutral, row.landscape]) {
    assert(Number.isFinite(rating?.score) && rating.score >= 0 && rating.score <= 100, "评分无效");
    assert(Number.isFinite(rating.confidence) && rating.confidence >= 0 &&
      rating.confidence <= 1, "置信度无效");
    assert(typeof rating.topic === "string" && rating.topic.trim(), "题材无效");
  }
}

type Candidate<T extends DecisionRow> = DecisionScore & { row: T };

function rank(a: Candidate<DecisionRow>, b: Candidate<DecisionRow>) {
  return b.score - a.score || a.row.batch - b.row.batch || a.row.index - b.row.index;
}

// The neutral pass trims labels and series. The joint pass compares the stored values.
function topic(rating: DecisionScore, trim = false) {
  const key = trim ? rating.topic.trim() : rating.topic;
  return rating.confidence >= decisionPoolPolicy.confidenceMin && key !== "其他" ? key : null;
}

function conflicts(a: DecisionRow, b: DecisionRow, trim = false) {
  const series = trim ? a.series?.trim() : a.series;
  if (a.sha256 === b.sha256 || (series && series === (trim ? b.series?.trim() : b.series))) return true;
  let bits = BigInt("0x" + a.visual) ^ BigInt("0x" + b.visual);
  for (let count = 0; bits; count++) {
    if (count >= decisionPoolPolicy.distanceMax) return false;
    bits &= bits - 1n;
  }
  return true;
}

function neutralActive<T extends DecisionRow>(neutral: Candidate<T>[]) {
  const { activeMin, topicMin, topicLimit } = decisionPoolPolicy;
  const rounds: Candidate<T>[][] = [];
  const counts = new Map<string | null, number>();
  const chosen: T[] = [];
  let covered = 0;
  for (const candidate of neutral.sort(rank)) {
    const { row, score } = candidate;
    const key = topic(candidate, true);
    const round = counts.get(key) ?? 0;
    const supplement = score >= topicMin && key && !round && covered < topicLimit;
    if (!row.readable || (score < activeMin && !supplement)) continue;
    if (chosen.some(other => conflicts(row, other, true))) continue;
    chosen.push(row);
    if (key && !round) covered++;
    counts.set(key, round + 1);
    // In rank order, the nth image of each topic goes into the nth round.
    (rounds[round] ??= []).push(candidate);
  }
  return rounds.flat();
}

export function selectDecisionPool<T extends DecisionRow>(rows: readonly T[]) {
  const { topicMin, topicLimit, backupMin } = decisionPoolPolicy;
  for (const row of rows) validate(row);
  const neutral = rows.map(row => ({ ...row.neutral, row }));
  const landscape = rows.map(row => ({ ...row.landscape, row }));
  const primary = neutralActive(neutral);
  const active = primary.map(candidate => candidate.row);
  const covered = new Set(primary.map(candidate => topic(candidate)).filter(Boolean));
  for (const candidate of landscape.sort(rank)) {
    if (covered.size >= topicLimit) break;
    const { row, score } = candidate;
    const key = topic(candidate);
    if (row.readable && score >= topicMin && key && !covered.has(key) &&
        !active.some(other => conflicts(row, other))) {
      active.push(row);
      covered.add(key);
    }
  }

  // All active supplements take precedence over both passes' backup candidates.
  const retained = [...active];
  for (const { row, score } of [...neutral, ...landscape].sort(rank)) {
    if (row.readable && score >= backupMin && !retained.some(other => conflicts(row, other))) {
      retained.push(row);
    }
  }
  const hashes = new Set(retained.map(row => row.sha256));
  return {
    active,
    backup: retained.slice(active.length),
    indexOnly: rows.filter(row => !hashes.has(row.sha256)),
  };
}
