import { decisionPoolPolicy, type DecisionRow } from "./decision-pool";
import { selectDecisionReserve } from "./decision-reserve";

// Extra review slots per selection, shared across all input batches.
const confidenceMin = 0.8;
const adaptiveConfidenceMin = 0.9;
const limits = new Map([
  ["建筑", { standard: 60, adaptive: 50, slots: 3 }],
  ["动物", { standard: 60, adaptive: 40, slots: 3 }],
  ["花卉", { standard: 65, adaptive: 65, slots: 2 }],
]);

// Match the existing joint pass, including its exact series comparison.
function conflicts(a: DecisionRow, b: DecisionRow) {
  if (a.sha256 === b.sha256 || (a.series && a.series === b.series)) return true;
  let bits = BigInt("0x" + a.visual) ^ BigInt("0x" + b.visual);
  for (let count = 0; bits; count++) {
    if (count >= decisionPoolPolicy.distanceMax) return false;
    bits &= bits - 1n;
  }
  return true;
}

export function selectSubjectReserve<T extends DecisionRow>(
  rows: readonly T[],
  variant: "standard" | "adaptive" = "adaptive",
) {
  const pool = selectDecisionReserve(rows);
  const retained = [...pool.active, ...pool.backup];
  const candidates = pool.indexOnly.flatMap(row => {
    const { topic, confidence } = row.neutral;
    const rule = limits.get(topic);
    if (!row.readable || !rule || confidence < confidenceMin) return [];
    const floor = variant === "adaptive" && confidence >= adaptiveConfidenceMin
      ? rule.adaptive : rule.standard;
    const score = Math.max(row.neutral.score, row.landscape.score);
    if (score < floor) return [];
    return [{ row, topic, score, slots: rule.slots }];
  });
  candidates.sort((a, b) => b.score - a.score || a.row.batch - b.row.batch || a.row.index - b.row.index);

  const used = new Map<string, number>();
  const rescued: T[] = [];
  for (const { row, topic, slots } of candidates) {
    const count = used.get(topic) ?? 0;
    if (count >= slots || retained.some(other => conflicts(row, other))) continue;
    rescued.push(row);
    retained.push(row);
    used.set(topic, count + 1);
  }

  // Never rerun the promotion step on these review-only candidates.
  const hashes = new Set(rescued.map(row => row.sha256));
  return {
    ...pool,
    backup: [...pool.backup, ...rescued],
    indexOnly: pool.indexOnly.filter(row => !hashes.has(row.sha256)),
    rescued,
  };
}
