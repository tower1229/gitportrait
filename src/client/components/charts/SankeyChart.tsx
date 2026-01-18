
import React, { useEffect, useRef, useState, useMemo } from "react";
import * as d3 from "d3";
import { sankey, sankeyLinkHorizontal, sankeyCenter } from "d3-sankey";
import { SankeyTooltip } from "./SankeyTooltip";
import { sankeyCalculationEngine } from "@/lib/utils/sankey-calculation-engine";
import {
  SANKEY_LAYOUT_CONFIG,
  SANKEY_NODE_ORDER,
} from "@/constants/sankey-config";
import type { EnhancedTooltipData } from "@/constants/sankey-config";
import type { UserData } from "@/types/core/user";
import type { MultiDimensionScore } from "@/types";

// 定义桑基图数据类型
export interface SankeyData {
  source: string;
  target: string;
  value: number;
}

// 定义节点配置类型
export interface SankeyNodeConfig {
  name: string;
  color: string;
  position?: "left" | "center" | "right"; // 用于确定标签位置
  score?: number; // 用于右侧节点显示得分
}

// 定义桑基图配置类型
export interface SankeyConfig {
  nodeWidth?: number;
  nodePadding?: number;
  minLinkWidth?: number;
  width?: number;
  height?: number;
  leftMargin?: number;
  rightMargin?: number;
  topMargin?: number;
  bottomMargin?: number;
}

// 数据验证结果类型
interface ValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
  processedData?: {
    data: SankeyData[];
    nodeConfigs: SankeyNodeConfig[];
  };
}

// 定义内部使用的节点和连接类型
interface SankeyNodeData {
  name: string;
  color?: string;
}

interface SankeyLinkData {
  source: number;
  target: number;
  value: number;
}

// D3 Sankey 计算后的节点类型
interface ComputedSankeyNode extends SankeyNodeData {
  index?: number;
  x0?: number;
  x1?: number;
  y0?: number;
  y1?: number;
  value?: number;
}

// D3 Sankey 计算后的连接类型
interface ComputedSankeyLink {
  source: ComputedSankeyNode;
  target: ComputedSankeyNode;
  value: number;
  width?: number;
}

// 错误信息类型
interface ErrorInfo {
  data: SankeyData[];
  nodeConfigs: SankeyNodeConfig[];
  config: SankeyConfig;
}

// 类型守卫函数
function isSankeyData(data: unknown): data is SankeyData {
  return (
    typeof data === "object" &&
    data !== null &&
    "source" in data &&
    "target" in data &&
    "value" in data &&
    typeof (data as SankeyData).source === "string" &&
    typeof (data as SankeyData).target === "string" &&
    typeof (data as SankeyData).value === "number"
  );
}

/**
 * 从节点名称中提取数据源信息
 * 例如: "1,234 Commits" -> "Commits"
 */
function extractDataSourceFromNodeName(nodeName: string): string | null {
  // 定义数据源映射
  const dataSourceMap: Record<string, string> = {
    Commits: "Commits",
    Repos: "Contributed Repos",
    PRs: "Pull Requests",
    Reviews: "Reviews",
    Issues: "Issues",
    Stars: "Total Stars",
    Forks: "Total Forks",
    Followers: "Followers",
    Following: "Following",
    "Public Repos": "Public Repos",
    Languages: "Language Diversity",
    Years: "Account Age",
  };

  // 尝试匹配节点名称
  for (const [key, value] of Object.entries(dataSourceMap)) {
    if (nodeName.includes(key)) {
      return value;
    }
  }

  return null;
}

// 默认配置
const defaultConfig: Required<SankeyConfig> = {
  nodeWidth: SANKEY_LAYOUT_CONFIG.NODE_WIDTH,
  nodePadding: SANKEY_LAYOUT_CONFIG.NODE_PADDING,
  minLinkWidth: SANKEY_LAYOUT_CONFIG.MIN_LINK_WIDTH,
  width: SANKEY_LAYOUT_CONFIG.DEFAULT_WIDTH,
  height: SANKEY_LAYOUT_CONFIG.DEFAULT_HEIGHT,
  leftMargin: SANKEY_LAYOUT_CONFIG.LEFT_MARGIN,
  rightMargin: SANKEY_LAYOUT_CONFIG.RIGHT_MARGIN,
  topMargin: SANKEY_LAYOUT_CONFIG.TOP_MARGIN,
  bottomMargin: SANKEY_LAYOUT_CONFIG.BOTTOM_MARGIN,
};

