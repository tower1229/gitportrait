/**
 * GitHub 相关类型定义
 *
 * 本文件整合了原有的 github.ts 和 github-extended.ts 中的所有类型定义，
 * 按逻辑分组组织，提供完整的 GitHub 数据结构和 API 类型支持。
 *
 * 主要包含：
 * - GitHub 用户基础数据
 * - GitHub 贡献数据
 * - 仓库详细信息
 * - 提交详细信息
 *  - 语言统计
 * - 扩展数据接口
 *
 * 版本：V2.0 - 类型系统重构完成
 * 状态：已合并所有 GitHub 相关类型，消除重复定义
 */

// ==================== 基础 GitHub API 类型 ====================

export interface GitHubRepoResponse {
  stargazers_count: number;
  forks_count: number;
  name: string;
  full_name: string;
  language: string | null;
  created_at: string; // GitHub API 返回的创建时间字符串
  updated_at: string;
}

// 基础的 GitHub 用户信息（直接来自 GitHub API）
export interface GitHubUserData {
  github_id: number;
  login: string;
  name: string;
  avatar_url: string;
  bio: string;
  blog: string;
  location: string;
  twitter_username: string;
  public_repos: number;
  followers: number;
  following: number;
  created_at: number;
}

// ==================== 用户数据和贡献统计 ====================

export type GitHubContributionsData = {
  total_stars: number;
  contribution_score: number; // 保留：用于排行榜性能优化
  commits: number;
  pull_requests: number;
  public_repos: number;
  followers: number;
  following: number;
  issues: number;
  reviews: number;
  // V4 新增字段
  total_forks: number;
  contributed_repos: number;
  // V4.1 新增字段 - 语言统计（移除 language_diversity，通过 language_stats 计算）
  language_stats: LanguageStatsSummary;
};

// ==================== 语言统计相关类型 ====================

// V4.1 简化：语言统计接口（去除分类和评分）
export interface LanguageStatEntry {
  language: string;
  totalBytes: number;
  repoCount: number;
  primaryRepoCount: number;
  percentageByBytes: number;
  percentageByRepos: number;
  languageRank: number;
  repos: Array<{
    name: string;
    bytes: number;
    isPrimary: boolean;
    createdAt: number;
    updatedAt: number;
  }>;
}

export interface LanguageStatsSummary {
  totalLanguages: number;
  totalBytes: number;
  analyzedRepos: number;
  languages: LanguageStatEntry[];
  primaryLanguage?: LanguageStatEntry;
  metadata: {
    analysisVersion: string;
    lastUpdated: number;
    cacheExpiry: number;
  };
}

/**
 * 语言分布统计
 * 用户所有仓库的语言使用统计
 */
export interface LanguageDistribution {
  /** 语言名称到使用比例的映射 */
  [language: string]: number;
}

// ==================== API 限流和令牌管理 ====================

// API限流相关类型
export interface RateLimitInfo {
  limit: number;
  remaining: number;
  reset: number;
  used: number;
}

export interface TokenInfo {
  token: string;
  isActive: boolean;
  rateLimitInfo?: RateLimitInfo;
  lastUsed: number;
  errorCount: number;
}

// ==================== 扩展数据详细类型 ====================

/**
 * 仓库详细信息
 * 基于真实GitHub API响应结构定义
 */
export interface RepositoryDetailData {
  /** 仓库名称 */
  name: string;
  /** 完整名称 (owner/repo) */
  fullName: string;
  /** 仓库描述 */
  description: string;
  /** 是否私有仓库 */
  private: boolean;
  /** 主要编程语言 */
  language: string;
  /** Stars数量 */
  stargazersCount: number;
  /** Forks数量 */
  forksCount: number;
  /** 仓库创建时间 (ISO 8601) */
  createdAt: string;
  /** 最后更新时间 (ISO 8601) */
  updatedAt: string;
  /** 最后推送时间 (ISO 8601) */
  pushedAt: string;
  /** 仓库大小 (KB) */
  size: number;
  /** 默认分支名 */
  defaultBranch: string;
  /** 主题标签列表 */
  topics: string[];
  /** 是否包含README文件 */
  hasReadme: boolean;
  /** README内容 (如果获取) */
  readmeContent?: string;
  /** README文件大小 (字节) */
  readmeSize?: number;
}

/**
 * 提交详细信息
 * 基于GitHub Commits API响应结构定义
 */
