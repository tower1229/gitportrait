/**
 * 排行榜相关类型定义
 *
 * 本文件定义了排行榜系统中使用的类型，用于替代组件中的 any 类型，
 * 提供类型安全的排行榜接口。
 *
 * 版本：V1.0 - 排行榜类型优化
 * 状态：新增文件，用于替代 any 类型
 */

import type { UserData } from "./user";
import type { MultiDimensionScore } from "./scoring";

// ==================== 排行榜项目类型 ====================

/**
 * 排行榜项目接口
 */
export interface LeaderboardItem {
  /** 排名 */
  rank: number;
  /** 用户ID */
  userId: string;
  /** 用户名 */
  username: string;
  /** 显示名称 */
  displayName: string | null;
  /** 头像URL */
  avatarUrl: string;
  /** 贡献分数 */
  contributionScore: number;
  /** 贡献等级 */
  contributionGrade: string;
}

/**
 * 当前用户信息
 */
export interface CurrentUser {
  /** 排名 */
  rank: number;
  /** 用户ID */
  userId: string;
  /** 用户名 */
  username: string;
  /** 显示名称 */
  displayName: string;
  /** 头像URL */
  avatarUrl: string;
  /** 贡献分数 */
  contributionScore: number;
  /** 贡献等级 */
  contributionGrade: string;
}

/**
 * 排行榜数据
 */
export interface LeaderboardData {
  /** 排行榜项目列表 */
  items: LeaderboardItem[];
  /** 当前用户信息 */
  currentUser?: CurrentUser;
  /** 总用户数 */
  totalUsers: number;
  /** 最后更新时间 */
  lastUpdated: string;
  /** 分页信息 */
  pagination?: {
    /** 当前页 */
    currentPage: number;
    /** 每页大小 */
    pageSize: number;
    /** 总页数 */
    totalPages: number;
  };
}

// ==================== 排行榜 API 类型 ====================

/**
 * 排行榜 API 响应
 */
export interface LeaderboardAPIResponse {
  /** 是否成功 */
  success: boolean;
  /** 排行榜数据 */
  data: LeaderboardData;
  /** 错误信息 */
  error?: string;
  /** 响应元数据 */
  metadata?: {
    /** 生成时间 */
    generatedAt: string;
    /** 缓存状态 */
    cached: boolean;
    /** 处理时间 */
    processingTime: number;
  };
}

/**
 * 排行榜请求参数
 */
export interface LeaderboardRequestParams {
  /** 页码 */
  page?: number;
  /** 每页大小 */
  pageSize?: number;
  /** 排序字段 */
  sortBy?: "totalScore" | "rank" | "lastUpdated";
  /** 排序方向 */
  sortOrder?: "asc" | "desc";
  /** 过滤条件 */
  filters?: {
    /** 最小分数 */
    minScore?: number;
    /** 最大分数 */
    maxScore?: number;
    /** 等级过滤 */
    grade?: string;
    /** 是否活跃 */
    isActive?: boolean;
  };
}

// ==================== 排行榜统计类型 ====================

/**
 * 排行榜统计信息
 */
export interface LeaderboardStats {
  /** 总用户数 */
  totalUsers: number;
  /** 活跃用户数 */
  activeUsers: number;
  /** 平均分数 */
  averageScore: number;
  /** 最高分数 */
  highestScore: number;
  /** 最低分数 */
  lowestScore: number;
  /** 分数分布 */
  scoreDistribution: {
    /** S级用户数 */
    sGrade: number;
    /** A级用户数 */
    aGrade: number;
    /** B级用户数 */
    bGrade: number;
    /** C级用户数 */
    cGrade: number;
    /** D级用户数 */
    dGrade: number;
  };
  /** 更新时间 */
  lastUpdated: number;
}

/**
 * 排行榜趋势数据
 */
export interface LeaderboardTrends {
  /** 趋势周期 */
  period: "daily" | "weekly" | "monthly";
  /** 趋势数据点 */
  dataPoints: Array<{
    /** 时间点 */
    timestamp: number;
    /** 活跃用户数 */
    activeUsers: number;
    /** 平均分数 */
    averageScore: number;
    /** 新用户数 */
    newUsers: number;
  }>;
}

// ==================== 排行榜组件 Props 类型 ====================

/**
 * 排行榜客户端组件 Props
 */
export interface LeaderboardClientProps {
  /** 排行榜数据 */
  leaderboard: LeaderboardItem[];
  /** 当前用户信息 */
  currentUser?: CurrentUser;
  /** 总用户数 */
  totalUsers: number;
  /** 最后更新时间 */
  lastUpdated: string;
}

/**
 * 排行榜项目组件 Props
 */
export interface LeaderboardItemProps {
  /** 排行榜项目 */
  item: LeaderboardItem;
  /** 索引位置 */
  index: number;
  /** 是否为当前用户 */
  isCurrentUser: boolean;
}

/**
 * 当前用户排名组件 Props
 */
export interface CurrentUserRankProps {
  /** 当前用户信息 */
  currentUser: CurrentUser;
  /** 总用户数 */
  totalUsers: number;
}

// ==================== 类型守卫函数 ====================

/**
 * 检查是否为排行榜项目
 */
export function isLeaderboardItem(item: unknown): item is LeaderboardItem {
  return (
    typeof item === "object" &&
    item !== null &&
    "userId" in item &&
    "userData" in item &&
    "multiDimensionScore" in item &&
    "rank" in item &&
    "totalScore" in item &&
    "grade" in item
  );
}

/**
 * 检查是否为当前用户信息
 */
export function isCurrentUser(user: unknown): user is CurrentUser {
  return (
    typeof user === "object" &&
    user !== null &&
    "userId" in user &&
    "username" in user &&
    "avatarUrl" in user &&
    "isOnLeaderboard" in user
  );
}

/**
 * 检查是否为排行榜数据
 */
export function isLeaderboardData(data: unknown): data is LeaderboardData {
  return (
    typeof data === "object" &&
    data !== null &&
    "items" in data &&
    "totalUsers" in data &&
    "lastUpdated" in data &&
    Array.isArray((data as any).items)
  );
}

// ==================== 工具函数 ====================

/**
 * 计算用户等级
 */
export function calculateGrade(score: number): string {
  if (score >= 90) return "S";
  if (score >= 80) return "A";
  if (score >= 70) return "B";
  if (score >= 60) return "C";
  return "D";
}

/**
 * 格式化分数
 */
export function formatScore(score: number): string {
  return score.toFixed(1);
}

/**
 * 格式化排名
 */
export function formatRank(rank: number): string {
  if (rank === 1) return "🥇";
  if (rank === 2) return "🥈";
  if (rank === 3) return "🥉";
  return `#${rank}`;
}

/**
 * 检查用户是否活跃
 */
export function isUserActive(lastUpdated: number): boolean {
  const now = Date.now();
  const oneWeek = 7 * 24 * 60 * 60 * 1000;
  return now - lastUpdated < oneWeek;
}