// 数据验证函数
function validateSankeyData(
  data: SankeyData[],
  nodeConfigs: SankeyNodeConfig[]
): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  // 验证数据基本结构
  if (!data || data.length === 0) {
    errors.push("桑基图数据不能为空");
    return { isValid: false, errors, warnings };
  }

  if (!nodeConfigs || nodeConfigs.length === 0) {
    errors.push("节点配置不能为空");
    return { isValid: false, errors, warnings };
  }

  // 验证每个连接的数据质量
  const processedData: SankeyData[] = [];

  data.forEach((link, index) => {
    // 使用类型守卫验证数据结构
    if (!isSankeyData(link)) {
      errors.push(`第${index + 1}个连接：数据结构不正确`);
      return;
    }

    // 验证source和target
    if (!link.source || link.source.trim() === "") {
      errors.push(`第${index + 1}个连接：source不能为空`);
      return;
    }
    if (!link.target || link.target.trim() === "") {
      errors.push(`第${index + 1}个连接：target不能为空`);
      return;
    }

    // 验证自环连接
    if (link.source.trim() === link.target.trim()) {
      warnings.push(`第${index + 1}个连接：检测到自环连接 (${link.source})`);
    }

    // 验证数值
    if (link.value <= 0) {
      errors.push(
        `第${index + 1}个连接：value必须是正数，当前值: ${link.value}`
      );
      return;
    }
    if (link.value < 0.001) {
      warnings.push(
        `第${index + 1}个连接：数值过小 (${link.value})，可能无法清晰显示`
      );
    }

    // 处理后的数据
    processedData.push({
      source: link.source.trim(),
      target: link.target.trim(),
      value: link.value,
    });
  });

  if (errors.length > 0) {
    return { isValid: false, errors, warnings };
  }

  // 检查重复连接
  const linkKeys = new Set<string>();
  processedData.forEach((link, index) => {
    const key = `${link.source}->${link.target}`;
    if (linkKeys.has(key)) {
      warnings.push(`发现重复连接：${key}`);
    }
    linkKeys.add(key);
  });

  // 验证节点配置完整性
  const allNodes = new Set<string>();
  processedData.forEach((link) => {
    allNodes.add(link.source);
    allNodes.add(link.target);
  });

  const configuredNodes = new Set(nodeConfigs.map((n) => n.name));
  const missingConfigs: string[] = [];

  allNodes.forEach((node) => {
    if (!configuredNodes.has(node)) {
      missingConfigs.push(node);
    }
  });

  // 为缺失的节点添加默认配置
  const processedNodeConfigs = [...nodeConfigs];
  if (missingConfigs.length > 0) {
    warnings.push(
      `以下节点缺少配置，将使用默认样式：${missingConfigs.join(", ")}`
    );

    missingConfigs.forEach((nodeName) => {
      processedNodeConfigs.push({
        name: nodeName,
        color: "#8884d8", // 默认颜色
        position: "center",
      });
    });
  }

  return {
    isValid: true,
    errors,
    warnings,
    processedData: {
      data: processedData,
      nodeConfigs: processedNodeConfigs,
    },
  };
}

export interface SankeyChartProps {
  /** 桑基图数据 */
  data: SankeyData[];
  /** 节点配置 */
  nodeConfigs: SankeyNodeConfig[];
  /** 桑基图配置 */
  config?: SankeyConfig;
  /** CSS类名 */
  className?: string;
  /** 错误处理回调 */
  onError?: (error: Error, errorInfo: ErrorInfo) => void;
  /** 用户数据，用于生成tooltip */
  userData?: Record<string, number>;
  /** 完整的用户数据，用于增强的tooltip计算 */
  fullUserData?: UserData;
  /** 多维度评分数据，用于增强的tooltip计算 */
  scores?: MultiDimensionScore;
  /** 是否显示tooltip */
  showTooltip?: boolean;
}

