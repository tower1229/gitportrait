/**
 * AI 显示系统类型定义
 *
 * 包含：
 * - 自描述数据协议
 * - 显示类型和结果
 * - 显示上下文和样式
 *
 * 版本：V1.0 - 从 AdaptiveMetadataDisplayManager 迁移
 * 状态：核心显示类型定义
 */

import type { ModuleType } from "./core";

// =================================================================
// 自描述数据协议
// =================================================================

/**
 * 自描述数据协议 - 用于向后兼容
 * 数据可以携带自己的展示提示信息
 */
export interface SelfDescribingData {
  // 实际数据内容
  data: any;

  // 展示提示
  displayHints: {
    type?: DisplayType;
    title?: string;
    icon?: string;
    color?: string;
  };
}

// =================================================================
// 显示类型定义
// =================================================================

/**
 * 展示类型枚举 - 精简为三种基本类型
 */
export type DisplayType =
  | "text" // 纯文本内容
  | "code" // 代码内容
  | "json";

/**
 * 显示结果接口
 */
export interface DisplayResult {
  type: DisplayType;
  title: string;
  preview: string;
  content: {
    formatted: string;
    raw: any;
    structure?: any;
  };
  metadata: {
    confidence: number;
    processingTime?: number;
    dataSize: number;
    complexity: "simple" | "medium" | "complex";
    warnings?: string[];
  };
  styling?: {
    color?: string;
    bgColor?: string;
    borderColor?: string;
    textSize?: string;
    icon?: string;
  };
}

/**
 * 显示上下文接口
 */
export interface DisplayContext {
  stage?: string;
  moduleType?: ModuleType;
  timestamp?: number;
  sessionId?: string;
  metadata?: Record<string, any>;
  preferences?: {
    verbosity?: "minimal" | "standard" | "detailed";
    theme?: "light" | "dark";
  };
}

// =================================================================
// 工具类型
// =================================================================

/**
 * 批量显示项类型
 */
export interface BatchDisplayItem {
  data: any;
  context?: DisplayContext;
}

/**
 * 进度回调数据类型
 */
export type ProgressCallbackData = string | SelfDescribingData;