export interface CommitDetailData {
  /** 提交SHA值 */
  sha: string;
  /** 提交消息 */
  message: string;
  /** 作者信息 */
  author: {
    /** 作者姓名 */
    name: string;
    /** 作者邮箱 */
    email: string;
    /** 提交时间 (ISO 8601) */
    date: string;
  };
  /** 提交者信息 */
  committer: {
    /** 提交者姓名 */
    name: string;
    /** 提交者邮箱 */
    email: string;
    /** 提交时间 (ISO 8601) */
    date: string;
  };
  /** 所属仓库名称 */
  repository: string;
  /** 新增代码行数 */
  additions?: number;
  /** 删除代码行数 */
  deletions?: number;
  /** 修改文件数量 */
  changedFiles?: number;
}

// ==================== Commit 增量同步类型 ====================

/**
 * Commit 增量同步状态
 */
export interface CommitSyncState {
  /** 最新已同步的 commit SHA */
  lastSyncedSha: string;
  /** 上次同步时间戳 */
  lastSyncedAt: number;
  /** 当前存储的 commit 总数 */
  totalCount: number;
  /** 同步历史记录（最近 5 次） */
  syncHistory: CommitSyncHistoryEntry[];
  /** Whether commits were synced with private repository access enabled */
  includePrivateRepos?: boolean;
}

/**
 * 同步历史记录条目
 */
export interface CommitSyncHistoryEntry {
  /** 同步时间戳 */
  syncedAt: number;
  /** 新增 Commits 数量 */
  newCommits: number;
  /** 同步模式 */
  mode: "full" | "incremental";
  /** 错误信息（如果有） */
  error?: string;
}

/**
 * 增量更新结果
 */
export interface IncrementalUpdateResult {
  /** 是否成功 */
  success: boolean;
  /** 更新模式 */
  mode: "full" | "incremental" | "skip";
  /** 新增 Commits 数量 */
  newCommitsCount: number;
  /** 总 Commits 数量 */
  totalCommitsCount: number;
  /** 处理时间（毫秒） */
  processingTime: number;
  /** 是否遇到 lastSyncedSha */
  hitLastSynced?: boolean;
  /** 错误信息（如果有） */
  error?: string;
}

// ==================== README详细信息 ====================

export interface ReadmeDetailData {
  /** 仓库名称 */
  repository: string;
  /** README文件名 */
  name: string;
  /** 文件路径 */
  path: string;
  /** 内容（Base64编码） */
  content: string;
  /** 文件大小 */
  size: number;
  /** 编码方式 */
  encoding: string;
  /** SHA值 */
  sha: string;
  /** 下载URL */
  downloadUrl: string;
}

// ==================== 技术栈文件详细信息 ====================

export interface TechStackFileData {
  /** 仓库名称 */
  repository: string;
  /** 文件名 */
  name: string;
  /** 文件类型 */
  fileType: TechStackFileType;
  /** 文件路径 */
  path: string;
  /** 内容（Base64编码） */
  content: string;
  /** 文件大小 */
  size: number;
  /** 编码方式 */
  encoding: string;
  /** SHA值 */
  sha: string;
  /** 下载URL */
  downloadUrl: string;
  /** 备注：解析功能暂未实现，仅存储原始文件内容 */
}

export type TechStackFileType =
  | "package.json" // Node.js
  | "pyproject.toml" // Python (Poetry)
  | "requirements.txt" // Python (pip)
  | "Pipfile" // Python (pipenv)
  | "Cargo.toml" // Rust
  | "go.mod" // Go
  | "composer.json" // PHP
  | "pom.xml" // Java (Maven)
  | "build.gradle" // Java/Kotlin (Gradle)
  | "Gemfile" // Ruby
  | "pubspec.yaml" // Dart/Flutter
  | "mix.exs" // Elixir
  | "project.clj" // Clojure
  | "stack.yaml" // Haskell
  | "deno.json" // Deno
  | "bun.lockb"; // Bun

// ==================== 时间统计数据类型 ====================

/**
 * 提交活动周数据
 */
export interface CommitActivityWeek {
  /** 周开始时间戳（秒） */
  week: number;
  /** 每天提交数 [周日-周六]，长度为 7 */
  days: number[];
  /** 本周总提交数 */
  total: number;
}

/**
 * 贡献者周统计数据
 */
export interface ContributorWeek {
  /** 周开始时间戳（秒） */
  w: number;
  /** 添加行数 */
  a: number;
  /** 删除行数 */
  d: number;
  /** 提交数 */
  c: number;
}

/**
 * 贡献者统计数据
 */
export interface ContributorStats {
  /** 作者信息 */
  author: {
    login: string;
    id: number;
    avatarUrl: string;
  };
  /** 总提交数 */
  total: number;
  /** 每周统计 */
  weeks: ContributorWeek[];
}

