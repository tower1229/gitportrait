/**
 * Analyzer Map Configuration
 *
 * 定义 12 项分析项的配置
 * 10 项算法分析 + 2 项 LLM 分析
 */

import type { AnalysisItemName, AnalyzerConfigMap } from "@/shared/types/ai/portrait";

/**
 * 分析项配置映射
 */
export const ANALYZER_MAP: AnalyzerConfigMap = {
  commit_density: {
    source: "events, repos.commits",
    extractor: "基于最近500条提交记录分别计算每日、每周、每月的提交密度",
    requiresLLM: false,
    values: ["{number} PerDay", "{number} PerWeek", "{number} PerMonth"],
  },
  commit_consistency: {
    source: "events.timestamp",
    extractor: "计算连续提交天数或活跃周期性（如 streak）",
    requiresLLM: false,
    values: ["random", "streak: x days", "seasonal"],
  },
  commit_activity_type: {
    source: "extendedData.commits",
    extractor: "统计活跃月份数量和提交分布密度，分析活跃度类型",
    requiresLLM: false,
    values: ["steady_output", "burst_active", "early_productive", "sporadic_updates"],
  },
  commit_sentiment: {
    source: "commits.message",
    extractor: "使用LLM分析提交消息的情感风格和语言特征",
    requiresLLM: true,
    values: [
      "neutral",
      "joking",
      "dramatic",
      "professional",
      "casual",
      "witty",
      "poetic",
      "technical",
      "playful",
      "expressive",
      "quirky",
      "straightforward",
      "{custom_style_description}",
    ],
  },
  active_hours: {
    source: "events.timestamp",
    extractor: "统计活跃时间分布，展示具体的活跃时间段和总活跃时长",
    requiresLLM: false,
    values: [
      "peak: 14:00-16:00, active: 8hrs",
      "morning: 09:00-11:00, evening: 20:00-22:00",
      "night: 22:00-02:00, active: 4hrs",
      "inactive",
    ],
  },
  weekend_dev: {
    source: "events.date",
    extractor: "周六日提交频率占比",
    requiresLLM: false,
    values: ["yes", "no", "only_weekends"],
  },
  long_pause_gaps: {
    source: "events[].timestamp",
    extractor: "计算最近一次提交与前一次的间隔是否异常长",
    requiresLLM: false,
    values: ["no_gap", "occasional", "huge_gap"],
  },
  language_diversity: {
    source: "repos[].language",
    extractor: "统计出现过的语言种类数量",
    requiresLLM: false,
    values: ["mono", "multi:3", "multi:5", "chaotic"],
  },
  experimental_ratio: {
    source: "repo name, description, tags",
    extractor: "含 experimental、test、sandbox 等关键词的项目比例",
    requiresLLM: false,
    values: ["low", "moderate", "high"],
  },
  star_to_follower_ratio: {
    source: "user.followers, total stars (repos[].stargazers_count)",
    extractor: "计算总 star 与粉丝比，评估影响力结构",
    requiresLLM: false,
    values: ["stealthy", "popular", "asymmetrical"],
  },
  project_type: {
    source: "extendedData.projectTypeAnalysis",
    extractor: "从已存储的项目类型分析结果中提取主要项目类型",
    requiresLLM: false,
    values: [
      "web_application",
      "mobile_application",
      "desktop_application",
      "library_framework",
      "cli_tool",
      "api_service",
      "data_science",
      "machine_learning",
      "game_development",
      "blockchain",
      "iot_embedded",
      "devops_infrastructure",
      "documentation",
      "educational",
      "experimental",
    ],
  },
  tech_stack_list: {
    source: "extendedData.techStackAnalysis",
    extractor: "使用LLM筛选技术栈列表，从已存储的技术栈分析结果中筛选出流行的核心技术栈",
    requiresLLM: true,
    values: ['筛选后的核心技术栈名称数组，如 ["React", "TypeScript", "Node.js"]'],
  },
  open_source_contribution: {
    source: "userData.totalStars, userData.publicRepos, userData.pullRequests, extendedData.commits",
    extractor: "计算具体的开源贡献指标，提供量化的贡献数据",
    requiresLLM: false,
    values: [
      "{stars}★ {repos}repos {prs}PRs",
      "{commits}commits {streak}days",
      "impact_score: {0-100}",
      "contribution_level: {1-5}",
    ],
  },
};

/**
 * 获取算法分析项列表
 */
export function getAlgorithmItems(): AnalysisItemName[] {
  return (Object.keys(ANALYZER_MAP) as AnalysisItemName[]).filter(
    (key) => !ANALYZER_MAP[key].requiresLLM
  );
}

/**
 * 获取 LLM 分析项列表
 */
export function getLLMItems(): AnalysisItemName[] {
  return (Object.keys(ANALYZER_MAP) as AnalysisItemName[]).filter(
    (key) => ANALYZER_MAP[key].requiresLLM
  );
}

/**
 * 获取所有分析项列表
 */
export function getAllItems(): AnalysisItemName[] {
  return Object.keys(ANALYZER_MAP) as AnalysisItemName[];
}

