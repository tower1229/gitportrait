/**
 * 维度类型定义
 */
export type DimensionType =
  | "commit"
  | "collaboration"
  | "influence"
  | "exploration";

/**
 * 维度键值映射
 */
export type DimensionKey =
  | "commitScore"
  | "collaborationScore"
  | "influenceScore"
  | "explorationScore";

/**
 * 维度配置接口
 */
interface DimensionConfig {
  key: DimensionType;
  scoreKey: DimensionKey;
  label: string;
  description: string;
  shortName: string;
  colors: {
    primary: string;
    bg: string;
    bgEnd: string;
    border: string;
    text: string;
    score: string;
  };
}

/**
 * 统一的维度配置
 */
export const DIMENSION_CONFIGS: Record<DimensionType, DimensionConfig> = {
  commit: {
    key: "commit",
    scoreKey: "commitScore",
    label: "Code Architect",
    description: "Master of code creation and repository contributions",
    shortName: "CA",
    colors: {
      primary: "hsl(var(--color-info))",
      bg: "rgba(236, 96, 56,0.8)",
      bgEnd: "rgba(236, 96, 56,0.5)",
      border: "rgba(236, 96, 56,1)",
      text: "text-info-content/80",
      score: "text-info-content",
    },
  },
  collaboration: {
    key: "collaboration",
    scoreKey: "collaborationScore",
    label: "Community Builder",
    description:
      "Expert in fostering collaboration through Pull Requests, Issues, and code reviews",
    shortName: "CB",
    colors: {
      primary: "hsl(var(--color-accent))",
      bg: "rgba(240, 196, 71,0.8)",
      bgEnd: "rgba(240, 196, 71,0.5)",
      border: "rgba(240, 196, 71,1)",
      text: "text-accent-content/80",
      score: "text-accent-content",
    },
  },
  influence: {
    key: "influence",
    scoreKey: "influenceScore",
    label: "Open Source Pioneer",
    description:
      "Leader in creating impactful projects that inspire and engage the community",
    shortName: "OSP",
    colors: {
      primary: "hsl(var(--color-warning))",
      bg: "rgba(69, 243, 152,0.8)",
      bgEnd: "rgba(69, 243, 152,0.5)",
      border: "rgba(69, 243, 152,1)",
      text: "text-primary-content/80",
      score: "text-primary-content",
    },
  },
  exploration: {
    key: "exploration",
    scoreKey: "explorationScore",
    label: "Innovation Explorer",
    description:
      "Adventurer in diverse technologies and cutting-edge development practices",
    shortName: "IE",
    colors: {
      primary: "hsl(var(--color-primary))",
      bg: "rgba(73, 125, 241,0.8)",
      bgEnd: "rgba(73, 125, 241,0.5)",
      border: "rgba(73, 125, 241,1)",
      text: "text-primary-content/80",
      score: "text-primary-content",
    },
  },
} as const;

/**
 * 获取所有维度配置
 */
export function getAllDimensionConfigs(): DimensionConfig[] {
  return Object.values(DIMENSION_CONFIGS);
}

/**
 * 获取指定维度的配置
 */
export function getDimensionConfig(dimension: DimensionType): DimensionConfig {
  return DIMENSION_CONFIGS[dimension];
}

/**
 * 获取维度标签
 */
export function getDimensionLabel(dimension: DimensionType): string {
  return DIMENSION_CONFIGS[dimension].label;
}

/**
 * 获取维度描述
 */
export function getDimensionDescription(dimension: DimensionType): string {
  return DIMENSION_CONFIGS[dimension].description;
}

/**
 * 获取维度颜色配置
 */
export function getDimensionColors(dimension: DimensionType) {
  return DIMENSION_CONFIGS[dimension].colors;
}