/** Weekly repo-level line changes from GET /stats/code_frequency: [unixWeek, additions, deletions] */
export type CodeFrequencyWeek = [number, number, number];

/**
 * 时间分布统计数据
 * 包含仓库的提交时间分布、活动统计和贡献者信息
 *
 * 注意：此类型定义了理想的数据结构。实际从 GitHub API 获取时，
 * commitActivity / codeFrequency 可能是对象（当 API 返回 202 Accepted 时）。
 * contributors 为 legacy 字段（新 fetch 使用 code_frequency）。
 * 使用 normalizeTimeStatsData 函数来验证和规范化数据。
 */
export type TimeStatsFetchStatus =
  | "ok"
  | "partial"
  | "failed"
  | "pending"
  | "in_progress";

/** Per-endpoint capability status for Settings UI (behavior / activity / lines) */
export type TimeStatsCapabilityStatus =
  | "not_started"
  | "ready"
  | "fetching"
  | "waiting_github"
  | "unavailable"
  | "failed";

export interface TimeStatsRepoCapabilities {
  behavior: TimeStatsCapabilityStatus;
  activity: TimeStatsCapabilityStatus;
  commit_output: TimeStatsCapabilityStatus;
}

/** 52-week participation from GET /stats/participation (P1) */
export interface TimeStatsParticipation {
  owner: number[];
  all: number[];
}

export interface TimeStatsData {
  /** 仓库名称 */
  repository: string;
  /** 每小时提交统计 [day, hour, commits] */
  punchCard: Array<[number, number, number]>;
  /** 每周提交活动 */
  commitActivity: CommitActivityWeek[];
  /** 仓库级每周行数变更（code_frequency） */
  codeFrequency: CodeFrequencyWeek[];
  /** Weekly commit counts (owner vs all); optional P1 */
  participation?: TimeStatsParticipation;
  /** 贡献者统计（legacy；新 fetch 不再拉取） */
  contributors: ContributorStats[];
  /** Per-repo fetch quality (optional for legacy rows) */
  fetchStatus?: TimeStatsFetchStatus;
  /** Optional fetch error message */
  fetchError?: string;
  /** When this repo row was last fetched */
  fetchedAt?: number;
}

export interface TimeStatsRepoSummary {
  repository: string;
  source: "commits" | "recent";
  fetchStatus: TimeStatsFetchStatus;
  fetchedAt?: number;
  capabilities: TimeStatsRepoCapabilities;
  fetchError?: string;
}

export interface TimeStatsSummary {
  state: "none" | "partial" | "ready";
  selectedRepos: string[];
  /** At least one selected repo has punch_card data */
  behaviorReady: boolean;
  /** At least one selected repo has commit_activity days */
  activityReady: boolean;
  /** At least one selected repo has participation or activity-based commit output */
  commitOutputReady: boolean;
  repos: TimeStatsRepoSummary[];
}

/**
 * 原始时间统计数据（从 API 获取，可能包含非数组格式）
 * 用于处理 GitHub API 可能返回的对象格式数据
 */
export interface RawTimeStatsData {
  /** 仓库名称 */
  repository: string;
  /** 每小时提交统计 [day, hour, commits] */
  punchCard?: Array<[number, number, number]> | null;
  /** 每周提交活动（可能是数组或对象） */
  commitActivity?: CommitActivityWeek[] | Record<string, unknown> | null;
  /** 仓库级每周行数变更 */
  codeFrequency?: CodeFrequencyWeek[] | Record<string, unknown> | null;
  /** 贡献者统计（legacy，可能是数组或对象） */
  contributors?: ContributorStats[] | Record<string, unknown> | null;
  participation?: TimeStatsParticipation | null;
}

/**
 * 类型守卫：检查是否为有效的 CommitActivityWeek
 */
export function isCommitActivityWeek(
  value: unknown
): value is CommitActivityWeek {
  if (!value || typeof value !== "object") return false;
  const week = value as Record<string, unknown>;
  return (
    typeof week.week === "number" &&
    Array.isArray(week.days) &&
    week.days.length === 7 &&
    week.days.every((d) => typeof d === "number") &&
    typeof week.total === "number"
  );
}

export function isCodeFrequencyWeek(value: unknown): value is CodeFrequencyWeek {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    typeof value[0] === "number" &&
    typeof value[1] === "number" &&
    typeof value[2] === "number"
  );
}

/**
 * 类型守卫：检查是否为有效的 ContributorWeek
 */
