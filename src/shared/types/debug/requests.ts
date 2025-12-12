/**
 * 调试模块请求类型定义
 *
 * 本文件定义了调试模块中使用的具体请求类型，用于替代 any 类型，
 * 提供类型安全的调试模块接口。
 *
 * 版本：V1.0 - 调试模块类型优化
 * 状态：新增文件，用于替代 any 类型
 */

import type { UserData } from "../core/user";
import type { GitHubExtendedData } from "../core/github";
import type {
  AnalyzerOutput,
  DebugDeepAnalysisOutput,
  WriterOutput,
  AnalyzerConfig,
} from "./modules";

// ==================== 基础请求类型 ====================

/**
 * 调试模块基础请求接口
 */
export interface DebugModuleRequest {
  /** 会话ID */
  sessionId: string;
  /** 模块类型 */
  moduleType: string;
  /** 请求时间戳 */
  timestamp: number;
  /** 请求版本 */
  version: string;
}

/**
 * 调试模块配置接口
 */
export interface DebugModuleConfig {
  /** 模块名称 */
  name: string;
  /** 模块版本 */
  version: string;
  /** 配置参数 */
  parameters: Record<string, unknown>;
  /** 是否启用 */
  enabled: boolean;
}

// ==================== 具体模块请求类型 ====================

/**
 * Analyzer 模块请求
 */
export interface AnalyzerRequest extends DebugModuleRequest {
  moduleType: "analyzer";
  /** GitHub 用户数据 */
  githubData: UserData;
  /** GitHub 扩展数据 */
  extendedData: GitHubExtendedData;
  /** 模块配置 */
  config?: DebugModuleConfig;
}

/**
 * DeepAnalysis 模块请求
 */
export interface DeepAnalysisRequest extends DebugModuleRequest {
  moduleType: "deep-analysis";
  /** 输入数据：Analyzer 输出 */
  inputData: AnalyzerOutput;
  /** 模块配置 */
  config?: DebugModuleConfig;
}

/**
 * Writer 模块请求
 */
export interface WriterRequest extends DebugModuleRequest {
  moduleType: "writer";
  /** GitHub 用户数据 */
  githubData: UserData;
  /** 输入数据 */
  inputData: {
    /** Analyzer 输出 */
    analyzerOutput: AnalyzerOutput;
    /** DeepAnalysis 输出 */
    deepAnalysisOutput: DebugDeepAnalysisOutput;
  };
  /** 模块配置 */
  config?: DebugModuleConfig;
}

/**
 * Critic 模块请求
 */
export interface CriticRequest extends DebugModuleRequest {
  moduleType: "critic";
  /** GitHub 用户数据 */
  githubData: UserData;
  /** 输入数据 */
  inputData: {
    /** Writer 输出 */
    writerOutput: WriterOutput;
    /** DeepAnalysis 输出 */
    deepAnalysisOutput: DebugDeepAnalysisOutput;
  };
  /** 模块配置 */
  config?: DebugModuleConfig;
}

// ==================== 统一请求类型 ====================

/**
 * 所有调试模块请求的联合类型
 */
export type DebugModuleRequestType =
  | AnalyzerRequest
  | DeepAnalysisRequest
  | WriterRequest
  | CriticRequest;

/**
 * 通用调试模块请求（用于向后兼容）
 */
export interface GenericDebugModuleRequest {
  /** 会话ID */
  sessionId: string;
  /** 模块类型 */
  moduleType?: string;
  /** GitHub 数据 */
  githubData?: UserData;
  /** 扩展数据 */
  extendedData?: GitHubExtendedData;
  /** 输入数据 */
  inputData?: unknown;
  /** 模块配置 */
  moduleConfig?: DebugModuleConfig | null;
  /** 请求时间戳 */
  timestamp?: number;
  /** 请求版本 */
  version?: string;
  /** 兼容性字段 */
  [key: string]: unknown;
}

/**
 * 向后兼容的调试模块请求（用于现有代码）
 */
export interface LegacyDebugModuleRequest {
  /** 会话ID */
  sessionId: string;
  /** GitHub 数据 */
  githubData?: UserData;
  /** 模块配置 */
  moduleConfig?: DebugModuleConfig | AnalyzerConfig | null;
  /** 输入数据 */
  inputData?: unknown;
  /** 兼容性字段 */
  [key: string]: unknown;
}

