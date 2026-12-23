import { decisionPoolPolicy, selectDecisionPool, type DecisionRow } from "./decision-pool";

const reserveMin = 75;
const promotionLimit = 2;

function bestScore(row: DecisionRow) {
  return Math.max(row.neutral.score, row.landscape.score);
}

// Match the joint pass in decision-pool, including its exact series comparison.
function conflicts(a: DecisionRow, b: DecisionRow) {
  if (a.sha256 === b.sha256 || (a.series && a.series === b.series)) return true;
  let bits = BigInt("0x" + a.visual) ^ BigInt("0x" + b.visual);
  for (let count = 0; bits; count++) {
    if (count >= decisionPoolPolicy.distanceMax) return false;
    bits &= bits - 1n;
  }
  return true;
}

export function selectDecisionReserve<T extends DecisionRow>(rows: readonly T[]) {
  const { active, backup, indexOnly } = selectDecisionPool(rows);
  const retained = [...active, ...backup];
  const candidates = indexOnly
    .filter(row => row.readable && bestScore(row) >= reserveMin &&
      bestScore(row) < decisionPoolPolicy.backupMin)
    .sort((a, b) => bestScore(b) - bestScore(a) || a.batch - b.batch || a.index - b.index);
  for (const row of candidates) {
    if (retained.some(other => conflicts(row, other))) continue;
    backup.push(row);
    retained.push(row);
  }

  // The top-up counts neutral labels regardless of confidence or scoring pass.
  const covered = new Set(active.map(row => row.neutral.topic).filter(topic => topic !== "其他"));
  const promoted: T[] = [];
  for (const row of backup) {
    if (covered.size >= decisionPoolPolicy.topicLimit || promoted.length >= promotionLimit) break;
    const topic = row.neutral.topic;
    if (topic === "其他" || covered.has(topic)) continue;
    promoted.push(row);
    covered.add(topic);
  }

  const hashes = new Set(retained.map(row => row.sha256));
  return {
    active: [...active, ...promoted],
    backup: backup.filter(row => !promoted.includes(row)),
    indexOnly: indexOnly.filter(row => !hashes.has(row.sha256)),
    promoted,
  };
}
