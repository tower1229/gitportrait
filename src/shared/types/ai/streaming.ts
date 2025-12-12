/**
 * V6 流式日志系统统一类型定义
 *
 * 特性：
 * - 事件驱动的状态管理
 * - Stage名称完全自由化（支持中文、emoji、特殊字符）
 * - 统一的四模块支持（analyzer/strategist/writer/critic）
 * - 单一真相源架构
 *
 * 版本：V1.0 - AI 类型系统整合
 * 状态：流式系统类型定义
 */

// =================================================================
// 模块类型定义
// =================================================================

export type SupportedModuleType =
  | "analyzer"
  | "deep-analysis"
  | "writer"
  | "critic";

// =================================================================
// 统一事件类型系统
// =================================================================

/**
 * 核心事件类型 - 明确的状态表达，不依赖stage后缀
 */
export type StreamEventType =
  | "stage_start" // 阶段开始
  | "stage_progress" // 阶段进行中（带进度）
  | "stage_complete" // 阶段完成
  | "stage_error" // 阶段错误
  | "debug_start" // 调试开始
  | "debug_complete" // 调试完成
  | "debug_error" // 调试错误
  | "content_chunk";

/**
 * 流式错误处理器类型
 */
export type StreamErrorHandler = (error: Error, context?: any) => void;

/**
 * 流式完成处理器类型
 */
export type StreamCompleteHandler = (result: any, metadata?: any) => void;

/**
 * 流式事件监听器类型
 */
export type StreamEventListener = (event: StreamEvent) => void;

/**
 * 非阻塞流式事件发射器接口
 *
 * 核心设计理念：
 * - 替代 await 阻塞的流式方法
 * - 基于事件驱动的非阻塞架构
 * - 保持向后兼容性
 * - 支持实时流式输出传播
 */
export interface StreamingEventEmitter {
  /**
   * 发射内容块事件 - 替代 await 阻塞
   * @param content 流式内容
   * @param stage 阶段名称
   * @param metadata 可选元数据
   */
  emitChunk(content: string, stage: string, metadata?: any): void;

  /**
   * 发射进度事件
   * @param progress 进度百分比 (0-100)
   * @param message 进度描述
   * @param stage 阶段名称
   */
  emitProgress(progress: number, message: string, stage: string): void;

  /**
   * 发射阶段开始事件
   * @param stage 阶段名称
   * @param context 阶段上下文
   */
  emitStageStart(stage: string, context?: any): void;

  /**
   * 发射阶段完成事件
   * @param stage 阶段名称
   * @param result 阶段结果
   * @param metadata 结果元数据
   */
  emitStageComplete(stage: string, result: any, metadata?: any): void;

  /**
   * 发射错误事件
   * @param error 错误对象
   * @param stage 阶段名称
   * @param context 错误上下文
   */
  emitError(error: Error, stage: string, context?: any): void;

  /**
   * 注册事件监听器
   * @param listener 监听器函数
   */
  onEvent(listener: StreamEventListener): void;

  /**
   * 移除事件监听器
   * @param listener 监听器函数
   */
  offEvent(listener: StreamEventListener): void;

  /**
   * 获取当前状态
   */
  getState(): {
    currentStage: string;
    isComplete: boolean;
    hasError: boolean;
    progress: number;
  };
}

/**
 * 流式执行器接口
 * 替代传统的 await 阻塞方法
 */
export interface StreamingExecutor {
  /**
   * 执行流式任务
   * @param emitter 事件发射器
   * @param config 执行配置
   */
  execute(
    emitter: StreamingEventEmitter,
    config: StreamingExecutorConfig
  ): Promise<void>;
}

/**
 * 流式执行器配置
 */
export interface StreamingExecutorConfig {
  /** 初始阶段 */
  initialStage: string;
  /** 阶段配置 */
  stages: Record<string, StageConfig>;
  /** 错误处理策略 */
  errorHandling: "continue" | "stop" | "retry";
  /** 最大重试次数 */
  maxRetries: number;
  /** 超时设置（毫秒） */
  timeout: number;
}

/**
 * 阶段配置
 */
export interface StageConfig {
  /** 阶段名称 */
  name: string;
  /** 执行函数 */
  execute: (context: StageContext) => Promise<any>;
  /** 进度报告间隔（毫秒） */
  progressInterval?: number;
  /** 超时设置（毫秒） */
  timeout?: number;
}

// =================================================================
// 事件元数据和上下文
// =================================================================

/**
 * 流式事件元数据接口
 */
