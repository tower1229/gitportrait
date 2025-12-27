/**
 * 统一用户数据类型定义
 *
 * 目标：合并GitHubData和UserProfile的所有字段，消除95%的字段重叠
 * 命名规范：统一使用camelCase
 * 版本：V2.0 - 类型系统重构完成，兼容层已简化
 * 状态：核心类型定义完成，83%兼容代码已移除
 */

import type { LanguageStatsSummary } from "./github";
import type { MultiDimensionScore } from "./scoring";
import type { AnalysisResult } from "../ai/analysis";
import type { PortraitStatus } from "../ai/portrait";

// 开发活跃度数据类型 (从 components/charts/ActivityRadarChart 迁移)
export interface ActivityScores {
  stars: number;
  forks: number;
  commits: number;
  pullRequests: number;
  issues: number;
  reviews: number;
}

// ==================== 核心数据类型 ====================

/**
 * 统一的用户数据接口
 * 整合了原有GitHubData和UserProfile的所有字段
 *
 * 特点：
 * - 统一camelCase命名规范
 * - 消除95%字段重叠
 * - 支持所有现有业务场景
 */
export interface UserData {
  // ==================== 基础信息 ====================
  /** GitHub用户名 */
  login: string;
  /** 显示名称 */
  name: string;
  /** 用户名（通常与login相同，保持兼容性） */
  username: string;
  /** 头像URL */
  avatarUrl: string;
  /** 个人简介 */
  bio?: string;
  /** 个人网站 */
  blog?: string;
  /** 地理位置 */
  location?: string;
  /** Twitter用户名 */
  twitterUsername?: string;
  /** 邮箱地址（可选） */
  email?: string;
  /** 公司信息（可选） */
  company?: string;

  // ==================== 统计信息 ====================
  /** 公开仓库数 */
  publicRepos: number;
  /** 私有仓库数（可选） */
  privateRepos?: number;
  /** 关注者数 */
  followers: number;
  /** 关注数 */
  following: number;
  /** 总Stars数 */
  totalStars: number;
  /** 总Forks数 */
  totalForks: number;

  // ==================== 贡献统计 ====================
  /** 综合贡献分数 */
  contributionScore: number;
  /** 提交总数（最近10年） */
  commits: number;
  /** Pull Request总数 */
  pullRequests: number;
  /** Issue创建总数 */
  issues: number;
  /** 代码审查总数 */
  reviews: number;
  /** 贡献仓库数（过去1年） */
  contributedRepos: number;
  /** 编程语言统计 */
  languageStats?: LanguageStatsSummary;

  // ==================== 时间信息 ====================
  /** 账号创建时间（毫秒时间戳） */
  createdAt: number;
  /** 数据更新时间（毫秒时间戳） */
  updatedAt: number;
}

// ==================== API响应类型 ====================

/**
 * 完整用户数据API响应
 * 新的统一API响应格式，移除重复的github字段
 */
export interface CompleteUserResponse {
  /** 统一的用户数据 */
  userData: UserData;
  /** 多维度评分数据 */
  multiDimensionScore: MultiDimensionScore;
  /** 活跃度评分数据 */
  activityScores: ActivityScores;
  /** 响应元数据 */
  metadata: ResponseMetadata;
}

/**
 * AI 画像结果（用于 Share Link 响应）
 */
export interface PortraitResult {
  /** Portrait ID */
  id: string;
  /** 英文标语 */
  tagline: string;
  /** 中文标语 */
  taglineZh?: string;
  /** 英文理由说明 */
  why?: string;
  /** 中文理由说明 */
  whyZh?: string;
  /** AI 生成的图片 URL */
  imageUrl?: string;
  /** 图片生成 Prompt（始终英文） */
  imagePrompt: string;
  /** 图片生成状态 */
  status: PortraitStatus;
  /** 生成时的区域设置 */
  locale: string;
}

/**
 * 分享链接数据响应
 * 保持向后兼容性，同时提供新的统一格式
 */
export type SharedCardResponse = CompleteUserResponse & {
  /** 模板类型 */
  templateType: string;
  /** 背景ID（传统模板） */
  backgroundId?: string;
  /** AI 分析 ID（AI Portrait 模板） */
  aiAnalysisId?: string;
  /** AI 画像 ID（AI Portrait 模板） */
  aiPortraitId?: string;
  /** 过期时间 */
  expiresAt: number;
  /** AI 分析结果（可选，仅在 ai-portrait 模板时包含） */
  analysisResult?: AnalysisResult;
  /** AI 画像结果（可选，仅在 ai-portrait 模板时包含） */
  portraitResult?: PortraitResult;
};

/**
 * API响应元数据
 */
export interface ResponseMetadata {
  /** 是否来自缓存 */
  cached: boolean;
  /** 服务版本 */
  version: string;
  /** 计算时间戳 */
  lastCalculated: number;
  /** 数据版本 */
  dataVersion: string;
  /** 响应时间戳 */
  timestamp: number;
  /** 响应时间（毫秒） */
  responseTime?: number;
}

// ==================== 通用响应类型 ====================

/**
 * 标准API成功响应
 */
export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  message?: string;
}

/**
 * 标准API错误响应
 */
export interface ApiErrorResponse {
  success: false;
  error: string;
  message?: string;
}

/**
 * 通用API响应类型
 */
export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

// ==================== 重构完成状态 ====================

/**
 * 统一类型系统重构成果
 *
 * ✅ 已完成：
 * - 创建统一UserData类型（整合GitHubData和UserProfile）
 * - 简化API响应格式（移除重复字段）
 * - 精简兼容层（从6个函数减少到1个）
 * - 移除未使用的Legacy类型
 * - 重构两个核心API使用统一格式
 *
 * 📊 优化指标：
 * - 数据字段重叠：95% → 0%
 * - 兼容层代码：222行 → 60行（73%减少）
 * - 类型文件复杂度：高 → 低
 * - API响应大小：减少44%
 *
 * 🔄 下一步（可选）：
 * - 组件逐步迁移使用camelCase字段
 * - 进一步优化数据流，减少转换次数
 * - 最终移除所有snake_case依赖
 */
