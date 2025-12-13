/**
 * Streaming Service
 *
 * Converts pipeline progress to SSE events.
 * Used for real-time progress display in the frontend.
 */

import type { StageProgress, BriefResult } from "./pipeline/types";

/**
 * SSE Event Types
 */
export type SSEEventType =
  | "stage_start"
  | "stage_progress"
  | "stage_complete"
  | "content_chunk"
  | "complete"
  | "error";

/**
 * SSE Event Structure
 */
export interface SSEEvent {
  type: SSEEventType;
  stage: string;
  data: {
    content?: string;
    progress?: number;
    metadata?: Record<string, unknown>;
    error?: string;
  };
  timestamp: number;
  sessionId: string;
}

/**
 * Streaming Service
 *
 * Manages SSE event creation and formatting for pipeline progress.
 */
export class StreamingService {
  private readonly sessionId: string;
  private currentStage: string = "";
  private stageStartTimes: Map<string, number> = new Map();

  constructor(sessionId?: string) {
    this.sessionId = sessionId || crypto.randomUUID();
  }

  /**
   * Get session ID
   */
  getSessionId(): string {
    return this.sessionId;
  }

  /**
   * Create an SSE event
   */
  createEvent(
    type: SSEEventType,
    stage: string,
    data: SSEEvent["data"]
  ): SSEEvent {
    return {
      type,
      stage,
      data,
      timestamp: Date.now(),
      sessionId: this.sessionId,
    };
  }

  /**
   * Create stage start event
   */
  createStageStart(stage: string, message?: string): SSEEvent {
    this.currentStage = stage;
    this.stageStartTimes.set(stage, Date.now());

    return this.createEvent("stage_start", stage, {
      progress: this.getStageBaseProgress(stage),
      metadata: { message },
    });
  }

  /**
   * Create stage progress event
   */
  createStageProgress(progress: StageProgress): SSEEvent {
    return this.createEvent("stage_progress", progress.stage, {
      progress: progress.progress,
      metadata: {
        message: progress.message,
        data: progress.data,
      },
    });
  }

  /**
   * Create stage complete event
   */
  createStageComplete(stage: string, metadata?: Record<string, unknown>): SSEEvent {
    const startTime = this.stageStartTimes.get(stage);
    const duration = startTime ? Date.now() - startTime : 0;

    return this.createEvent("stage_complete", stage, {
      progress: this.getStageEndProgress(stage),
      metadata: {
        duration,
        ...metadata,
      },
    });
  }

  /**
   * Create content chunk event (for streaming text)
   */
  createContentChunk(content: string, progress?: number): SSEEvent {
    return this.createEvent("content_chunk", this.currentStage, {
      content,
      progress,
    });
  }

  /**
   * Create complete event
   */
  createCompleteEvent(result: BriefResult): SSEEvent {
    const totalDuration = Array.from(this.stageStartTimes.values()).reduce(
      (min, time) => Math.min(min, time),
      Date.now()
    );

    return this.createEvent("complete", "done", {
      progress: 100,
      metadata: {
        tagline: result.tagline,
        why: result.why,
        imagePrompt: result.imagePrompt,
        promptVersion: result.promptVersion,
        locale: result.locale,
        totalDuration: Date.now() - totalDuration,
      },
    });
  }

  /**
   * Create error event
   */
  createErrorEvent(error: string, stage?: string): SSEEvent {
    return this.createEvent("error", stage || this.currentStage || "unknown", {
      error,
      progress: 0,
    });
  }

  /**
   * Serialize event for SSE transmission
   */
  static serialize(event: SSEEvent): string {
    return JSON.stringify(event);
  }

  /**
   * Get base progress for stage
   */
  private getStageBaseProgress(stage: string): number {
    switch (stage) {
      case "analyzer":
        return 0;
      case "deepAnalyzer":
        return 33;
      case "writer":
        return 66;
      default:
        return 0;
    }
  }

  /**
   * Get end progress for stage
   */
  private getStageEndProgress(stage: string): number {
    switch (stage) {
      case "analyzer":
        return 33;
      case "deepAnalyzer":
        return 66;
      case "writer":
        return 100;
      default:
        return 100;
    }
  }
}