export interface StreamEventMetadata {
  /** 事件ID */
  id: string;
  /** 会话ID */
  sessionId: string;
  /** 模块类型 */
  moduleType: SupportedModuleType;
  /** 阶段名称 */
  stage: string;
  /** 时间戳 */
  timestamp: number;
  /** 进度百分比 (0-100) */
  progress?: number;
  /** 上下文数据 */
  contextData?: Record<string, any>;
  /** 自定义元数据 */
  custom?: Record<string, any>;
}

/**
 * 阶段上下文接口
 */
export interface StageContext {
  /** 当前阶段名称 */
  stage: string;
  /** 阶段输入数据 */
  input: any;
  /** 阶段配置 */
  config: StageConfig;
  /** 事件发射器 */
  emitter: StreamingEventEmitter;
  /** 共享上下文数据 */
  shared: Record<string, any>;
  /** 阶段开始时间 */
  startTime: number;
  /** 阶段状态 */
  status: "pending" | "running" | "completed" | "failed";
  /** 阶段进度 (0-100) */
  progress: number;
  /** 阶段结果 */
  result?: any;
  /** 阶段结束时间 */
  endTime?: number;
  /** 阶段错误 */
  error?: Error;
}

/**
 * 生命周期事件监听器
 */
export interface LifecycleEventListener {
  /** 阶段开始 */
  onStageStart?: (context: StageContext) => void;
  /** 阶段进行中 */
  onStageProgress?: (context: StageContext, progress: number) => void;
  /** 阶段完成 */
  onStageComplete?: (context: StageContext, result: any) => void;
  /** 阶段错误 */
  onStageError?: (context: StageContext, error: Error) => void;
  /** 所有阶段完成 */
  onAllStagesComplete?: (results: Record<string, any>) => void;
}

// =================================================================
// 核心事件接口
// =================================================================

/**
 * 基础流式事件接口
 */
export interface StreamEvent {
  /** 事件类型 */
  eventType: StreamEventType;
  /** 事件ID */
  id: string;
  /** 会话ID */
  sessionId: string;
  /** 模块类型 */
  moduleType: SupportedModuleType;
  /** 阶段名称 */
  stage: string;
  /** 事件数据 */
  data: any;
  /** 事件内容 */
  content?: string;
  /** 是否完成 */
  isComplete?: boolean;
  /** 进度百分比 */
  progress?: number;
  /** 时间戳 */
  timestamp: number;
  /** 元数据 */
  metadata?: StreamEventMetadata;
}

/**
 * 分析器流式事件
 */
export interface AnalyzerStreamEvent extends StreamEvent {
  moduleType: "analyzer";
  data: {
    analysisItems: any[];
    progress: number;
    currentItem?: string;
  };
}

/**
 * 深度分析流式事件
 */
export interface DeepAnalysisStreamEvent extends StreamEvent {
  moduleType: "deep-analysis";
  data: {
    insight?: string;
    portrait?: string;
    progress: number;
    currentStep: "insight" | "gaze";
  };
}

/**
 * 写作器流式事件
 */
export interface WriterStreamEvent extends StreamEvent {
  moduleType: "writer";
  data: {
    generatedText: string;
    progress: number;
    currentSection?: string;
  };
}

/**
 * 评论器流式事件
 */
export interface CriticStreamEvent extends StreamEvent {
  moduleType: "critic";
  data: {
    feedback: string;
    score: number;
    progress: number;
    currentAspect?: string;
  };
}

// =================================================================
// 进度报告类型
// =================================================================

/**
 * 流式进度回调类型
 */
export type StreamingProgressCallback = (
  stage: string,
  progress: number,
  message: string,
  data?: any
) => void;

/**
 * 流式事件数据（向后兼容）
 * @deprecated 使用 StreamEventMetadata 替代
 */
export type StreamEventData = StreamEventMetadata;

// =================================================================
// 工具函数
// =================================================================

/**
 * 创建流式事件
 */
export function createStreamEvent(
  eventType: StreamEventType,
  moduleType: SupportedModuleType,
  stage: string,
  data: any,
  sessionId: string,
  metadata?: Partial<StreamEventMetadata>
): StreamEvent {
  const timestamp = Date.now();
  const id = `${moduleType}_${stage}_${timestamp}`;

  return {
    eventType,
    id,
    sessionId,
    moduleType,
    stage,
    data,
    timestamp,
    metadata: {
      id,
      sessionId,
      moduleType,
      stage,
      timestamp,
      ...metadata,
    },
  };
}

/**
 * 验证流式事件
 */
export function validateStreamEvent(
  event: Partial<StreamEvent>
): event is StreamEvent {
  return (
    event.eventType !== undefined &&
    event.moduleType !== undefined &&
    event.stage !== undefined &&
    event.data !== undefined &&
    event.timestamp !== undefined
  );
}
