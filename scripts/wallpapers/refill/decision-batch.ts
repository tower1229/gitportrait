import assert from "node:assert/strict";
import { digest } from "../release";
import { buildDecision, parseDecision } from "./decision";
import type { DecisionRow } from "./decision-pool";

const weights = [25, 20, 20, 15, 10, 10];
const score = (values: number[]) => values.reduce((sum, value, j) => sum + weights[j] * value, 0);

export function scoreMergedBatch(
  images: Buffer[],
  response: unknown,
  metadata: readonly Omit<DecisionRow, "neutral" | "landscape">[],
  requestHash: string,
): DecisionRow[] {
  const request = buildDecision(images, "merged");
  assert(digest(Buffer.from(JSON.stringify(request))) === requestHash, "合并评分请求摘要不符");
  assert(metadata.length === images.length, "需要 32 条原图信息");
  const batch = metadata[0]?.batch;
  assert(Number.isSafeInteger(batch) && batch > 0, "批号无效");
  const { neutral, landscape, topics } = parseDecision(response, "merged");
  assert(neutral && landscape, "缺少双评分");

  // The request contains rendered posters. Original photo hashes identify pool entries.
  const originals = new Set<string>();
  return topics.map(({ topic, confidence }, i) => {
    const row = metadata[i];
    assert(row?.index === i + 1 && row.batch === batch, "批号或图片位置不符");
    assert(typeof row.sha256 === "string" && /^[a-f0-9]{64}$/.test(row.sha256), "原图摘要无效");
    assert(!originals.has(row.sha256), "批内原图重复");
    originals.add(row.sha256);
    assert(typeof row.visual === "string" && /^[a-f0-9]{16}$/i.test(row.visual), "dHash 无效");
    assert(row.series === undefined || typeof row.series === "string", "系列无效");
    assert(typeof row.readable === "boolean", "可读性无效");
    return {
      ...row,
      neutral: { score: score(neutral[i]), topic, confidence },
      landscape: { score: score(landscape[i]), topic, confidence },
    };
  });
}
