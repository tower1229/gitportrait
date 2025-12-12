
import React from "react";
import type { EnhancedTooltipData } from "@/lib/utils/sankey-calculation-mapping";

export interface SankeyTooltipProps {
  data: EnhancedTooltipData;
  position: { x: number; y: number };
  visible: boolean;
  className?: string;
}

export function SankeyTooltip({
  data,
  position,
  visible,
  className = "",
}: SankeyTooltipProps) {
  if (!visible || !data) {
    return null;
  }

  return (
    <div
      className={`fixed z-50 pointer-events-none ${className}`}
      style={{
        left: position.x + 10,
        top: position.y - 10,
        transform: "translateY(-100%)",
      }}
    >
      <div className="bg-base-100 border border-base-300 rounded-lg shadow-lg p-4 max-w-md">
        {/* Header */}
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center space-x-2">
            <div className="w-3 h-3 rounded-full bg-primary"></div>
            <span className="font-semibold text-sm text-base-content">
              {data.source} → {data.target}
            </span>
          </div>
        </div>

        {/* 计算详情 */}
        <div className="mb-3">
          <div className="text-xs text-base-content/70 mb-2">
            Calculation Details:
          </div>
          <div className="space-y-2">
            {data.calculationDetails
              .filter((detail) => detail.shouldDisplay !== false)
              .map((detail, index) => (
                <div key={index} className="bg-base-200 rounded px-3 py-2">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-medium text-base-content">
                      {detail.description}
                    </span>
                    <div className="flex items-center space-x-1">
                      {detail.isPrimary && (
                        <span className="text-xs bg-primary/20 text-primary px-2 py-0.5 rounded">
                          Primary
                        </span>
                      )}
                      {detail.sharedWith &&
                        detail.sharedWith.length > 0 &&
                        detail.isPrimaryContributor && (
                          <span className="text-xs bg-info/20 text-info px-2 py-0.5 rounded">
                            Shared
                          </span>
                        )}
                    </div>
                  </div>

                  <div className="flex justify-between items-center">
                    <span className="text-xs text-base-content/70">
                      {detail.formula}
                    </span>
                    <span className="font-mono text-sm text-success">
                      = {detail.contribution.toFixed(1)} points
                    </span>
                  </div>
                  {detail.sharedWith &&
                    detail.sharedWith.length > 0 &&
                    detail.isPrimaryContributor && (
                      <div className="text-xs text-warning mt-1">
                        Shared with: {detail.sharedWith.slice(1).join(", ")}
                      </div>
                    )}
                </div>
              ))}

            {/* 显示共享公式信息（对于非主要贡献者） */}
            {data.calculationDetails
              .filter(
                (detail) =>
                  detail.sharedWith &&
                  detail.sharedWith.length > 0 &&
                  !detail.isPrimaryContributor
              )
              .map((detail, index) => (
                <div
                  key={`shared-${index}`}
                  className="bg-base-200/50 rounded px-3 py-2 border-l-4 border-warning"
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-medium text-base-content/70">
                      {detail.description}
                    </span>
                    <span className="text-xs bg-warning/20 text-warning px-2 py-0.5 rounded">
                      Shared
                    </span>
                  </div>
                  <div className="text-xs text-warning">
                    Shared with: {detail.sharedWith?.join(", ") || ""}
                  </div>
                  <div className="text-xs text-base-content/50 mt-1">
                    Score already counted in primary connection
                  </div>
                </div>
              ))}
          </div>
        </div>

        {/* 总计信息 */}
        <div className="mt-3 pt-2 border-t border-base-300">
          <div className="space-y-1">
            <div className="flex justify-between items-center">
              <span className="text-xs text-base-content/70">
                Total Contribution:
              </span>
              <span className="font-semibold text-sm text-accent">
                {data.totalContribution.toFixed(1)} points
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-xs text-base-content/70">
                Dimension Total:
              </span>
              <span className="font-semibold text-sm text-primary">
                {data.dimensionTotal.toFixed(1)} points
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-xs text-base-content/70">
                Contribution %:
              </span>
              <span className="font-semibold text-sm text-info">
                {data.contributionPercentage.toFixed(1)}%
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Arrow pointing to the link */}
      <div
        className="absolute w-0 h-0 border-l-4 border-r-4 border-t-4 border-transparent border-t-base-100"
        style={{
          left: "50%",
          top: "100%",
          transform: "translateX(-50%)",
        }}
      />
    </div>
  );
}

export default SankeyTooltip;