export function isContributorWeek(value: unknown): value is ContributorWeek {
  if (!value || typeof value !== "object") return false;
  const week = value as Record<string, unknown>;
  return (
    typeof week.w === "number" &&
    typeof week.a === "number" &&
    typeof week.d === "number" &&
    typeof week.c === "number"
  );
}

/**
 * 类型守卫：检查是否为有效的 ContributorStats
 */
export function isContributorStats(value: unknown): value is ContributorStats {
  if (!value || typeof value !== "object") return false;
  const stats = value as Record<string, unknown>;
  const author = stats.author as Record<string, unknown> | undefined;

  // GitHub API 返回的 author 可能使用 avatar_url (下划线) 或 avatarUrl (驼峰)
  const hasAuthor =
    author !== undefined &&
    typeof author === "object" &&
    author !== null &&
    typeof author.login === "string" &&
    typeof author.id === "number";

  return (
    hasAuthor &&
    typeof stats.total === "number" &&
    Array.isArray(stats.weeks) &&
    stats.weeks.every(isContributorWeek)
  );
}

/**
 * 类型守卫：检查是否为有效的 TimeStatsData
 */
export function isTimeStatsData(value: unknown): value is TimeStatsData {
  if (!value || typeof value !== "object") return false;
  const data = value as Record<string, unknown>;
  const contributors = data.contributors;
  const contributorsValid =
    Array.isArray(contributors) &&
    (contributors.length === 0 || contributors.every(isContributorStats));

  return (
    typeof data.repository === "string" &&
    Array.isArray(data.punchCard) &&
    Array.isArray(data.commitActivity) &&
    data.commitActivity.every(isCommitActivityWeek) &&
    Array.isArray(data.codeFrequency) &&
    data.codeFrequency.every(isCodeFrequencyWeek) &&
    contributorsValid
  );
}

/**
 * 规范化时间统计数据
 * 将可能包含对象格式的原始数据转换为标准的 TimeStatsData 格式
 *
 * @param rawData 原始数据（可能包含对象格式的 commitActivity 或 codeFrequency）
 * @returns 规范化后的 TimeStatsData，确保数组字段始终是数组
 */
export function normalizeTimeStatsData(
  rawData: RawTimeStatsData & Partial<Pick<TimeStatsData, "fetchStatus" | "fetchError" | "fetchedAt">>
): TimeStatsData {
  return {
    repository: rawData.repository,
    punchCard: Array.isArray(rawData.punchCard) ? rawData.punchCard : [],
    commitActivity: Array.isArray(rawData.commitActivity)
      ? rawData.commitActivity.filter(isCommitActivityWeek)
      : [],
    codeFrequency: [],
    contributors: [],
    participation:
      rawData.participation &&
      Array.isArray(rawData.participation.owner) &&
      Array.isArray(rawData.participation.all)
        ? {
            owner: rawData.participation.owner,
            all: rawData.participation.all,
          }
        : undefined,
    fetchStatus: rawData.fetchStatus,
    fetchError: rawData.fetchError,
    fetchedAt: rawData.fetchedAt,
  };
}

/**
 * 验证并规范化时间统计数据数组
 *
 * @param rawDataArray 原始数据数组
 * @returns 规范化后的 TimeStatsData 数组
 */
export function normalizeTimeStatsDataArray(
  rawDataArray: RawTimeStatsData[]
): TimeStatsData[] {
  return rawDataArray.map(normalizeTimeStatsData);
}

/** Orchestrator phase (per-repo step) */
export type TimeStatsPhase =
  | "punch_card"
  | "activity_commits"
  | "code_frequency"
  | "participation";

/** GitHub /stats/* endpoints still used in production (no commit_activity) */
export type TimeStatsStatsEndpoint = "punch_card" | "code_frequency";

/**
 * @deprecated Use TimeStatsPhase for jobs; commit_activity is legacy-only in normalize.
 */
export type TimeStatsEndpoint =
  | TimeStatsStatsEndpoint
  | "commit_activity";

/** Per-repo fetch progress within a multi-step job */
export interface TimeStatsRepoFetchState {
  repository: string;
  pendingPhases: TimeStatsPhase[];
  stepCounts: Partial<Record<TimeStatsPhase, number>>;
  /** Next page for activity_commits (1-based) */
  activityCommitsPage?: number;
  /** Commits accumulated across activity_commits steps */
  activityCommitsBuffer?: CommitDetailData[];
  /** Steps consumed on this repo in the current job (enforces per-repo budget) */
  stepsCompleted?: number;
  /** @deprecated Read via pendingPhases after normalize */
  pendingEndpoints?: TimeStatsEndpoint[];
}

