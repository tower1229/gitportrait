/**
 * AnalyzerResults Component
 *
 * 展示 12 项结构化分析结果
 */

import { useTranslation } from "react-i18next";
import { useState, useEffect, useRef } from "react";
import type { AnalysisItem } from "@/shared/types/ai/core";

interface AnalyzerResultsProps {
  items: AnalysisItem[];
  lightMode?: boolean;
}

/**
 * 分析项标签映射
 */
const ITEM_LABELS: Record<string, { en: string; zh: string }> = {
  commit_density: { en: "Commit Density", zh: "提交密度" },
  commit_consistency: { en: "Commit Consistency", zh: "提交一致性" },
  commit_activity_type: { en: "Activity Type", zh: "活动类型" },
  personality_analysis: { en: "Personality Analysis", zh: "人格分析" },
  active_hours: { en: "Active Hours", zh: "活跃时间" },
  weekend_dev: { en: "Weekend Dev", zh: "周末开发" },
  long_pause_gaps: { en: "Pause Gaps", zh: "间隔分析" },
  language_diversity: { en: "Language Diversity", zh: "语言多样性" },
  experimental_ratio: { en: "Experimental Ratio", zh: "实验项目" },
  star_to_follower_ratio: { en: "Star/Follower", zh: "Star/关注比" },
  project_type: { en: "Project Type", zh: "项目类型" },
  tech_stack_list: { en: "Tech Stack", zh: "技术栈" },
  open_source_contribution: { en: "OSS Contribution", zh: "开源贡献" },
};

/**
 * 依赖时间数据的分析项列表
 */
const TIME_STATS_DEPENDENT_ITEMS = new Set([
  "active_hours",
  "weekend_dev",
]);

/**
 * 获取分析项标签
 */
function getItemLabel(name: string, locale: string): string {
  const labels = ITEM_LABELS[name];
  if (!labels) return name;
  return locale.startsWith("zh") ? labels.zh : labels.en;
}

/**
 * 项目类型翻译映射
 */
const PROJECT_TYPE_TRANSLATIONS: Record<string, { en: string; zh: string }> = {
  web_application: { en: "Web Application", zh: "Web 应用" },
  mobile_application: { en: "Mobile Application", zh: "移动应用" },
  desktop_application: { en: "Desktop Application", zh: "桌面应用" },
  library_framework: { en: "Library/Framework", zh: "库/框架" },
  cli_tool: { en: "CLI Tool", zh: "命令行工具" },
  api_service: { en: "API Service", zh: "API 服务" },
  data_science: { en: "Data Science", zh: "数据科学" },
  machine_learning: { en: "Machine Learning", zh: "机器学习" },
  game_development: { en: "Game Development", zh: "游戏开发" },
  blockchain: { en: "Blockchain", zh: "区块链" },
  iot_embedded: { en: "IoT/Embedded", zh: "物联网/嵌入式" },
  devops_infrastructure: { en: "DevOps/Infrastructure", zh: "DevOps/基础设施" },
  documentation: { en: "Documentation", zh: "文档" },
  educational: { en: "Educational", zh: "教育" },
  experimental: { en: "Experimental", zh: "实验性" },
};

/**
 * Repository Analysis 类型定义
 */
interface RepositoryAnalysis {
  repositories: Array<{
    name: string;
    signals: Array<{
      name: string;
      score: number;
      category: string;
    }>;
  }>;
  totalRepositories: number;
}

/**
 * Project Type Tooltip 组件
 */
