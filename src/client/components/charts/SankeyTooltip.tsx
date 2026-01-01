
import React, { useRef, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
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
  const { t } = useTranslation();
  const tooltipRef = useRef<HTMLDivElement>(null);
  const [tooltipStyle, setTooltipStyle] = useState<{
    left: number;
    top: number;
    transform: string;
  }>({
    left: position.x + 10,
    top: position.y - 10,
    transform: "translateY(-100%)",
  });
  const [arrowStyle, setArrowStyle] = useState<{
    top: string;
    bottom: string;
    transform: string;
    borderTop: string;
    borderBottom: string;
  }>({
    top: "100%",
    bottom: "auto",
    transform: "translateX(-50%)",
    borderTop: "4px solid hsl(var(--b1))",
    borderBottom: "none",
  });

  useEffect(() => {
    if (!visible || !tooltipRef.current) {
      return;
    }

    // 使用 requestAnimationFrame 确保 DOM 已完全渲染
    const updatePosition = () => {
      const tooltip = tooltipRef.current;
      if (!tooltip) {
        return;
      }

      const tooltipRect = tooltip.getBoundingClientRect();
      const viewportHeight = window.innerHeight;
      const viewportWidth = window.innerWidth;
      const minTop = 10; // 距离视口顶部的最小距离
      const minBottom = 10; // 距离视口底部的最小距离

      // 获取 tooltip 的实际尺寸
      const tooltipHeight = tooltipRect.height || 300;
      const tooltipWidth = tooltipRect.width || 300;

      // 默认位置：鼠标上方
      let top = position.y - 10;
      let transform = "translateY(-100%)";
      let arrowTop = "100%";
      let arrowBottom = "auto";
      let arrowBorderTop = "4px solid hsl(var(--b1))";
      let arrowBorderBottom = "none";

      // 检测是否会超出视口顶部
      const estimatedTop = position.y - 10 - tooltipHeight;
      if (estimatedTop < minTop) {
        // 如果会超出顶部，改为在鼠标下方显示
        top = position.y + 10;
        transform = "none";
        arrowTop = "auto";
        arrowBottom = "100%";
        arrowBorderTop = "none";
        arrowBorderBottom = "4px solid hsl(var(--b1))";

        // 检测是否会超出视口底部（当 tooltip 在下方时）
        if (top + tooltipHeight > viewportHeight - minBottom) {
          // 如果下方空间不够，尝试向上显示，但限制在视口内
          const availableSpaceAbove = position.y - minTop;
          if (availableSpaceAbove > tooltipHeight / 2) {
            // 如果上方有足够空间，向上显示
            top = position.y - 10;
            transform = "translateY(-100%)";
            arrowTop = "100%";
            arrowBottom = "auto";
            arrowBorderTop = "4px solid hsl(var(--b1))";
            arrowBorderBottom = "none";
            // 确保不会超出顶部，如果超出则固定在顶部
            const finalTop = top - tooltipHeight;
            if (finalTop < minTop) {
              top = minTop + tooltipHeight;
              transform = "none";
            }
          } else {
            // 如果上方空间不够，保持在下方但调整位置
            top = viewportHeight - tooltipHeight - minBottom;
          }
        }
      }

      // 检测是否会超出视口右侧
      let left = position.x + 10;
      if (left + tooltipWidth > viewportWidth - 10) {
        left = viewportWidth - tooltipWidth - 10;
      }

      // 检测是否会超出视口左侧
      if (left < 10) {
        left = 10;
      }

      setTooltipStyle({
        left,
        top,
        transform,
      });

      setArrowStyle({
        top: arrowTop,
        bottom: arrowBottom,
        transform: "translateX(-50%)",
        borderTop: arrowBorderTop,
        borderBottom: arrowBorderBottom,
      });
    };

    // 使用 requestAnimationFrame 确保在下一帧计算位置
    requestAnimationFrame(() => {
      requestAnimationFrame(updatePosition);
    });
  }, [visible, position.x, position.y]);

  if (!visible || !data) {
    return null;
  }

  // 翻译数据源和维度名称
  const translatedSource = t(`insights.sankey.dataSources.${data.source}`, data.source);
  const translatedTarget = t(`insights.sankey.dimensions.${data.target}`, data.target);

  // 翻译连接名称的辅助函数
  const translateConnection = (connection: string): string => {
    const [source, target] = connection.split(" → ");
    if (!source || !target) return connection;
    const translatedSourceName = t(`insights.sankey.dataSources.${source}`, source);
    const translatedTargetName = t(`insights.sankey.dimensions.${target}`, target);
    return `${translatedSourceName} → ${translatedTargetName}`;
  };

  return (
    <div
      ref={tooltipRef}
      className={`fixed z-50 pointer-events-none ${className}`}
      style={{
        left: tooltipStyle.left,
        top: tooltipStyle.top,
        transform: tooltipStyle.transform,
      }}
    >
      <div className="bg-base-100 border border-base-300 rounded-lg shadow-lg p-4 max-w-md max-w-[calc(100vw-20px)] sm:max-w-md">
        {/* Header */}
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center space-x-2">
            <div className="w-3 h-3 rounded-full bg-primary"></div>
            <span className="font-semibold text-sm text-base-content">
              {translatedSource} → {translatedTarget}
            </span>
          </div>
        </div>

        {/* 计算详情 */}
        <div className="mb-3">
          <div className="text-xs text-base-content/70 mb-2">
            {t("insights.sankey.tooltip.calculationDetails")}
          </div>
          <div className="space-y-2">
            {data.calculationDetails
              .filter((detail) => detail.shouldDisplay !== false)
              .map((detail, index) => (
                <div key={index} className="bg-base-200 rounded px-3 py-2">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-medium text-base-content">
                      {t(detail.description, detail.description)}
                    </span>
                    <div className="flex items-center space-x-1">
                      {detail.isPrimary && (
                        <span className="text-xs bg-primary/20 text-primary px-2 py-0.5 rounded">
                          {t("insights.sankey.tooltip.primary")}
                        </span>
                      )}
                      {detail.sharedWith &&
                        detail.sharedWith.length > 0 &&
                        detail.isPrimaryContributor && (
                          <span className="text-xs bg-info/20 text-info px-2 py-0.5 rounded">
                            {t("insights.sankey.tooltip.shared")}
                          </span>
                        )}
                    </div>
                  </div>

                  <div className="flex justify-between items-center">
                    <span className="text-xs text-base-content/70">
                      {detail.formula}
                    </span>
                    <span className="font-mono text-sm text-success">
                      = {detail.contribution.toFixed(1)} {t("insights.sankey.tooltip.points")}
                    </span>
                  </div>
                  {detail.sharedWith &&
                    detail.sharedWith.length > 0 &&
                    detail.isPrimaryContributor && (
                      <div className="text-xs text-warning mt-1">
                        {t("insights.sankey.tooltip.sharedWith")}{" "}
                        {detail.sharedWith
                          .slice(1)
                          .map(translateConnection)
                          .join(", ")}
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
                      {t(detail.description, detail.description)}
                    </span>
                    <span className="text-xs bg-warning/20 text-warning px-2 py-0.5 rounded">
                      {t("insights.sankey.tooltip.shared")}
                    </span>
                  </div>
                  <div className="text-xs text-warning">
                    {t("insights.sankey.tooltip.sharedWith")}{" "}
                    {detail.sharedWith
                      ?.map(translateConnection)
                      .join(", ") || ""}
                  </div>
                  <div className="text-xs text-base-content/50 mt-1">
                    {t("insights.sankey.tooltip.alreadyCounted")}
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
                {t("insights.sankey.tooltip.totalContribution")}
              </span>
              <span className="font-semibold text-sm text-accent">
                {data.totalContribution.toFixed(1)} {t("insights.sankey.tooltip.points")}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-xs text-base-content/70">
                {t("insights.sankey.tooltip.dimensionTotal")}
              </span>
              <span className="font-semibold text-sm text-primary">
                {data.dimensionTotal.toFixed(1)} {t("insights.sankey.tooltip.points")}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-xs text-base-content/70">
                {t("insights.sankey.tooltip.contributionPercentage")}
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
        className="absolute w-0 h-0 border-l-4 border-r-4 border-transparent"
        style={{
          left: "50%",
          top: arrowStyle.top,
          bottom: arrowStyle.bottom,
          transform: arrowStyle.transform,
          borderTop: arrowStyle.borderTop,
          borderBottom: arrowStyle.borderBottom,
        }}
      />
    </div>
  );
}

export default SankeyTooltip;