/** Multi-step time stats fetch job status */
export type TimeStatsFetchJobStatus =
  | "fetching"
  | "ready_continue"
  | "completed"
  | "failed";

/** Unified POST /time-stats action result */
export type TimeStatsFetchActionTaken =
  | "new"
  | "continued"
  | "in_progress"
  | "already_done"
  | "skipped";

/**
 * In-progress multi-step fetch job (stored in time_stats_sync_state JSON)
 */
export interface TimeStatsFetchJob {
  status: TimeStatsFetchJobStatus;
  mode: "full" | "incremental";
  /** Repositories to fetch this job (owner/repo) */
  targetRepos: string[];
  force?: boolean;
  phase: "initial" | "retry_partial";
  repoStates: TimeStatsRepoFetchState[];
  currentRepoIndex: number;
  currentPhase: TimeStatsPhase;
  /** @deprecated Use currentPhase; normalized from legacy jobs */
  currentEndpoint?: TimeStatsEndpoint;
  totalStepsCompleted: number;
  maxTotalSteps: number;
  maxStepsPerPhase: number;
  /** @deprecated Use maxStepsPerPhase */
  maxStepsPerEndpoint?: number;
  startedAt: number;
  updatedAt: number;
  errorMessage?: string;
  /** Incremented when phase_check spawns retry_partial (prevents infinite loops) */
  retryRound?: number;
}

export interface TimeStatsFetchProgress {
  current: number;
  total: number;
  currentRepo?: string;
  currentPhase?: TimeStatsPhase;
  /** @deprecated Use currentPhase */
  currentEndpoint?: TimeStatsEndpoint;
  phase?: "initial" | "retry_partial";
}

/** Response shape for POST /api/github/extended/time-stats */
export interface TimeStatsFetchResult {
  actionTaken: TimeStatsFetchActionTaken;
  timeStatsFetchStatus: TimeStatsFetchJobStatus | "idle";
  progress?: TimeStatsFetchProgress;
  skipped?: boolean;
  skippedReason?: string;
  mode?: "full" | "incremental";
  /** Set when job reaches completed */
  aggregateState?: TimeStatsSummary["state"];
}

/**
 * 时间统计同步状态
 * 用于增量更新机制，记录上次同步时间和已同步的仓库列表
 */
export interface TimeStatsSyncState {
  /** 上次同步时间戳（毫秒） */
  lastSyncedAt: number;
  /** 已同步的仓库列表（格式：["owner/repo1", "owner/repo2"]） */
  syncedRepositories: string[];
  /** 数据版本（默认 "1.0.0"） */
  version: string;
  /** Active or last multi-step fetch job */
  fetchJob?: TimeStatsFetchJob;
}

// ==================== 运行时计算类型定义 ====================

/**
 * 架构信号
 * 规则引擎输出的架构信号
 */
export interface ArchitectureSignal {
  /** 信号名称 */
  name: string;
  /** 信号得分 (0-1) */
  score: number;
  /** 信号分类（只能由 rules.json 产生） */
  category: string;
  /** 分类版本 */
  taxonomyVersion: string;
}

/**
 * 规则引擎结果
 * 单个仓库的规则引擎分析结果
 */
export interface RuleEngineResult {
  /** 架构信号列表 */
  signals: ArchitectureSignal[];
  /** 证据列表（匹配的规则和文件） */
  evidence: Array<{
    ruleId: string;
    matchedFiles: string[];
    matchedConditions: string[];
  }>;
}

// ==================== 项目类型和技术栈分析类型 ====================

/**
 * 项目类型枚举
 * 支持的项目分类类型
 */
export type ProjectType =
  | "web_application"
  | "mobile_application"
  | "desktop_application"
  | "library_framework"
  | "cli_tool"
  | "api_service"
  | "data_science"
  | "machine_learning"
  | "game_development"
  | "blockchain"
  | "iot_embedded"
  | "devops_infrastructure"
  | "documentation"
  | "educational"
  | "experimental";

/**
 * 技术栈分类枚举
 * 技术栈组件的分类类型
 */
export type TechStackCategory =
  | "programming_language"
  | "web_framework"
  | "mobile_framework"
  | "database"
  | "cloud_service"
  | "build_tool"
  | "testing_framework"
  | "deployment_tool"
  | "ui_library"
  | "state_management"
  | "authentication"
  | "api_framework";

/**
 * 技术栈项目
 * 单个技术栈组件的详细信息
 */
