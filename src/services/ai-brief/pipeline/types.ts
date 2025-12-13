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

export type PipelineStatus =
  | "idle"
  | "running"
  | "completed"
  | "failed";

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
  codeArchitect: { score: number; percentage: number };
  communityBuilder: { score: number; percentage: number };
  openSourcePioneer: { score: number; percentage: number };
  innovationExplorer: { score: number; percentage: number };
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

export interface WriterOutput {
  tagline: string;
  why: string;
  imagePrompt: string;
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

export interface BriefResult {
  tagline: string;
  why: string;
  imagePrompt: string;
  promptVersion: string;
  locale: "en" | "zh";
}

