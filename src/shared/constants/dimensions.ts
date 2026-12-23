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
    label: "代码架构师",
    description: "代码产出与仓库贡献",
    shortName: "提交",
    colors: {
      primary: "hsl(var(--color-info))",
      bg: "rgba(236, 96, 56,0.8)",
      bgEnd: "rgba(236, 96, 56,0.5)",
      border: "rgba(236, 96, 56,1)",
      text: "text-white/65",
      score: "text-white/80",
    },
  },
  collaboration: {
    key: "collaboration",
    scoreKey: "collaborationScore",
    label: "社区建设者",
    description:
      "通过拉取请求、议题和代码审查参与协作",
    shortName: "协作",
    colors: {
      primary: "hsl(var(--color-accent))",
      bg: "rgba(240, 196, 71,0.8)",
      bgEnd: "rgba(240, 196, 71,0.5)",
      border: "rgba(240, 196, 71,1)",
      text: "text-white/65",
      score: "text-white/80",
    },
  },
  influence: {
    key: "influence",
    scoreKey: "influenceScore",
    label: "开源先锋",
    description:
      "项目获得的关注与社区影响力",
    shortName: "影响力",
    colors: {
      primary: "hsl(var(--color-warning))",
      bg: "rgba(69, 243, 152,0.8)",
      bgEnd: "rgba(69, 243, 152,0.5)",
      border: "rgba(69, 243, 152,1)",
      text: "text-white/65",
      score: "text-white/80",
    },
  },
  exploration: {
    key: "exploration",
    scoreKey: "explorationScore",
    label: "创新探索者",
    description:
      "技术广度与持续学习能力",
    shortName: "探索",
    colors: {
      primary: "hsl(var(--color-primary))",
      bg: "rgba(73, 125, 241,0.8)",
      bgEnd: "rgba(73, 125, 241,0.5)",
      border: "rgba(73, 125, 241,1)",
      text: "text-white/65",
      score: "text-white/80",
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