export const SankeyChart = React.memo(function SankeyChart({
  data,
  nodeConfigs,
  config = {},
  className,
  onError,
  userData = {},
  fullUserData,
  scores,
  showTooltip = true,
}: SankeyChartProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const renderCountRef = useRef(0);

  // Tooltip state
  const [tooltipData, setTooltipData] = useState<EnhancedTooltipData | null>(
    null
  );
  const [tooltipPosition, setTooltipPosition] = useState({ x: 0, y: 0 });
  const [tooltipVisible, setTooltipVisible] = useState(false);

  // 数据验证
  const validation = useMemo(
    () => validateSankeyData(data, nodeConfigs),
    [data, nodeConfigs]
  );

  // 如果验证失败，在控制台输出错误信息并返回空
  // 使用验证后的处理数据
  const { data: processedData, nodeConfigs: processedNodeConfigs } = useMemo(
    () => validation.processedData || { data: [], nodeConfigs: [] },
    [validation.processedData]
  );

  // 稳定化配置对象，避免不必要的重新渲染
  const stableConfig = useMemo(
    () => config,
    [
      config,
      config?.width,
      config?.height,
      config?.nodeWidth,
      config?.nodePadding,
      config?.minLinkWidth,
      config?.leftMargin,
      config?.rightMargin,
      config?.topMargin,
      config?.bottomMargin,
    ]
  );

  // 稳定化 userData，避免不必要的重新渲染
  const stableUserData = useMemo(
    () => userData,
    [
      userData,
      // 只依赖 userData 的实际内容，而不是引用
      ...Object.keys(userData).sort(),
      ...Object.values(userData).sort(),
    ]
  );

  useEffect(() => {
    // 增加渲染计数
    renderCountRef.current += 1;

    // 如果数据验证失败，不执行渲染
    if (!validation.isValid) {
      console.error("SankeyChart数据验证失败:", validation.errors);
      if (validation.warnings.length > 0) {
        console.warn("SankeyChart警告:", validation.warnings);
      }
      return;
    }

    // 在开发模式下输出警告信息
    if (
      validation.warnings.length > 0 &&
      import.meta.env.DEV
    ) {
      console.warn("SankeyChart警告:", validation.warnings);
    }
    if (!svgRef.current) return;

    try {
      const svg = d3.select(svgRef.current);
      svg.selectAll("*").remove();

      // 合并配置
      const finalConfig = { ...defaultConfig, ...stableConfig };
      const {
        width,
        height,
        leftMargin,
        rightMargin,
        topMargin,
        bottomMargin,
      } = finalConfig;

      // 计算缩放比例（基于默认宽度 1100px）
      const scaleFactor = Math.min(width / 1100, 1.2); // 最大放大 1.2 倍
      const fontSizeScale = Math.max(scaleFactor, 0.6); // 最小缩小到 0.6 倍

      svg.attr("width", width).attr("height", height);

      // 创建节点颜色映射
      const nodeColors = processedNodeConfigs.reduce((acc, node) => {
        acc[node.name] = node.color;
        return acc;
      }, {} as Record<string, string>);

      // 创建节点位置映射
      const nodePositions = processedNodeConfigs.reduce((acc, node) => {
        acc[node.name] = node.position || "center";
        return acc;
      }, {} as Record<string, "left" | "center" | "right">);

      // 创建节点得分映射
      const nodeScores = processedNodeConfigs.reduce((acc, node) => {
        acc[node.name] = node.score;
        return acc;
      }, {} as Record<string, number | undefined>);

      // 创建桑基图生成器
      // 使用 sankeyCenter 对齐方式，确保中间列节点按 nodeSort 顺序均匀分布
      // 而不是根据连接线位置自动调整（默认的 sankeyJustify 行为）
      const sankeyGenerator = sankey<SankeyNodeData, SankeyLinkData>()
        .nodeWidth(finalConfig.nodeWidth)
        .nodePadding(finalConfig.nodePadding)
        .nodeAlign(sankeyCenter)
        .extent([
          [leftMargin, topMargin],
          [width - rightMargin, height - bottomMargin],
        ])
        .nodeSort((a, b) => {
          // 使用配置中的节点排序
          const leftNodeOrder = SANKEY_NODE_ORDER.LEFT_NODES;
          const engineOrder = SANKEY_NODE_ORDER.ENGINE_NODES;
          const rightNodeOrder = SANKEY_NODE_ORDER.RIGHT_NODES;

          // 获取节点的基础名称（去掉数值部分）
          const getBaseName = (nodeName: string) => {
            if (nodeName.includes("Commits")) return "Commits";
            if (nodeName.includes("PRs")) return "Pull Requests";
            if (nodeName.includes("Reviews")) return "Reviews";
            if (nodeName.includes("Repos") && !nodeName.includes("Public"))
              return "Contributed Repos";
            if (nodeName.includes("Issues")) return "Issues";
            if (nodeName.includes("Stars")) return "Total Stars";
            if (nodeName.includes("Forks")) return "Total Forks";
            if (nodeName.includes("Followers")) return "Followers";
            if (nodeName.includes("Following")) return "Following";
            if (nodeName.includes("Public Repos")) return "Public Repos";
            if (nodeName.includes("Languages")) return "Language Diversity";
            if (nodeName.includes("Account Age")) return "Account Age";
            if (nodeName.includes("Quantity Analysis"))
              return "Quantity Analysis";
            if (nodeName.includes("Importance Analysis"))
              return "Importance Analysis";
            if (nodeName.includes("Quality Analysis"))
              return "Quality Analysis";
            if (nodeName.includes("Sustainability Analysis"))
              return "Sustainability Analysis";
            if (nodeName.includes("Code Architect")) return "Code Architect";
            if (nodeName.includes("Community Builder"))
              return "Community Builder";
            if (nodeName.includes("Open Source Pioneer"))
              return "Open Source Pioneer";
            if (nodeName.includes("Innovation Explorer"))
              return "Innovation Explorer";
            return nodeName;
          };

          const aBaseName = getBaseName(a.name);
          const bBaseName = getBaseName(b.name);

          // 左侧节点排序
          const aLeftIndex = leftNodeOrder.indexOf(aBaseName as any);
          const bLeftIndex = leftNodeOrder.indexOf(bBaseName as any);
          if (aLeftIndex !== -1 && bLeftIndex !== -1) {
            return aLeftIndex - bLeftIndex;
          }
          if (aLeftIndex !== -1) return -1;
          if (bLeftIndex !== -1) return 1;

          // 引擎节点排序
          const aEngineIndex = engineOrder.indexOf(aBaseName as any);
          const bEngineIndex = engineOrder.indexOf(bBaseName as any);
          if (aEngineIndex !== -1 && bEngineIndex !== -1) {
            return aEngineIndex - bEngineIndex;
          }
          if (aEngineIndex !== -1) return -1;
          if (bEngineIndex !== -1) return 1;

          // 右侧节点排序
          const aRightIndex = rightNodeOrder.indexOf(aBaseName as any);
          const bRightIndex = rightNodeOrder.indexOf(bBaseName as any);
          if (aRightIndex !== -1 && bRightIndex !== -1) {
            return aRightIndex - bRightIndex;
          }
          if (aRightIndex !== -1) return -1;
          if (bRightIndex !== -1) return 1;

          // 默认按名称排序
          return a.name.localeCompare(b.name);
        });

      // 准备数据
      const nodes: SankeyNodeData[] = processedData.reduce((acc, d) => {
        if (!acc.find((n) => n.name === d.source)) {
          acc.push({ name: d.source });
        }
        if (!acc.find((n) => n.name === d.target)) {
          acc.push({ name: d.target });
        }
        return acc;
      }, [] as SankeyNodeData[]);

      // 将字符串引用转换为节点索引引用
      const links = processedData.map((d) => {
        const sourceIndex = nodes.findIndex((n) => n.name === d.source);
        const targetIndex = nodes.findIndex((n) => n.name === d.target);
        return {
          source: sourceIndex,
          target: targetIndex,
          value: d.value,
        };
      });

      // 验证所有链接的索引都有效
      const invalidLinks = links.filter(
        (link) =>
          link.source < 0 ||
          link.source >= nodes.length ||
          link.target < 0 ||
          link.target >= nodes.length
      );

      if (invalidLinks.length > 0) {
        throw new Error(`发现无效的连接索引: ${JSON.stringify(invalidLinks)}`);
      }

      // 创建图形对象并应用桑基图布局
      const graphData = {
        nodes: nodes.slice(), // 使用slice()创建副本
        links: links.slice(), // 使用slice()创建副本
      };

      const graph = sankeyGenerator(graphData);

      if (!graph.nodes || !graph.links) {
        throw new Error("桑基图布局计算失败");
      }

      // 验证计算后的节点和连接数据基本结构
      const typedNodes = graph.nodes as ComputedSankeyNode[];
      const typedLinks = graph.links as ComputedSankeyLink[];

      if (
        !typedNodes.every(
          (node) => node && typeof node === "object" && "name" in node
        )
      ) {
        throw new Error("桑基图节点数据类型不正确");
      }

      if (
        !typedLinks.every(
          (link) =>
            link &&
            typeof link === "object" &&
            "source" in link &&
            "target" in link
        )
      ) {
        throw new Error("桑基图连接数据类型不正确");
      }

      // 在开发模式下显示调试信息
      if (import.meta.env.DEV) {
        console.log("桑基图渲染完成:", {
          渲染次数: renderCountRef.current,
          节点数量: typedNodes.length,
          连接数量: typedLinks.length,
          警告信息: validation.warnings,
        });
      }

      // 创建渐变定义（仅用于连接线）
      const defs = svg.append("defs");

      // 为连接线创建透明度渐变
      typedLinks.forEach((link, index) => {
        // 创建正常状态的渐变
        const linkGradient = defs
          .append("linearGradient")
          .attr("id", `link-gradient-${index}`)
          .attr("x1", "0%")
          .attr("y1", "0%")
          .attr("x2", "100%")
          .attr("y2", "0%");

        // 创建hover状态的渐变
        const linkGradientHover = defs
          .append("linearGradient")
          .attr("id", `link-gradient-hover-${index}`)
          .attr("x1", "0%")
          .attr("y1", "0%")
          .attr("x2", "100%")
          .attr("y2", "0%");

        const sourceColor = nodeColors[link.source.name] || "#8884d8";
        const targetColor = nodeColors[link.target.name] || "#8884d8";

        // 获取源节点和目标节点的位置配置
        const sourcePosition = nodePositions[link.source.name] || "center";
        const targetPosition = nodePositions[link.target.name] || "center";

        // 根据节点位置配置设置透明度渐变
        if (sourcePosition === "left" && targetPosition === "center") {
          // 左侧节点到中间节点：从左向右逐渐透明
          linkGradient
            .append("stop")
            .attr("offset", "0%")
            .attr("stop-color", sourceColor)
            .attr("stop-opacity", 0.7);

          linkGradient
            .append("stop")
            .attr("offset", "100%")
            .attr("stop-color", targetColor)
            .attr("stop-opacity", 0.2);

          // hover状态：完全不透明
          linkGradientHover
            .append("stop")
            .attr("offset", "0%")
            .attr("stop-color", sourceColor)
            .attr("stop-opacity", 1);

          linkGradientHover
            .append("stop")
            .attr("offset", "100%")
            .attr("stop-color", targetColor)
            .attr("stop-opacity", 1);
        } else if (sourcePosition === "center" && targetPosition === "right") {
          // 中间节点到右侧节点：从右向左逐渐透明（反向渐变）
          linkGradient
            .append("stop")
            .attr("offset", "0%")
            .attr("stop-color", sourceColor)
            .attr("stop-opacity", 0.2);

          linkGradient
            .append("stop")
            .attr("offset", "100%")
            .attr("stop-color", targetColor)
            .attr("stop-opacity", 0.7);

          // hover状态：完全不透明
          linkGradientHover
            .append("stop")
            .attr("offset", "0%")
            .attr("stop-color", sourceColor)
            .attr("stop-opacity", 1);

          linkGradientHover
            .append("stop")
            .attr("offset", "100%")
            .attr("stop-color", targetColor)
            .attr("stop-opacity", 1);
        } else {
          // 其他情况使用默认渐变
          linkGradient
            .append("stop")
            .attr("offset", "0%")
            .attr("stop-color", sourceColor)
            .attr("stop-opacity", 0.8);

          linkGradient
            .append("stop")
            .attr("offset", "50%")
            .attr("stop-color", sourceColor)
            .attr("stop-opacity", 0.6);

          linkGradient
            .append("stop")
            .attr("offset", "100%")
            .attr("stop-color", targetColor)
            .attr("stop-opacity", 0.8);

          // hover状态：完全不透明
          linkGradientHover
            .append("stop")
            .attr("offset", "0%")
            .attr("stop-color", sourceColor)
            .attr("stop-opacity", 1);

          linkGradientHover
            .append("stop")
            .attr("offset", "50%")
            .attr("stop-color", sourceColor)
            .attr("stop-opacity", 1);

          linkGradientHover
            .append("stop")
            .attr("offset", "100%")
            .attr("stop-color", targetColor)
            .attr("stop-opacity", 1);
        }
      });

      // 绘制连接线
      svg
        .append("g")
        .selectAll("path")
        .data(typedLinks)
        .enter()
        .append("path")
        .attr("d", (d: ComputedSankeyLink) => {
          // 自定义连接线路径，考虑中间节点加宽
          const sourcePosition = nodePositions[d.source.name] || "center";
          const targetPosition = nodePositions[d.target.name] || "center";

          // 创建修改后的连接数据
          const modifiedLink = { ...d };

          if (sourcePosition === "center") {
            // 中间节点加宽后，调整连接线的起始位置
            const originalWidth = (d.source.x1 || 0) - (d.source.x0 || 0);
            const newWidth = originalWidth * 1.5;
            const centerX = (d.source.x0 || 0) + originalWidth / 2;
            modifiedLink.source = {
              ...d.source,
              x0: centerX - newWidth / 2,
              x1: centerX + newWidth / 2,
            };
          } else if (sourcePosition === "left" || sourcePosition === "right") {
            // 左右节点缩小后，调整连接线的起始位置
            const originalWidth = (d.source.x1 || 0) - (d.source.x0 || 0);
            const newWidth = originalWidth * 0.5;
            const centerX = (d.source.x0 || 0) + originalWidth / 2;
            modifiedLink.source = {
              ...d.source,
              x0: centerX - newWidth / 2,
              x1: centerX + newWidth / 2,
            };
          }

          if (targetPosition === "center") {
            // 中间节点加宽后，调整连接线的目标位置
            const originalWidth = (d.target.x1 || 0) - (d.target.x0 || 0);
            const newWidth = originalWidth * 1.5;
            const centerX = (d.target.x0 || 0) + originalWidth / 2;
            modifiedLink.target = {
              ...d.target,
              x0: centerX - newWidth / 2,
              x1: centerX + newWidth / 2,
            };
          } else if (targetPosition === "left" || targetPosition === "right") {
            // 左右节点缩小后，调整连接线的目标位置
            const originalWidth = (d.target.x1 || 0) - (d.target.x0 || 0);
            const newWidth = originalWidth * 0.5;
            const centerX = (d.target.x0 || 0) + originalWidth / 2;
            modifiedLink.target = {
              ...d.target,
              x0: centerX - newWidth / 2,
              x1: centerX + newWidth / 2,
            };
          }

          return sankeyLinkHorizontal()(modifiedLink);
        })
        .attr(
          "stroke",
          (_d: ComputedSankeyLink, i: number) => `url(#link-gradient-${i})`
        )
        .attr("fill", "none")
        .attr("stroke-width", (d: ComputedSankeyLink) =>
          Math.max(
            finalConfig.minLinkWidth,
            d.width || finalConfig.minLinkWidth
          )
        )
        .style("cursor", "pointer")
        .on("mouseenter", function (event, d: ComputedSankeyLink) {
          // 鼠标悬停时，切换到hover渐变
          const linkIndex = typedLinks.indexOf(d);
          d3.select(this)
            .transition()
            .duration(200)
            .attr("stroke", `url(#link-gradient-hover-${linkIndex})`);

          // Show tooltip if enabled
          if (showTooltip && fullUserData && scores) {
            // 使用增强的tooltip计算引擎
            const generateEnhancedTooltip = async () => {
              try {
                // 从节点名称中提取数据源和维度信息
                const dataSource = extractDataSourceFromNodeName(d.source.name);
                const dimension = d.target.name;

                if (dataSource && dimension) {
                  const enhancedTooltipData =
                    await sankeyCalculationEngine.calculateConnectionDetails(
                      dataSource,
                      dimension,
                      fullUserData,
                      scores
                    );

                  if (enhancedTooltipData) {
                    setTooltipData(enhancedTooltipData);
                    setTooltipPosition({
                      x: event.clientX,
                      y: event.clientY,
                    });
                    setTooltipVisible(true);
                  }
                }
              } catch (error) {
                console.error("Failed to generate enhanced tooltip:", error);
              }
            };

            generateEnhancedTooltip();
          }
        })
        .on("mouseleave", function (event, d: ComputedSankeyLink) {
          // 鼠标离开时，恢复原始渐变
          const linkIndex = typedLinks.indexOf(d);
          d3.select(this)
            .transition()
            .duration(200)
            .attr("stroke", `url(#link-gradient-${linkIndex})`);

          // Hide tooltip
          if (showTooltip) {
            setTooltipVisible(false);
            setTooltipData(null);
          }
        });

      // 绘制节点
      svg
        .append("g")
        .selectAll("rect")
        .data(typedNodes)
        .enter()
        .append("rect")
        .attr("x", (d: ComputedSankeyNode) => {
          const position = nodePositions[d.name] || "center";
          const originalWidth = (d.x1 || 0) - (d.x0 || 0);

          if (position === "center") {
            // 中间节点：调整x坐标，使节点居中并加宽
            const centerX = (d.x0 || 0) + originalWidth / 2;
            const newWidth = originalWidth * 1.5;
            return centerX - newWidth / 2;
          } else if (position === "left" || position === "right") {
            // 左右节点：调整x坐标，使节点居中并缩小
            const centerX = (d.x0 || 0) + originalWidth / 2;
            const newWidth = originalWidth * 0.5;
            return centerX - newWidth / 2;
          }

          return d.x0 || 0;
        })
        .attr("y", (d: ComputedSankeyNode) => d.y0 || 0)
        .attr("height", (d: ComputedSankeyNode) => (d.y1 || 0) - (d.y0 || 0))
        .attr("width", (d: ComputedSankeyNode) => {
          const position = nodePositions[d.name] || "center";
          const originalWidth = (d.x1 || 0) - (d.x0 || 0);

          if (position === "center") {
            // 中间节点宽度是原始宽度的1.5倍
            return originalWidth * 1.5;
          } else if (position === "left" || position === "right") {
            // 左右节点宽度是原始宽度的0.5倍
            return originalWidth * 0.5;
          }

          return originalWidth;
        })
        .attr(
          "fill",
          (d: ComputedSankeyNode) => nodeColors[d.name] || "#8884d8"
        );

      // 添加节点标签
      const textGroup = svg
        .append("g")
        .selectAll("g")
        .data(typedNodes)
        .enter()
        .append("g");

      // 为每个节点添加文本
      textGroup.each(function (d: ComputedSankeyNode) {
        const position = nodePositions[d.name] || "center";
        const score = nodeScores[d.name];

        // 确定要显示的文本
        let displayText = d.name;
        if (position === "right" && score !== undefined) {
          displayText = `${d.name} (${Math.round(score)})`;
        }

        // 计算文本位置
        const x = (() => {
          if (position === "left") {
            return (d.x0 || 0) - 5;
          } else if (position === "right") {
            return (d.x1 || 0) + 3;
          } else {
            // 中间节点：标签在节点中央（考虑加宽后的实际中心）
            const originalWidth = (d.x1 || 0) - (d.x0 || 0);
            const centerX = (d.x0 || 0) + originalWidth / 2;
            return centerX;
          }
        })();

        const y = (() => {
          const nodeY = d.y0 || 0;
          const height = (d.y1 || 0) - nodeY;
          return nodeY + height / 2;
        })();

        const textAnchor = (() => {
          if (position === "left") {
            return "end";
          } else if (position === "right") {
            return "start";
          } else {
            return "middle";
          }
        })();

        // 中间节点特殊处理：显示维度名称和得分
        if (position === "center") {
          const textElement = d3.select(this);

          // 检查是否为维度节点（有得分）
          if (score !== undefined) {
            // 维度节点：显示名称和得分
            const lines: string[] = [];

            // 处理维度名称的换行
            if (displayText.includes(" ")) {
              const words = displayText.split(" ");

              // 智能换行：尽量保持两行，每行不超过10个字符
              if (words.length === 2) {
                // 两个单词，直接分行
                lines.push(words[0]);
                lines.push(words[1]);
              } else if (words.length === 3) {
                // 三个单词，第一个单词一行，后两个单词一行
                lines.push(words[0]);
                lines.push(`${words[1]} ${words[2]}`);
              } else if (words.length === 4) {
                // 四个单词，前两个单词一行，后两个单词一行
                lines.push(`${words[0]} ${words[1]}`);
                lines.push(`${words[2]} ${words[3]}`);
              } else {
                // 更多单词，智能分组
                let currentLine = "";
                for (let i = 0; i < words.length; i++) {
                  const word = words[i];
                  const testLine = currentLine
                    ? `${currentLine} ${word}`
                    : word;

                  // 如果当前行加上新单词不会太长，就添加到当前行
                  if (testLine.length <= 10 || currentLine === "") {
                    currentLine = testLine;
                  } else {
                    // 否则开始新行
                    lines.push(currentLine);
                    currentLine = word;
                  }
                }

                // 添加最后一行
                if (currentLine) {
                  lines.push(currentLine);
                }
              }
            } else {
              // 单行维度名称
              lines.push(displayText);
            }

            // 添加得分行
            lines.push(`(${Math.round(score)})`);

            // 创建多行文本
            lines.forEach((line, index) => {
              const lineY = y + (index - (lines.length - 1) / 2) * 16; // 行间距16px
              const isScoreLine = line.startsWith("(") && line.endsWith(")");

              textElement
                .append("text")
                .attr("x", x)
                .attr("y", lineY)
                .attr("text-anchor", textAnchor)
                .attr("dominant-baseline", "middle")
                .attr("font-size", `${Math.round((isScoreLine ? 11 : 12) * fontSizeScale)}px`) // 得分使用稍小字体
                .attr("font-weight", isScoreLine ? "bold" : "normal") // 得分加粗
                .attr("fill", "#fff")
                .text(line);
            });
          } else {
            // 非维度节点：使用原有逻辑
            if (displayText.includes(" ")) {
              const words = displayText.split(" ");
              const lines: string[] = [];

              // 智能换行：尽量保持两行，每行不超过10个字符
              if (words.length === 2) {
                // 两个单词，直接分行
                lines.push(words[0]);
                lines.push(words[1]);
              } else if (words.length === 3) {
                // 三个单词，第一个单词一行，后两个单词一行
                lines.push(words[0]);
                lines.push(`${words[1]} ${words[2]}`);
              } else if (words.length === 4) {
                // 四个单词，前两个单词一行，后两个单词一行
                lines.push(`${words[0]} ${words[1]}`);
                lines.push(`${words[2]} ${words[3]}`);
              } else {
                // 更多单词，智能分组
                let currentLine = "";
                for (let i = 0; i < words.length; i++) {
                  const word = words[i];
                  const testLine = currentLine
                    ? `${currentLine} ${word}`
                    : word;

                  // 如果当前行加上新单词不会太长，就添加到当前行
                  if (testLine.length <= 10 || currentLine === "") {
                    currentLine = testLine;
                  } else {
                    // 否则开始新行
                    lines.push(currentLine);
                    currentLine = word;
                  }
                }

                // 添加最后一行
                if (currentLine) {
                  lines.push(currentLine);
                }
              }

              // 创建多行文本
              lines.forEach((line, index) => {
                const lineY = y + (index - (lines.length - 1) / 2) * 18; // 行间距18px
                textElement
                  .append("text")
                  .attr("x", x)
                  .attr("y", lineY)
                  .attr("text-anchor", textAnchor)
                  .attr("dominant-baseline", "middle")
                  .attr("font-size", `${Math.round(12 * fontSizeScale)}px`)
                  .attr("font-weight", "normal")
                  .attr("fill", "#fff")
                  .text(line);
              });
            } else {
              // 单行文本
              textElement
                .append("text")
                .attr("x", x)
                .attr("y", y)
                .attr("text-anchor", textAnchor)
                .attr("dominant-baseline", "middle")
                .attr("font-size", `${Math.round(13 * fontSizeScale)}px`)
                .attr("font-weight", "normal")
                .attr("fill", "#fff")
                .text(displayText);
            }
          }
        } else {
          // 非中间节点：使用原有逻辑
          d3.select(this)
            .append("text")
            .attr("x", x)
            .attr("y", y)
            .attr("text-anchor", textAnchor)
            .attr("dominant-baseline", "middle")
            .attr("font-size", "12px")
            .attr("font-weight", "normal")
            .attr("fill", "#fff")
            .text(displayText);
        }
      });
    } catch (error) {
      // 错误处理
      const errorObj =
        error instanceof Error ? error : new Error(String(error));

      if (onError) {
        onError(errorObj, { data, nodeConfigs, config });
      } else {
        console.error("SankeyChart渲染错误:", errorObj.message, errorObj);
      }

      // 清理SVG内容
      if (svgRef.current) {
        d3.select(svgRef.current).selectAll("*").remove();
      }
    }
  }, [
    processedData,
    processedNodeConfigs,
    stableConfig,
    stableUserData,
    validation.isValid,
    validation.errors,
    validation.warnings,
    data,
    nodeConfigs,
    showTooltip,
    onError,
  ]);

  // 如果数据验证失败，返回null
  if (!validation.isValid) {
    return null;
  }

  return (
    <div
      className={className}
      style={{
        width: stableConfig.width || defaultConfig.width,
        height: stableConfig.height || defaultConfig.height,
      }}
    >
      <svg ref={svgRef} className="w-full h-full" />
      {showTooltip && tooltipData && (
        <SankeyTooltip
          data={tooltipData}
          position={tooltipPosition}
          visible={tooltipVisible}
        />
      )}
    </div>
  );
});