export interface TechStackItem {
  /** 技术栈名称 */
  name: string;
  /** 技术栈分类 */
  category: TechStackCategory;
  /** 重要性级别 */
  importance: "primary" | "secondary" | "supporting";
  /** 版本信息 (如果可用) */
  version?: string;
}

/**
 * 项目类型分析结果
 * 包含主要类型、次要类型和数据源权重信息
 */
export interface ProjectTypeResult {
  /** 主要项目类型 */
  primaryType: ProjectType;
  /** 次要项目类型列表 */
  secondaryTypes: ProjectType[];
  /** 各数据源的权重贡献 */
  sources: {
    /** 技术栈文件分析权重 (40%) */
    techStackFiles: number;
    /** 语言统计分析权重 (15%) */
    languageStats: number;
    /** Topics标签分析权重 (10%) */
    topics: number;
    /** README内容分析权重 (30%, 来自LLM) */
    readme: number;
    /** 描述分析权重 (5%) */
    description: number;
  };
}

/**
 * 技术栈分析结果
 * 包含主要技术栈、支持工具和数据源权重信息
 */
export interface TechStackResult {
  /** 主要技术栈列表 */
  primaryStack: TechStackItem[];
  /** 支持工具列表 */
  supportingTools: TechStackItem[];
  /** 各数据源的权重贡献 */
  sources: {
    /** 技术栈文件分析权重 (85%) */
    techStackFiles: number;
    /** README内容分析权重 (15%, 来自LLM) */
    readme: number;
  };
}

/**
 * 处理后的分析数据
 * 数据预处理器的输出结构
 */
export interface ProcessedAnalysisData {
  /** 处理后的技术栈文件列表 */
  techStackFiles: ProcessedTechStackFile[];
  /** 处理后的README内容 */
  readmeContent: string;
  /** 处理后的仓库数据 */
  repositoryData: ProcessedRepository[];
  /** 语言分布统计 */
  languageStats: LanguageDistribution;
  /** 主题标签列表 */
  topics: string[];
}

/**
 * 处理后的技术栈文件
 * 包含解析后的结构化内容
 */
export interface ProcessedTechStackFile {
  /** 文件类型 */
  fileType: TechStackFileType;
  /** 原始内容 */
  content: string;
  /** 所属仓库 */
  repository: string;
  /** 解析后的结构化内容 */
  parsedContent: any;
}

/**
 * 处理后的仓库数据
 * 用于分析的仓库信息摘要
 */
export interface ProcessedRepository {
  /** 仓库名称 */
  name: string;
  /** 完整名称 */
  fullName: string;
  /** 描述 */
  description: string;
  /** 主要语言 */
  language: string;
  /** 主题标签 */
  topics: string[];
  /** Stars数量 */
  stargazersCount: number;
}

/**
 * LLM分析结果
 * LLM分析器的输出结构
 */
export interface LLMAnalysisResult {
  /** 项目类型提示 */
  projectTypeHints: {
    /** 建议的项目类型 */
    suggestedType: ProjectType;
    /** 推理依据 */
    reasoning: string;
  };
  /** 技术栈提示 */
  techStackHints: {
    /** 识别的技术栈 */
    identifiedStack: TechStackItem[];
    /** 推理依据 */
    reasoning: string;
  };
}

/**
 * 扩展分析结果
 * 主分析器的完整输出
 */
export interface ExpansionAnalysisResult {
  /** 项目类型分析结果 */
  projectType: ProjectTypeResult;
  /** 技术栈分析结果 */
  techStack: TechStackResult;
  /** 分析元数据 */
  metadata: {
    /** 处理时间 (毫秒) */
    processingTime: number;
    /** 数据质量评分 (0-1) */
    dataQuality: number;
    /** 是否使用了LLM */
    llmUsed: boolean;
  };
}

/**
 * 分析元数据
 * 分析过程的元信息
 */
export interface AnalysisMetadata {
  /** 分析版本 */
  version: string;
  /** 分析时间戳 */
  analyzedAt: number;
  /** 处理时间 (毫秒) */
  processingTime: number;
  /** 数据质量评分 (0-1) */
  dataQuality: number;
}

// ==================== 扩展数据存储结构 ====================

export interface GitHubExtendedData {
  /** 获取时间戳 */
  fetchedAt: number;
  /** 用户名 */
  username: string;

  /** 最近更新的仓库详情 */
  recentRepositories: RepositoryDetailData[];
  /** 最受欢迎的仓库详情 */
  popularRepositories: RepositoryDetailData[];
  /** Commit详细信息列表 */
  commits: CommitDetailData[];
  /** README详细信息列表 */
  readmes: ReadmeDetailData[];
  /** 技术栈文件详细信息列表 */
  techStackFiles: TechStackFileData[];
  /** 时间分布统计数据 */
  timeStats: TimeStatsData[];
}

