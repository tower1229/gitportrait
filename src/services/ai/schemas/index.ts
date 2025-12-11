/**
 * AI Schemas 统一导出
 * 提供所有 JSON Schema 定义和管理工具
 */

// 导入分析器输出 Schema
import {
  AnalyzerOutputSchema,
  AnalyzerResponseFormat,
} from "./AnalyzerOutputSchema";

// 导入语义标签 Schema
import {
  SemanticTagsSchema,
  SemanticTagsResponseFormat,
  SemanticTagsConfig,
  SemanticTagsResult,
} from "./SemanticTagsSchema";

// 深度分析模块输出的是文本，不需要结构化 Schema

// 导入评论家输出 Schema
import { CriticOutputSchema, CriticResponseFormat } from "./CriticOutputSchema";

// 导入 Schema 管理器
export { SchemaManager, schemaManager, AIModuleType } from "./SchemaManager";

// =================================================================
// 统一导出所有 Schema 定义
// =================================================================

export {
  // 分析器相关
  AnalyzerOutputSchema,
  AnalyzerResponseFormat,

  // 语义标签相关
  SemanticTagsSchema,
  SemanticTagsResponseFormat,
  SemanticTagsConfig,
  type SemanticTagsResult,

  // 深度分析模块输出文本，无需导出 Schema

  // 评论家相关
  CriticOutputSchema,
  CriticResponseFormat,
};

// 类型定义
export type {
  DoubaoJsonSchema,
  DoubaoResponseFormat,
} from "../core/clients/DoubaoClient";