export default SankeyChart;

/**
 * 使用示例：
 *
 * ```tsx
 * import { SankeyChart, SankeyData, SankeyNodeConfig, SankeyConfig } from './SankeyChart';
 *
 * // 定义桑基图数据
 * const sankeyData: SankeyData[] = [
 *   { source: "A", target: "X", value: 10 },
 *   { source: "A", target: "Y", value: 20 },
 *   { source: "B", target: "Y", value: 15 },
 *   { source: "B", target: "Z", value: 25 },
 * ];
 *
 * // 定义节点配置（position配置影响透明度渐变效果）
 * const nodeConfigs: SankeyNodeConfig[] = [
 *   { name: "A", color: "#ff6b6b", position: "left" },    // 左侧节点
 *   { name: "B", color: "#4ecdc4", position: "left" },    // 左侧节点
 *   { name: "X", color: "#45b7d1", position: "center" },  // 中间节点
 *   { name: "Y", color: "#96ceb4", position: "center" },  // 中间节点
 *   { name: "Z", color: "#ffeaa7", position: "right" },   // 右侧节点
 * ];
 * // 注意：left->center 的连接线会从左向右逐渐透明
 * //       center->right 的连接线会从右向左逐渐透明
 *
 * // 可选的自定义配置
 * const customConfig: SankeyConfig = {
 *   width: 1000,
 *   height: 500,
 *   nodeWidth: 100,
 *   nodePadding: 10,
 *   minLinkWidth: 5,
 * };
 *
 * // 基础使用
 * function BasicExample() {
 *   return (
 *     <SankeyChart
 *       data={sankeyData}
 *       nodeConfigs={nodeConfigs}
 *       config={customConfig}
 *       className="my-sankey-chart"
 *     />
 *   );
 * }
 *
 * // 简单使用（仅传入必需参数）
 * function SimpleExample() {
 *   return (
 *     <SankeyChart
 *       data={sankeyData}
 *       nodeConfigs={nodeConfigs}
 *     />
 *   );
 * }
 *
 * // 带错误处理的使用
 * function WithErrorHandlingExample() {
 *   const handleError = (error: Error, errorInfo: ErrorInfo) => {
 *     console.error('桑基图错误:', error.message);
 *     // 发送错误到监控服务
 *   };
 *
 *   return (
 *     <SankeyChart
 *       data={sankeyData}
 *       nodeConfigs={nodeConfigs}
 *       config={customConfig}
 *       onError={handleError}
 *       className="error-handled-sankey-chart"
 *     />
 *   );
 * }
 *
 * // 容错使用（数据可能有问题时）
 * function RobustExample() {
 *   // 可能包含问题的数据
 *   const problematicData: SankeyData[] = [
 *     { source: "A", target: "X", value: 10 },
 *     { source: "B", target: "", value: 15 }, // 错误：target为空，会在控制台输出错误
 *     { source: "C", target: "Y", value: -5 }, // 错误：负值，会在控制台输出错误
 *   ];
 *
 *   const partialNodeConfigs: SankeyNodeConfig[] = [
 *     { name: "A", color: "#ff6b6b", position: "left" },
 *     // 缺少其他节点配置，组件会自动补充默认配置，并在开发模式下输出警告
 *   ];
 *
 *   return (
 *     <SankeyChart
 *       data={problematicData}
 *       nodeConfigs={partialNodeConfigs}
 *       onError={(error) => console.log('处理错误:', error.message)}
 *     />
 *   );
 * }
 * ```
 */