// ==================== API响应类型 ====================

/**
 * 扩展数据获取响应
 */
export interface ExtendedDataFetchResponse {
  /** 请求是否成功 */
  success: boolean;
  /** 扩展数据 (成功时) */
  data?: GitHubExtendedData;
  /** 错误信息 (失败时) */
  error?: string;
  /** 响应元数据 */
  metadata: {
    /** 处理时间 (毫秒) */
    processingTime: number;
    /** API调用次数 */
    apiCalls: number;
    /** 获取的数据量统计 */
    dataSize: {
      /** 最近更新仓库数量 */
      recentRepositories: number;
      /** 最受欢迎仓库数量 */
      popularRepositories: number;
      /** 提交数量 */
      commits: number;
      /** README数量 */
      readmes: number;
      /** 技术栈文件数量 */
      techStackFiles: number;
      /** 时间统计数量 */
      timeStats: number;
    };
  };
}

// ==================== 数据库存储类型 ====================

/**
 * 扩展数据更新状态
 */
export type ExtendedDataStatus =
  | "pending"
  | "updating"
  | "completed"
  | "failed";

/**
 * GitHub扩展数据数据库记录类型
 * 与 lib/db/schema.ts 中的 githubExtendedDatas 表结构保持同步
 */
export interface GitHubExtendedDataRecord {
  /** 记录ID */
  id: string;
  /** 用户ID */
  userId: string;

  // JSON存储的扩展数据
  /** 最近更新的仓库数据 (JSON字符串) */
  recentRepositoriesData: string | null;
  /** 最受欢迎的仓库数据 (JSON字符串) */
  popularRepositoriesData: string | null;
  /** 提交数据 (JSON字符串) */
  commitsData: string | null;
  /** README数据 (JSON字符串) */
  readmeData: string | null;
  /** 技术栈文件数据 (JSON字符串) */
  techStackFilesData: string | null;
  /** 时间统计数据 (JSON字符串) */
  timeStatsData: string | null;

  // 元数据
  /** 数据获取时间戳 */
  fetchedAt: number;
  /** 数据过期时间戳 */
  expiresAt: number;
  /** 更新状态 */
  updateStatus: ExtendedDataStatus;
  /** 错误信息 */
  errorMessage: string | null;

  // 统计信息
  /** 仓库总数量 */
  repositoriesCount: number;
  /** 提交数量 */
  commitsCount: number;
  /** README数量 */
  readmesCount: number;
  /** 技术栈文件数量 */
  techStackFilesCount: number;
  /** 时间统计数量 */
  timeStatsCount: number;

  // 时间戳
  /** 创建时间 */
  createdAt: number;
  /** 更新时间 */
  updatedAt: number;
}

/**
 * 扩展数据状态检查结果
 */
export interface ExtendedDataStatusInfo {
  /** 数据是否存在 */
  exists: boolean;
  /** 数据是否已过期 */
  expired: boolean;
  /** 是否需要更新 */
  needsUpdate: boolean;
  /** 最后获取时间戳 */
  lastFetchedAt?: number;
  /** 过期时间戳 */
  expiresAt?: number;
  /** 当前更新状态 */
  updateStatus?: ExtendedDataStatus;
  /** 数据是否完整（向后兼容：仅检查核心数据） */
  valid?: boolean;
  /** 具体问题描述数组 */
  issues?: string[];
  /** 核心数据是否有效（新增） */
  coreDataValid?: boolean;
  /** 时间统计数据是否有效（新增） */
  timeStatsValid?: boolean;
  /** 时间统计数据是否存在（新增） */
  timeStatsExists?: boolean;
  /** 时间统计数据最后一次获取时间（毫秒时间戳，可选） */
  timeStatsFetchedAt?: number;
  /** Time stats aggregate + per-repo summary */
  timeStatsSummary?: TimeStatsSummary;
  /** Multi-step fetch job status */
  timeStatsFetchStatus?: TimeStatsFetchJobStatus;
  /** Multi-step fetch progress */
  timeStatsFetchProgress?: TimeStatsFetchProgress;
  /** Frontend should POST /time-stats again to continue */
  timeStatsActionRequired?: "continue";
  /** 错误信息（如果更新失败） */
  errorMessage?: string;
}

// ==================== 分析错误处理类型 ====================

