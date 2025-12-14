/**
 * AI Brief Pipeline - Type Definitions
 *
 * Types for the three-stage pipeline:
 * 1. Analyzer - Structured data analysis
 * 2. DeepAnalyzer - Insights and portrait generation
 * 3. Writer - Tagline and image prompt generation
 */

// =================================================================
// Pipeline Stage Types
// =================================================================

export type PipelineStage = "analyzer" | "deepAnalyzer" | "writer";

export type PipelineStatus = "idle" | "running" | "completed" | "failed";

// =================================================================
// Input Types
// =================================================================

/**
 * GitHub user data input for analysis
 */
export interface GitHubUserInput {
  login: string;
  name?: string;
  bio?: string;
  location?: string;
  blog?: string;
  publicRepos: number;
  followers: number;
  following: number;
  totalStars: number;
  totalForks: number;
  commits: number;
  pullRequests: number;
  issues: number;
  reviews: number;
  contributedRepos: number;
  languageStats?: Record<string, number>;
  userCreatedAt: number;
}

/**
 * Multi-dimension score input
 */
export interface MultiDimensionScoreInput {
  /** Code Architect score (commitScore from API) */
  commitScore: number;
  /** Community Builder score (collaborationScore from API) */
  collaborationScore: number;
  /** Open Source Pioneer score (influenceScore from API) */
  influenceScore: number;
  /** Innovation Explorer score (explorationScore from API) */
  explorationScore: number;
  /** Overall grade */
  overallGrade?: string;
  /** Total score */
  totalScore?: number;
}

/**
 * Complete pipeline input
 */
export interface PipelineInput {
  userData: GitHubUserInput;
  scores: MultiDimensionScoreInput;
  locale?: "en" | "zh";
}

// =================================================================
// Analyzer Output
// =================================================================

export interface MetricHighlight {
  metric: string;
  value: number;
  significance: string;
}

export interface AnalyzerOutput {
  highlights: MetricHighlight[];
  primaryStrength: string;
  techProfile: string;
  activityPattern: string;
  communityRole: string;
}

// =================================================================
// Deep Analyzer Output
// =================================================================

export interface Insight {
  type: "strength" | "unique" | "potential";
  title: string;
  description: string;
  evidence: string[];
}

export interface DeepAnalyzerOutput {
  insights: Insight[];
  portrait: string;
  persona: string;
  uniqueTraits: string[];
}

// =================================================================
// Writer Output
// =================================================================

/**
 * Bilingual text content
 */
export interface BilingualText {
  en: string;
  zh: string;
}

export interface WriterOutput {
  /** Bilingual tagline */
  tagline: BilingualText;
  /** Bilingual explanation */
  why: BilingualText;
  /** Image prompt (always English for AI image generation) */
  imagePrompt: string;
  /** Prompt version identifier */
  promptVersion: string;
}

// =================================================================
// Pipeline Output
// =================================================================

export interface PipelineOutput {
  status: "success" | "failed";
  analyzer?: AnalyzerOutput;
  deepAnalyzer?: DeepAnalyzerOutput;
  writer?: WriterOutput;
  error?: string;
  processingTime: number;
}

// =================================================================
// Progress Reporting
// =================================================================

export interface StageProgress {
  stage: PipelineStage;
  progress: number; // 0-100
  message?: string;
  data?: unknown;
}

export type ProgressCallback = (progress: StageProgress) => void;

// =================================================================
// Brief Result (Final Output for Database)
// =================================================================

/**
 * Brief result with bilingual content
 */
export interface BriefResult {
  /** English tagline */
  tagline: string;
  /** Chinese tagline */
  taglineZh: string;
  /** English explanation */
  why: string;
  /** Chinese explanation */
  whyZh: string;
  /** Image prompt (always English) */
  imagePrompt: string;
  /** Prompt version */
  promptVersion: string;
  /** Locale preference */
  locale?: "en" | "zh";
}