function ProjectTypeTooltip({
  repositoryAnalysis,
  locale,
}: {
  repositoryAnalysis: RepositoryAnalysis;
  locale: string;
}) {
  const isZh = locale.startsWith("zh");

  return (
    <div className="max-w-md max-h-96 overflow-auto">
      <table className="table table-xs">
        <thead>
          <tr>
            <th>{isZh ? "仓库" : "Repository"}</th>
            <th>{isZh ? "架构信息" : "Architecture"}</th>
          </tr>
        </thead>
        <tbody>
          {repositoryAnalysis.repositories.map((repo) => (
            <tr key={repo.name}>
              <td className="font-mono text-xs">{repo.name}</td>
              <td>
                <div className="flex flex-wrap gap-1">
                  {repo.signals.map((signal) => (
                    <span
                      key={signal.name}
                      className="badge badge-outline badge-sm"
                    >
                      {signal.name}
                    </span>
                  ))}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * 格式化项目类型
 */
function formatProjectType(
  value: string,
  locale: string,
  item?: AnalysisItem
): React.ReactNode {
  let types: string[] = [];

  try {
    // 尝试解析为新格式（JSON 数组）
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) {
      types = parsed;
    } else {
      // 降级处理：旧格式可能是单个字符串
      types = [parsed];
    }
  } catch {
    // 不是 JSON，可能是旧格式的单个字符串
    if (value && value !== "analysis_failed" && value !== "insufficient_data") {
      types = [value];
    }
  }

  if (types.length === 0) {
    return <span className="text-base-content/50">{locale.startsWith("zh") ? "暂无数据" : "No data"}</span>;
  }

  // 检查是否有 repositoryAnalysis 数据
  const repositoryAnalysis = item?.metadata?.repositoryAnalysis as
    | RepositoryAnalysis
    | undefined;

  // 将类型数组转换为逗号分隔的字符串
  const typeLabels = types.map((type) => {
    const translation = PROJECT_TYPE_TRANSLATIONS[type] || { en: type, zh: type };
    return locale.startsWith("zh") ? translation.zh : translation.en;
  });
  const typeString = typeLabels.join(", ");

  const content = <span>{typeString}</span>;

  // 如果有 repositoryAnalysis 数据，添加信息图标和 tooltip
  if (repositoryAnalysis) {
    return (
      <ProjectTypeWithTooltip
        badges={content}
        repositoryAnalysis={repositoryAnalysis}
        locale={locale}
      />
    );
  }

  return content;
}

/**
 * Project Type with Tooltip 组件（支持移动端点击）
 */
function ProjectTypeWithTooltip({
  badges,
  repositoryAnalysis,
  locale,
}: {
  badges: React.ReactNode;
  repositoryAnalysis: RepositoryAnalysis;
  locale: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // 点击外部区域关闭 tooltip（移动端）
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (
        tooltipRef.current &&
        !tooltipRef.current.contains(event.target as Node) &&
        buttonRef.current &&
        !buttonRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    // 延迟添加监听器，避免立即触发
    const timeoutId = setTimeout(() => {
      document.addEventListener("mousedown", handleClickOutside);
    }, 0);

    return () => {
      clearTimeout(timeoutId);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  const tooltipContent = (
    <ProjectTypeTooltip
      repositoryAnalysis={repositoryAnalysis}
      locale={locale}
    />
  );

  return (
    <div className="flex items-center gap-1">
      {badges}
      <div className="relative">
        <button
          ref={buttonRef}
          type="button"
          className="inline-flex items-center cursor-pointer"
          onClick={() => setIsOpen(!isOpen)}
          onMouseEnter={() => setIsOpen(true)}
          onMouseLeave={() => {
            // 延迟关闭，避免快速移动时闪烁
            setTimeout(() => setIsOpen(false), 100);
          }}
          aria-label="Show analysis details"
        >
          <InfoIcon />
        </button>
        {isOpen && (
          <div
            ref={tooltipRef}
            className="absolute right-full top-1/2 -translate-y-1/2 mr-2 z-50 w-max max-w-xs"
            onMouseEnter={() => setIsOpen(true)}
            onMouseLeave={() => setIsOpen(false)}
          >
            <div className="bg-base-100 border border-base-300 rounded-lg shadow-lg p-2">
              {tooltipContent}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Time Stats Dependency Tooltip 组件
 */
function TimeStatsTooltip() {
  const { t } = useTranslation();
  return (
    <div className="max-w-xs text-sm">
      <p className="font-medium mb-1">
        {t("portrait.analyzer.timeStatsRequired", "Time Data Required")}
      </p>
      <p className="text-xs text-base-content/70">
        {t(
          "portrait.analyzer.timeStatsDescription",
          "This analysis item requires time statistics data. Please manually fetch time statistics data in Settings to improve analysis accuracy."
        )}
      </p>
    </div>
  );
}

/**
 * LLM Data Basis Tooltip 组件
 */
function LLMDataBasisTooltip() {
  const { t } = useTranslation();
  return (
    <div className="text-sm">
      <p className="text-xs text-base-content/70 leading-relaxed wrap-break-word">
        {t(
          "portrait.analyzer.llmDataBasis",
          "Based on GitHub repository README content, extracting personality traits through AI analysis."
        )}
      </p>
    </div>
  );
}

/**
 * Time Stats Dependency Icon with Tooltip 组件
 */
function TimeStatsDependencyIcon() {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // 点击外部区域关闭 tooltip（移动端）
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (
        tooltipRef.current &&
        !tooltipRef.current.contains(event.target as Node) &&
        buttonRef.current &&
        !buttonRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    const timeoutId = setTimeout(() => {
      document.addEventListener("mousedown", handleClickOutside);
    }, 0);

    return () => {
      clearTimeout(timeoutId);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  return (
    <div className="relative inline-flex items-center">
      <button
        ref={buttonRef}
        type="button"
        className="inline-flex items-center cursor-pointer"
        onClick={() => setIsOpen(!isOpen)}
        onMouseEnter={() => setIsOpen(true)}
        onMouseLeave={() => {
          setTimeout(() => setIsOpen(false), 100);
        }}
        aria-label={t("portrait.analyzer.timeStatsAriaLabel", "Time data required")}
      >
        <ClockIcon />
      </button>
      {isOpen && (
        <div
          ref={tooltipRef}
          className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 z-50 w-max"
          onMouseEnter={() => setIsOpen(true)}
          onMouseLeave={() => setIsOpen(false)}
        >
          <div className="bg-base-100 border border-base-300 rounded-lg shadow-lg p-3">
            <TimeStatsTooltip />
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * LLM Data Basis Icon with Tooltip 组件
 */
function LLMDataBasisIcon() {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // 点击外部区域关闭 tooltip（移动端）
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (
        tooltipRef.current &&
        !tooltipRef.current.contains(event.target as Node) &&
        buttonRef.current &&
        !buttonRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    const timeoutId = setTimeout(() => {
      document.addEventListener("mousedown", handleClickOutside);
    }, 0);

    return () => {
      clearTimeout(timeoutId);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  return (
    <div className="relative inline-flex items-center">
      <button
        ref={buttonRef}
        type="button"
        className="inline-flex items-center cursor-pointer"
        onClick={() => setIsOpen(!isOpen)}
        onMouseEnter={() => setIsOpen(true)}
        onMouseLeave={() => {
          setTimeout(() => setIsOpen(false), 100);
        }}
        aria-label={t("portrait.analyzer.llmDataBasisAriaLabel", "LLM data basis explanation")}
      >
        <InfoIcon />
      </button>
      {isOpen && (
        <div
          ref={tooltipRef}
          className="absolute left-full top-1/2 -translate-y-1/2 ml-2 z-50 w-[50vw] max-w-[300px]"
          onMouseEnter={() => setIsOpen(true)}
          onMouseLeave={() => setIsOpen(false)}
        >
          <div className="bg-base-100 border border-base-300 rounded-lg shadow-lg p-2">
            <LLMDataBasisTooltip />
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * 格式化技术栈列表
 */
function formatTechStack(value: string, locale: string): React.ReactNode {
  let stack: string[] = [];

  try {
    // 尝试解析为新格式（JSON 数组）
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) {
      stack = parsed;
    }
  } catch {
    // 降级处理：旧格式可能是 JSON 字符串或其他格式
    if (value && value !== "[]" && value !== "analysis_failed" && value !== "insufficient_data") {
      // 尝试按逗号分割
      const parts = value.split(",").map(s => s.trim()).filter(Boolean);
      if (parts.length > 0) {
        stack = parts;
      }
    }
  }

  if (stack.length === 0) {
    return <span className="text-base-content/50">{locale.startsWith("zh") ? "暂无数据" : "No data"}</span>;
  }

  // 将技术栈数组转换为逗号分隔的字符串
  const stackString = stack.join(", ");

  return <span>{stackString}</span>;
}

/**
 * 格式化分析值
 */
function formatValue(
  value: string,
  itemName: string,
  locale: string,
  item?: AnalysisItem
): React.ReactNode {
  // 特殊处理 project_type
  if (itemName === "project_type") {
    return formatProjectType(value, locale, item);
  }

  // 特殊处理 tech_stack_list
  if (itemName === "tech_stack_list") {
    return formatTechStack(value, locale);
  }

  // 特殊处理 personality_analysis
  if (itemName === "personality_analysis") {
    try {
      const parsed = JSON.parse(value);
      if (parsed && typeof parsed === "object" && parsed.traits && parsed.overall) {
        // 格式化展示：traits 列表 + overall
        const traitsList = Array.isArray(parsed.traits)
          ? parsed.traits.map((t: string) => `• ${t}`).join("\n")
          : "";
        const overall = parsed.overall || "";
        return (
          <span className="whitespace-pre-line">
            {traitsList + (traitsList && overall ? "\n\n" : "") + overall}
          </span>
        );
      }
    } catch {
      // JSON 解析失败，返回原始值或默认提示
      return value || (locale.startsWith("zh") ? "暂无数据" : "No data");
    }
  }

  // 其他项的处理逻辑（原有逻辑）
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) {
      return parsed.join(", ");
    }
  } catch {
    // 不是 JSON，直接返回
  }
  return value;
}

export function AnalyzerResults({ items, lightMode = false }: AnalyzerResultsProps) {
  const { t, i18n } = useTranslation();

  // 过滤掉没有标签映射的项（如旧的 commit_sentiment）
  const validItems = items.filter((item) => ITEM_LABELS[item.name] !== undefined);

  // 分组：算法分析 vs LLM 分析
  const algorithmItems = validItems.filter((item) => !item.usedLLM);
  const llmItems = validItems.filter((item) => item.usedLLM);

  return (
    <div className={lightMode ? "" : "bg-base-200 rounded-lg p-4"}>
      <div className="space-y-4">
        {/* 算法分析项 */}
        {algorithmItems.length > 0 && (
          <div>
            <p className="text-xs text-base-content/40 mb-2">
              {t("portrait.analyzer.algorithm", "Algorithm Analysis")}
            </p>
            <div className="grid grid-cols-2 gap-2">
              {algorithmItems.map((item) => {
                const requiresTimeStats = TIME_STATS_DEPENDENT_ITEMS.has(item.name);
                return (
                  <div
                    key={item.name}
                    className={lightMode ? "flex flex-col p-2 bg-base-100/60 rounded text-sm" : "flex flex-col p-2 bg-base-100 rounded text-sm"}
                  >
                    <div className="flex items-center gap-1 text-xs text-base-content/50">
                      <span>{getItemLabel(item.name, i18n.language)}</span>
                      {requiresTimeStats && <TimeStatsDependencyIcon />}
                    </div>
                    <div className="font-medium text-base-content">
                      {formatValue(item.value, item.name, i18n.language, item)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* LLM 分析项 */}
        {llmItems.length > 0 && (
          <div>
            <p className="text-xs text-base-content/40 mb-2 flex items-center gap-1">
              <SparklesIcon />
              {t("portrait.analyzer.llm", "LLM Analysis")}
            </p>
            <div className="space-y-2">
              {llmItems.map((item) => (
                <div
                  key={item.name}
                  className={lightMode ? "p-2 bg-base-100/60 rounded text-sm" : "p-2 bg-base-100 rounded text-sm"}
                >
                  <div className="flex items-center gap-1 text-xs text-base-content/50">
                    <span>{getItemLabel(item.name, i18n.language)}</span>
                    {item.name === "personality_analysis" && <LLMDataBasisIcon />}
                  </div>
                  <div className="font-medium text-base-content whitespace-pre-line">
                    {formatValue(item.value, item.name, i18n.language, item)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// Icons
function SparklesIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className="h-3 w-3"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2}
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z"
      />
    </svg>
  );
}

function InfoIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className="h-3 w-3 text-base-content/50 hover:text-base-content/70 transition-colors"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2}
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
      />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className="h-3 w-3 text-warning hover:text-warning/80 transition-colors"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2}
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
      />
    </svg>
  );
}

