/**
 * AI 调试适配器类型定义
 *
 * 用于调试平台的模块输出类型适配
 * 提供调试界面所需的标准化输出格式
 *
 * 版本：V1.0 - AI 类型系统整合
 * 状态：调试适配器类型定义
 */

import type { QualityDimensions, AnalysisItem } from "./core";

// =================================================================
// 基础模块输出接口
// =================================================================

/**
 * 基础模块输出接口
 */
export interface ModuleOutput {
  status: "success" | "error";
  content: any;
  error_details?: string;
  processing_time?: number;
  confidence?: number;
  metadata?: Record<string, any>;
}

// =================================================================
// 调试版本的模块输出接口
// =================================================================

/**
 * 调试版本的分析器输出接口
 */
export interface DebugAnalyzerOutput {
  status: "success" | "error";
  content: AnalysisItem[];
  processing_time?: number;
  metadata?: Record<string, any>;
}

/**
 * 调试版本的深度分析输出接口
 */
export interface DebugDeepAnalysisOutput {
  status: "success" | "error";
  content: {
    insight: string;
    portrait: string;
  };
  processing_time?: number;
  metadata?: Record<string, any>;
}

/**
 * 调试版本的写作器输出接口
 */
export interface DebugWriterOutput {
  status: "success" | "error";
  content: {
    generatedText: string;
    usedTemplate: string;
    iterations?: number;
    qualityScore?: number;
  };
  processing_time?: number;
  metadata?: Record<string, any>;
}

/**
 * 调试版本的评论器输出接口
 */
export interface DebugCriticOutput {
  status: "success" | "error";
  content: {
    overallScore: number;
    dimensions: QualityDimensions;
    assessment: string;
    suggestions: string[];
    needsOptimization: boolean;
    standardizedGrade: "A" | "B" | "C" | "D" | "F";
  };
  processing_time?: number;
  metadata?: Record<string, any>;
}

// =================================================================
// 调试会话类型
// =================================================================

/**
 * 调试模块配置
 */
export interface DebugModuleConfig {
  timeout: number;
  retries: number;
  enableLogging: boolean;
}

/**
 * 调试平台工具类型
 */
export interface DebugValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
}

/**
 * 导出适配器函数类型
 */
export type DebugAdapterFunction<T, R> = (
  input: T,
  config?: DebugModuleConfig
) => R;
