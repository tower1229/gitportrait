/**
 * GitHub 扩展数据服务模块统一导出
 * 按功能分组导出各个子模块
 */

// 核心服务类
export { GitHubExtendedService, githubExtendedService } from "./core-service";

// 状态管理
export {
  checkExtendedDataStatus,
  markAsUpdating,
  markAsFailed,
  waitForUpdateCompletion,
} from "./status-manager";

// 分析功能
export { AnalysisManager } from "./analysis-manager";

// 存储管理
export { saveExtendedData, getExtendedDataFromDb } from "./storage-manager";

// 缓存管理
export {
  getFromCache,
  setToCache,
  updateCacheAsync,
  deleteFromCache,
} from "./cache-manager";

// 更新机制
export { updateExtendedDataInBackground } from "./update-manager";

// 序列化工具
export {
  serializeExtendedData,
  serializeAnalysisResult,
  deserializeExtendedData,
  enrichExtendedDataWithAnalysis,
} from "./serialization-utils";

// 类型定义
export type {
  GitHubExtendedData,
  ExpansionAnalysisResult,
  ExtendedDataStatusInfo,
} from '@/types';
