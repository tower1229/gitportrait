/**
 * Dimension Calculation Table Component
 *
 * Displays the calculation process of four dimensions in a table format,
 * optimized for mobile devices. Each dimension is shown as a card with
 * expandable/collapsible calculation details.
 */

import { useState, useEffect } from "react";
import type { UserData } from "@/types/core/user";
import type { MultiDimensionScore } from "@/types";
import {
  generateDimensionTableData,
  type DimensionTableData,
} from "@/lib/utils/dimension-table-generator";
import { DIMENSION_CONFIGS } from "@/shared/constants/dimensions";
import { ChevronDown, ChevronUp } from "lucide-react";

// ============================================================================
// 类型定义
// ============================================================================

interface DimensionCalculationTableProps {
  /** 用户数据 */
  userData: UserData;
  /** 多维度评分 */
  scores: MultiDimensionScore;
  /** 自定义类名 */
  className?: string;
}

// ============================================================================
// 子组件
// ============================================================================

/**
 * 单个维度卡片
 */
function DimensionCard({
  dimensionData,
  isExpanded,
  onToggle,
}: {
  dimensionData: DimensionTableData;
  isExpanded: boolean;
  onToggle: () => void;
}) {
  const { dimension, dataSources } = dimensionData;
  const dimensionConfig = DIMENSION_CONFIGS[dimension.key];

  return (
    <div
      className="card bg-base-200 shadow-lg mb-4"
      style={{
        borderLeft: `4px solid ${dimension.color}`,
      }}
    >
      {/* 维度头部 */}
      <div className="card-body p-4">
        <div className="flex items-center justify-between mb-2">
          <div className="flex-1">
            <h3 className="text-lg font-bold mb-1">{dimension.label}</h3>
            <p className="text-sm text-base-content/70 mb-2">{dimension.description}</p>
          </div>
          <div className="text-right ml-4">
            <div
              className="text-3xl font-bold"
              style={{ color: dimension.color }}
            >
              {dimension.score.toFixed(1)}
            </div>
            <div className="text-xs text-base-content/60">Score</div>
          </div>
        </div>

        {/* 数据源列表 */}
        {dataSources.length > 0 ? (
          <div className="space-y-2 mt-4">
            {dataSources.map((dataSource, index) => (
              <DataSourceRow
                key={`${dataSource.dataSource}-${index}`}
                dataSource={dataSource}
                dimensionColor={dimension.color}
              />
            ))}
          </div>
        ) : (
          <div className="text-sm text-base-content/50 mt-2">
            No data sources available
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * 数据源行
 */
function DataSourceRow({
  dataSource,
  dimensionColor,
}: {
  dataSource: {
    dataSource: string;
    totalContribution: number;
    contributionPercentage: number;
    calculationDetails: Array<{
      functionName: string;
      description: string;
      weight: number;
      contribution: number;
      formula: string;
      isPrimary: boolean;
    }>;
  };
  dimensionColor: string;
}) {
  const [isExpanded, setIsExpanded] = useState(false);

  return (
    <div className="border border-base-300 rounded-lg overflow-hidden">
      {/* 数据源头部 - 可点击 */}
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full flex items-center justify-between p-3 hover:bg-base-300 transition-colors"
        style={{ minHeight: "44px" }}
      >
        <div className="flex-1 text-left">
          <div className="font-medium text-base">{dataSource.dataSource}</div>
          <div className="text-xs text-base-content/60 mt-1">
            Contribution: {dataSource.totalContribution.toFixed(2)} (
            {dataSource.contributionPercentage.toFixed(1)}%)
          </div>
        </div>
        <div className="ml-2">
          {isExpanded ? (
            <ChevronUp className="w-5 h-5 text-base-content/60" />
          ) : (
            <ChevronDown className="w-5 h-5 text-base-content/60" />
          )}
        </div>
      </button>

      {/* 计算详情 - 可展开 */}
      {isExpanded && (
        <div className="border-t border-base-300 bg-base-100 p-3">
          <div className="text-xs font-semibold text-base-content/70 mb-2">
            Calculation Details:
          </div>
          <div className="space-y-2">
            {dataSource.calculationDetails.map((detail, idx) => (
              <CalculationDetailRow
                key={`${detail.functionName}-${idx}`}
                detail={detail}
                dimensionColor={dimensionColor}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * 计算详情行
 */
function CalculationDetailRow({
  detail,
  dimensionColor,
}: {
  detail: {
    functionName: string;
    description: string;
    weight: number;
    contribution: number;
    formula: string;
    isPrimary: boolean;
  };
  dimensionColor: string;
}) {
  // 计算子得分（contribution / weight）
  const subScore = detail.weight > 0 ? detail.contribution / detail.weight : 0;

  return (
    <div
      className="text-sm p-2 rounded border border-base-300 bg-base-200"
      style={{
        borderLeft: detail.isPrimary ? `3px solid ${dimensionColor}` : undefined,
      }}
    >
      <div className="flex items-start justify-between mb-1">
        <div className="flex-1">
          <div className="font-medium text-xs">{detail.description}</div>
          <div className="text-xs text-base-content/60 mt-1 font-mono">
            {detail.functionName}
          </div>
        </div>
        {detail.isPrimary && (
          <span className="text-xs px-2 py-1 rounded bg-primary/20 text-primary ml-2">
            Primary
          </span>
        )}
      </div>
      <div className="mt-2 text-xs space-y-1">
        <div className="flex justify-between">
          <span className="text-base-content/70">Sub Score:</span>
          <span className="font-mono">{subScore.toFixed(2)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-base-content/70">Weight:</span>
          <span className="font-mono">{(detail.weight * 100).toFixed(1)}%</span>
        </div>
        <div className="flex justify-between font-medium">
          <span>Contribution:</span>
          <span style={{ color: dimensionColor }}>
            {detail.contribution.toFixed(2)}
          </span>
        </div>
        <div className="text-xs text-base-content/50 mt-1 font-mono">
          {detail.formula}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 主组件
// ============================================================================

/**
 * 维度计算表格组件
 */
export function DimensionCalculationTable({
  userData,
  scores,
  className = "",
}: DimensionCalculationTableProps) {
  const [tableData, setTableData] = useState<DimensionTableData[] | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // 生成表格数据
  useEffect(() => {
    async function loadTableData() {
      try {
        setIsLoading(true);
        setError(null);
        const result = await generateDimensionTableData(userData, scores);
        setTableData(result.dimensions);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to generate table data");
        console.error("Error generating dimension table data:", err);
      } finally {
        setIsLoading(false);
      }
    }

    loadTableData();
  }, [userData, scores]);

  // 加载状态
  if (isLoading) {
    return (
      <div className={`w-full ${className}`}>
        <div className="flex flex-col items-center justify-center py-12">
          <div className="loading loading-spinner loading-lg text-primary"></div>
          <div className="mt-4 text-sm text-base-content/60">Generating calculation data...</div>
        </div>
      </div>
    );
  }

  // 错误状态
  if (error) {
    return (
      <div className={`w-full ${className}`}>
        <div className="alert alert-error">
          <span>Error: {error}</span>
        </div>
      </div>
    );
  }

  // 无数据状态
  if (!tableData || tableData.length === 0) {
    return (
      <div className={`w-full ${className}`}>
        <div className="text-center py-12 text-base-content/60">
          No dimension data available
        </div>
      </div>
    );
  }

  return (
    <div className={`w-full max-w-4xl mx-auto ${className}`}>
      <div className="mb-6 text-center">
        <h2 className="text-2xl font-bold mb-2">Dimension Calculation</h2>
        <p className="text-sm text-base-content/70">
          Detailed breakdown of how each dimension is calculated
        </p>
      </div>

      <div className="space-y-4">
        {tableData.map((dimensionData) => (
          <DimensionCard
            key={dimensionData.dimension.key}
            dimensionData={dimensionData}
            isExpanded={false}
            onToggle={() => {}}
          />
        ))}
      </div>
    </div>
  );
}

