/**
 * Dimension Table Data Generator
 *
 * This module generates structured data for the dimension calculation table
 * from UserData and MultiDimensionScore, reusing the SankeyCalculationEngine
 * to ensure data consistency with the Sankey chart.
 */

import type { UserData } from "@/types/core/user";
import type { MultiDimensionScore } from "@/types";
import type { DimensionType } from "@/shared/constants/dimensions";
import { DIMENSION_CONFIGS, getAllDimensionConfigs } from "@/shared/constants/dimensions";
import { SANKEY_NODE_ORDER } from "@/shared/constants/sankey-config";
import { sankeyCalculationEngine } from "./sankey-calculation-engine";
import { getMappingConfig } from "./sankey-calculation-mapping";
import type { CalculationDetail } from "./sankey-calculation-mapping";

// ============================================================================
// 类型定义
// ============================================================================

/**
 * 数据源贡献信息
 */
export interface DataSourceContribution {
  /** 数据源名称 */
  dataSource: string;
  /** 总贡献值 */
  totalContribution: number;
  /** 贡献百分比 */
  contributionPercentage: number;
  /** 计算详情列表 */
  calculationDetails: CalculationDetail[];
}

/**
 * 维度表格数据
 */
export interface DimensionTableData {
  /** 维度信息 */
  dimension: {
    /** 维度键 */
    key: DimensionType;
    /** 维度标签 */
    label: string;
    /** 维度得分 */
    score: number;
    /** 维度描述 */
    description: string;
    /** 维度主题色 */
    color: string;
  };
  /** 数据源贡献列表 */
  dataSources: DataSourceContribution[];
}

/**
 * 表格数据生成结果
 */
export interface DimensionTableDataResult {
  /** 所有维度的表格数据 */
  dimensions: DimensionTableData[];
  /** 生成时间戳 */
  generatedAt: number;
}

// ============================================================================
// 维度名称映射
// ============================================================================

/**
 * 维度键到维度显示名称的映射
 */
const DIMENSION_NAME_MAP: Record<string, string> = {
  "Code Architect": "Code Architect",
  "Community Builder": "Community Builder",
  "Open Source Pioneer": "Open Source Pioneer",
  "Innovation Explorer": "Innovation Explorer",
};

/**
 * 维度键到维度类型的映射
 */
const DIMENSION_KEY_MAP: Record<string, DimensionType> = {
  "Code Architect": "commit",
  "Community Builder": "collaboration",
  "Open Source Pioneer": "influence",
  "Innovation Explorer": "exploration",
};

// ============================================================================
// 核心函数
// ============================================================================

/**
 * 生成维度表格数据
 *
 * @param userData 用户数据
 * @param scores 多维度评分
 * @returns 表格数据结果
 */
export async function generateDimensionTableData(
  userData: UserData,
  scores: MultiDimensionScore
): Promise<DimensionTableDataResult> {
  const dimensions: DimensionTableData[] = [];
  const dimensionConfigs = getAllDimensionConfigs();

  // 遍历四个维度
  for (const dimensionConfig of dimensionConfigs) {
    const dimensionName = dimensionConfig.label;
    const dimensionKey = dimensionConfig.key;
    const dimensionScore = scores[dimensionConfig.scoreKey];

    // 获取该维度的所有数据源贡献
    const dataSources: DataSourceContribution[] = [];

    // 遍历所有数据源
    for (const dataSource of SANKEY_NODE_ORDER.LEFT_NODES) {
      // 检查该数据源是否与该维度相关
      const mappingConfig = getMappingConfig(dataSource, dimensionName);
      if (!mappingConfig) {
        continue; // 跳过不相关的数据源
      }

      // 使用计算引擎获取详细贡献信息
      const tooltipData = await sankeyCalculationEngine.calculateConnectionDetails(
        dataSource,
        dimensionName,
        userData,
        scores
      );

      if (tooltipData && tooltipData.calculationDetails.length > 0) {
        // 过滤出应该显示的计算详情（主要贡献者）
        const displayDetails = tooltipData.calculationDetails.filter(
          (detail) => detail.shouldDisplay !== false
        );

        if (displayDetails.length > 0) {
          dataSources.push({
            dataSource,
            totalContribution: tooltipData.totalContribution,
            contributionPercentage: tooltipData.contributionPercentage,
            calculationDetails: displayDetails,
          });
        }
      }
    }

    // 按贡献值降序排序
    dataSources.sort((a, b) => b.totalContribution - a.totalContribution);

    // 构建维度表格数据
    dimensions.push({
      dimension: {
        key: dimensionKey,
        label: dimensionName,
        score: dimensionScore,
        description: dimensionConfig.description,
        color: dimensionConfig.colors.primary,
      },
      dataSources,
    });
  }

  return {
    dimensions,
    generatedAt: Date.now(),
  };
}

/**
 * 同步版本的表格数据生成（使用缓存）
 * 注意：此函数假设计算引擎已经缓存了所有必要的数据
 *
 * @param userData 用户数据
 * @param scores 多维度评分
 * @returns 表格数据结果（如果缓存可用）
 */
export function generateDimensionTableDataSync(
  userData: UserData,
  scores: MultiDimensionScore
): DimensionTableDataResult | null {
  // 由于计算引擎是异步的，同步版本需要确保数据已缓存
  // 这里返回null，强制使用异步版本
  // 如果需要同步版本，需要预先调用异步版本进行缓存
  return null;
}