/**
 * 分析错误类型
 * 用于分类不同类型的分析错误
 */
export type GitHubAnalysisErrorType =
  | "data_insufficient"
  | "llm_error"
  | "parsing_error";

/**
 * GitHub 分析错误类
 */
export class GitHubAnalysisError extends Error {
  constructor(
    message: string,
    public readonly type: GitHubAnalysisErrorType,
    public readonly context: unknown
  ) {
    super(message);
    this.name = "GitHubAnalysisError";
  }
}

// ==================== 主分析器接口 ====================

/**
 * GitHub数据扩展分析器接口
 * 定义主分析器的核心方法
 */
export interface GitHubDataExpansionAnalyzer {
  /**
   * 分析GitHub扩展数据
   * @param extendedData 扩展数据
   * @returns 分析结果
   */
  analyze(extendedData: GitHubExtendedData): Promise<ExpansionAnalysisResult>;
}

// ==================== 数据转换工具 ====================

/**
 * 数据库记录转换为业务数据
 */
export function parseExtendedDataRecord(
  record: GitHubExtendedDataRecord
): GitHubExtendedData | null {
  try {
    // 优先使用新字段，如果不存在则尝试转换旧字段
    const recentRepositories = record.recentRepositoriesData
      ? JSON.parse(record.recentRepositoriesData)
      : [];

    const popularRepositories = record.popularRepositoriesData
      ? JSON.parse(record.popularRepositoriesData)
      : [];

    return {
      fetchedAt: record.fetchedAt,
      username: "", // 需要从用户表获取
      recentRepositories,
      popularRepositories,
      commits: JSON.parse(record.commitsData || "[]"),
      readmes: JSON.parse(record.readmeData || "[]"),
      techStackFiles: JSON.parse(record.techStackFilesData || "[]"),
      timeStats: JSON.parse(record.timeStatsData || "[]"),
    };
  } catch (error) {
    console.error("Failed to parse extended data record:", error);
    return null;
  }
}

/**
 * 业务数据转换为数据库存储格式
 */
export function serializeExtendedData(
  userId: string,
  data: GitHubExtendedData,
  expiresAt: number
): Omit<GitHubExtendedDataRecord, "id" | "createdAt" | "updatedAt"> {
  return {
    userId,
    recentRepositoriesData: JSON.stringify(data.recentRepositories),
    popularRepositoriesData: JSON.stringify(data.popularRepositories),
    commitsData: JSON.stringify(data.commits),
    readmeData: JSON.stringify(data.readmes),
    techStackFilesData: JSON.stringify(data.techStackFiles),
    timeStatsData: JSON.stringify(data.timeStats),
    fetchedAt: data.fetchedAt,
    expiresAt,
    updateStatus: "completed",
    errorMessage: null,
    repositoriesCount:
      data.recentRepositories.length + data.popularRepositories.length,
    commitsCount: data.commits.length,
    readmesCount: data.readmes.length,
    techStackFilesCount: data.techStackFiles.length,
    timeStatsCount: data.timeStats.length,
  };
}

// ==================== API 接口类型定义 ====================

/**
 * POST /api/github-extended 接口成功响应类型
 */
export interface ExtendedDataPostSuccessResponse {
  success: true;
  message: string;
  status: ExtendedDataStatusInfo;
  metadata: {
    processingTime: number;
    userId: string;
    timestamp: string;
    updateMethod: "forced_synchronous" | "conditional_synchronous";
    forceUpdate: boolean;
  };
}

/**
 * POST /api/github-extended 接口错误响应类型
 */
export interface ExtendedDataPostErrorResponse {
  success: false;
  error: string;
  status?: ExtendedDataStatusInfo;
  metadata: {
    processingTime: number;
    userId?: string;
    timestamp: string;
    errorDetails?: string;
  };
}

/**
 * POST /api/github-extended 接口响应联合类型
 */
export type ExtendedDataPostResponse =
  | ExtendedDataPostSuccessResponse
  | ExtendedDataPostErrorResponse;

/**
 * POST /api/github-extended 接口请求体类型
 */
export interface ExtendedDataPostRequestBody {
  forceUpdate?: boolean;
}

/**
 * 类型守卫函数：检查是否为成功响应
 */
export function isExtendedDataPostSuccess(
  response: ExtendedDataPostResponse
): response is ExtendedDataPostSuccessResponse {
  return response.success === true;
}

/**
 * 类型守卫函数：检查是否为错误响应
 */
export function isExtendedDataPostError(
  response: ExtendedDataPostResponse
): response is ExtendedDataPostErrorResponse {
  return response.success === false;
}
