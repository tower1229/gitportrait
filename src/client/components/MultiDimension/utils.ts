import { DimensionScores } from '@/types';
import { getAllDimensionConfigs } from "@/constants";

// Get best dimension
export function getBestDimension(scores: DimensionScores): string {
  const dimensions = getAllDimensionConfigs().map((config) => ({
    key: config.key,
    name: config.label,
    value: scores[config.scoreKey],
  }));

  const best = dimensions.reduce((prev, current) =>
    current.value > prev.value ? current : prev
  );

  return best.name;
}

export { formatCompactNumber as formatNumber } from "@/shared/utils/format-compact-number";