// ==================== 请求验证类型 ====================

/**
 * 请求验证结果
 */
export interface RequestValidationResult {
  /** 是否验证通过 */
  isValid: boolean;
  /** 验证错误信息 */
  errors: string[];
  /** 验证后的数据 */
  data?: DebugModuleRequestType;
}

/**
 * 请求验证器接口
 */
export interface RequestValidator<T extends DebugModuleRequestType> {
  /** 验证请求 */
  validate(request: unknown): RequestValidationResult;
  /** 获取验证模式 */
  getSchema(): unknown;
}

// ==================== 类型守卫函数 ====================

/**
 * 检查是否为 Analyzer 请求
 */
export function isAnalyzerRequestType(
  request: unknown
): request is AnalyzerRequest {
  return (
    typeof request === "object" &&
    request !== null &&
    "moduleType" in request &&
    (request as any).moduleType === "analyzer"
  );
}

/**
 * 检查是否为 DeepAnalysis 请求
 */
export function isDeepAnalysisRequestType(
  request: unknown
): request is DeepAnalysisRequest {
  return (
    typeof request === "object" &&
    request !== null &&
    "moduleType" in request &&
    (request as any).moduleType === "deep-analysis"
  );
}

/**
 * 检查是否为 Writer 请求
 */
export function isWriterRequestType(
  request: unknown
): request is WriterRequest {
  return (
    typeof request === "object" &&
    request !== null &&
    "moduleType" in request &&
    (request as any).moduleType === "writer"
  );
}

/**
 * 检查是否为 Critic 请求
 */
export function isCriticRequestType(
  request: unknown
): request is CriticRequest {
  return (
    typeof request === "object" &&
    request !== null &&
    "moduleType" in request &&
    (request as any).moduleType === "critic"
  );
}

/**
 * 检查是否为有效的调试模块请求
 */
export function isValidDebugModuleRequest(
  request: unknown
): request is DebugModuleRequestType {
  return (
    isAnalyzerRequestType(request) ||
    isDeepAnalysisRequestType(request) ||
    isWriterRequestType(request) ||
    isCriticRequestType(request)
  );
}

// ==================== 请求构建工具 ====================

/**
 * 构建 Analyzer 请求
 */
export function buildAnalyzerRequest(
  sessionId: string,
  githubData: UserData,
  extendedData: GitHubExtendedData,
  config?: DebugModuleConfig
): AnalyzerRequest {
  return {
    sessionId,
    moduleType: "analyzer",
    githubData,
    extendedData,
    config,
    timestamp: Date.now(),
    version: "1.0",
  };
}

/**
 * 构建 DeepAnalysis 请求
 */
export function buildDeepAnalysisRequest(
  sessionId: string,
  inputData: AnalyzerOutput,
  config?: DebugModuleConfig
): DeepAnalysisRequest {
  return {
    sessionId,
    moduleType: "deep-analysis",
    inputData,
    config,
    timestamp: Date.now(),
    version: "1.0",
  };
}

/**
 * 构建 Writer 请求
 */
export function buildWriterRequest(
  sessionId: string,
  githubData: UserData,
  analyzerOutput: AnalyzerOutput,
  deepAnalysisOutput: DebugDeepAnalysisOutput,
  config?: DebugModuleConfig
): WriterRequest {
  return {
    sessionId,
    moduleType: "writer",
    githubData,
    inputData: {
      analyzerOutput,
      deepAnalysisOutput,
    },
    config,
    timestamp: Date.now(),
    version: "1.0",
  };
}

/**
 * 构建 Critic 请求
 */
export function buildCriticRequest(
  sessionId: string,
  githubData: UserData,
  writerOutput: WriterOutput,
  deepAnalysisOutput: DebugDeepAnalysisOutput,
  config?: DebugModuleConfig
): CriticRequest {
  return {
    sessionId,
    moduleType: "critic",
    githubData,
    inputData: {
      writerOutput,
      deepAnalysisOutput,
    },
    timestamp: Date.now(),
    version: "1.0",
  };
}
