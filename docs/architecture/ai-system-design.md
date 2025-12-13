# AI System Architecture Design (v2)

| Field   | Value                                    |
| ------- | ---------------------------------------- |
| Version | 1.0                                      |
| Status  | Draft → PRD-00 Infrastructure Ready      |
| Date    | 2025-12-13                               |
| Author  | Architect                                |
| Scope   | Multi-Provider AI + Pipeline + Streaming |

> **PRD-00 Status Update (2025-12-13)**
>
> The infrastructure layer required by this design is now in place:
>
> - ✅ `ai_portraits` table defined in `src/services/db/schema.ts`
> - ✅ `user_quotas` table for image generation limits
> - ✅ `GEMINI_API_KEY` binding configured in worker
> - ✅ ESLint rule preventing `process.env` usage
> - ✅ Legacy AI code marked for rewrite in PRD-05
>
> Next: PRD-05 (AI Brief) will implement the core architecture defined here.

---

## 1. Executive Summary

This document describes the technical architecture for GitPortrait v2's AI system. The goal is to build a **maintainable, extensible AI infrastructure** that serves as the foundation for all AI capabilities in the project.

### Core Deliverables (3 pillars)

1. **Multi-Provider AI Client** - A unified interface supporting dual LLM providers (**OpenRouter + Vercel AI Gateway**) with runtime configuration injection (no `process.env`)
2. **Pipeline Orchestrator** - A modular workflow engine: `Analyzer → DeepAnalyzer → Writer` with clear data contracts between stages
3. **Streaming Event System** - Real-time progress and content streaming via SSE, compatible with Cloudflare Workers

### Key Constraints

- **No `process.env`**: All configuration must be injected via Hono's `c.env` (Cloudflare bindings)
- **Edge Runtime Compatible**: Must work within Cloudflare Workers' execution model (no Node.js APIs)
- **Maintainability First**: Clean separation of concerns; easy to add new providers/modules
- **Fail Fast**: No silent degradation; explicit errors with actionable messages

---

## 2. Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────────┐
│                           API Layer (Hono)                               │
│  POST /api/ai/brief/trigger  |  GET /api/ai/brief/status  |  SSE stream │
└─────────────────────────────────┬───────────────────────────────────────┘
                                  │
                                  ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                      AI Service Layer                                    │
│  ┌──────────────────────────────────────────────────────────────────┐   │
│  │                   AIBriefService                                  │   │
│  │  - Orchestrates the full pipeline                                │   │
│  │  - Manages state (generating/ready/failed)                       │   │
│  │  - Handles streaming event emission                              │   │
│  └──────────────────────────────────────────────────────────────────┘   │
│                                  │                                       │
│                                  ▼                                       │
│  ┌──────────────────────────────────────────────────────────────────┐   │
│  │                   PipelineOrchestrator                            │   │
│  │  - Executes: Analyzer → DeepAnalyzer → Writer                    │   │
│  │  - Propagates streaming events                                   │   │
│  │  - Manages module lifecycle                                      │   │
│  └──────────────────────────────────────────────────────────────────┘   │
│                                  │                                       │
│         ┌────────────────────────┼────────────────────────┐             │
│         ▼                        ▼                        ▼             │
│  ┌─────────────┐         ┌─────────────┐         ┌─────────────┐       │
│  │  Analyzer   │    →    │ DeepAnalyzer│    →    │   Writer    │       │
│  │  Module     │         │   Module    │         │   Module    │       │
│  └─────────────┘         └─────────────┘         └─────────────┘       │
│         │                        │                        │             │
│         └────────────────────────┼────────────────────────┘             │
│                                  ▼                                       │
│  ┌──────────────────────────────────────────────────────────────────┐   │
│  │                      LLMClientManager                             │   │
│  │  - Unified interface for all providers                           │   │
│  │  - Runtime configuration injection                               │   │
│  │  - Connection pooling & health checks                            │   │
│  └──────────────────────────────────────────────────────────────────┘   │
│                                  │                                       │
│      ┌───────────────────────────┼───────────────────────────┐          │
│      ▼                                                       ▼          │
│  ┌─────────────┐                                      ┌─────────────┐  │
│  │ OpenRouter  │                                      │ AIGateway   │  │
│  │   Client    │                                      │   Client    │  │
│  └─────────────┘                                      └─────────────┘  │
│                                                                         │
│  Note: GeminiProvider is only for image generation (PRD-06)            │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Pillar 1: Multi-Provider AI Client

### 3.1 Design Goals

- **Single Entry Point**: One unified interface for all LLM calls
- **Runtime Configuration**: API keys and settings injected at request time (not at module load)
- **Provider Agnostic**: Modules don't know or care which provider is being used
- **Easy Extension**: Adding a new provider = implementing one interface

### 3.2 Core Interfaces

```typescript
// src/services/ai/core/types.ts

/**
 * Provider-agnostic LLM configuration
 * Injected at request time from c.env
 */
export interface LLMConfig {
  provider: LLMProviderType;
  model: string;
  apiKey: string;
  baseUrl?: string;
  timeout?: number;
}

/**
 * Supported providers for text generation
 * Note: Gemini is only used for image generation (PRD-06)
 */
export type LLMProviderType = "openrouter" | "aigateway";

/**
 * Standard chat message format
 */
export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/**
 * Standard chat response
 */
export interface ChatResponse {
  content: string;
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
  model: string;
  provider: LLMProviderType;
}

/**
 * Streaming chunk
 */
export interface StreamChunk {
  content: string;
  done: boolean;
  usage?: ChatResponse["usage"];
}

/**
 * Chat request options
 */
export interface ChatOptions {
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
  responseFormat?: "text" | "json";
  jsonSchema?: object;
}

/**
 * The unified LLM client interface
 * All providers implement this
 */
export interface ILLMProvider {
  readonly providerType: LLMProviderType;

  chat(options: ChatOptions): Promise<ChatResponse>;
  chatStream(options: ChatOptions): AsyncGenerator<StreamChunk, void, unknown>;
  healthCheck(): Promise<boolean>;
}
```

### 3.3 LLM Client Manager (Dependency Injection Pattern)

```typescript
// src/services/ai/core/LLMClientManager.ts

import type { LLMConfig, ILLMProvider, LLMProviderType } from "./types";
import { AIGatewayProvider } from "./providers/AIGatewayProvider";
import { OpenRouterProvider } from "./providers/OpenRouterProvider";

/**
 * Factory for creating LLM providers with injected configuration
 *
 * Key Design: NO process.env access. All config comes from caller.
 */
export class LLMClientManager {
  private providers = new Map<string, ILLMProvider>();

  /**
   * Get or create a provider instance
   * Config is injected at call time (from c.env)
   */
  getProvider(config: LLMConfig): ILLMProvider {
    const cacheKey = `${config.provider}:${config.model}`;

    if (!this.providers.has(cacheKey)) {
      const provider = this.createProvider(config);
      this.providers.set(cacheKey, provider);
    }

    return this.providers.get(cacheKey)!;
  }

  private createProvider(config: LLMConfig): ILLMProvider {
    switch (config.provider) {
      case "openrouter":
        return new OpenRouterProvider(config);
      case "aigateway":
        return new AIGatewayProvider(config);
      default:
        throw new Error(`Unsupported provider: ${config.provider}`);
    }
  }

  /**
   * Health check for a specific provider
   */
  async healthCheck(config: LLMConfig): Promise<boolean> {
    try {
      const provider = this.getProvider(config);
      return await provider.healthCheck();
    } catch {
      return false;
    }
  }
}

// Singleton instance (stateless, safe to share)
export const llmClientManager = new LLMClientManager();
```

### 3.4 Provider Implementation Example

```typescript
// src/services/ai/core/providers/AIGatewayProvider.ts

import type {
  LLMConfig,
  ILLMProvider,
  ChatOptions,
  ChatResponse,
  StreamChunk,
} from "../types";

export class AIGatewayProvider implements ILLMProvider {
  readonly providerType = "aigateway" as const;

  private config: LLMConfig;
  private baseUrl: string;

  constructor(config: LLMConfig) {
    if (!config.apiKey) {
      throw new Error("AI_GATEWAY_API_KEY is required");
    }
    this.config = config;
    this.baseUrl = config.baseUrl || "https://gateway.ai.cloudflare.com/v1";
  }

  async chat(options: ChatOptions): Promise<ChatResponse> {
    const response = await fetch(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.config.apiKey}`,
      },
      body: JSON.stringify({
        model: this.config.model,
        messages: options.messages,
        temperature: options.temperature ?? 0.7,
        max_tokens: options.maxTokens ?? 2048,
        response_format:
          options.responseFormat === "json"
            ? { type: "json_object" }
            : undefined,
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`AIGateway API error: ${response.status} - ${error}`);
    }

    const data = await response.json();

    return {
      content: data.choices[0].message.content,
      usage: data.usage,
      model: data.model,
      provider: this.providerType,
    };
  }

  async *chatStream(
    options: ChatOptions
  ): AsyncGenerator<StreamChunk, void, unknown> {
    const response = await fetch(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.config.apiKey}`,
      },
      body: JSON.stringify({
        model: this.config.model,
        messages: options.messages,
        temperature: options.temperature ?? 0.7,
        max_tokens: options.maxTokens ?? 2048,
        stream: true,
      }),
    });

    if (!response.ok) {
      throw new Error(`AIGateway streaming error: ${response.status}`);
    }

    const reader = response.body?.getReader();
    if (!reader) throw new Error("No response body");

    const decoder = new TextDecoder();
    let buffer = "";

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (line.startsWith("data: ")) {
            const data = line.slice(6);
            if (data === "[DONE]") {
              yield { content: "", done: true };
              return;
            }
            try {
              const parsed = JSON.parse(data);
              const content = parsed.choices?.[0]?.delta?.content || "";
              yield { content, done: false, usage: parsed.usage };
            } catch {
              // Skip malformed JSON
            }
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
  }

  async healthCheck(): Promise<boolean> {
    try {
      await this.chat({
        messages: [{ role: "user", content: "ping" }],
        maxTokens: 5,
      });
      return true;
    } catch {
      return false;
    }
  }
}
```

### 3.5 Configuration Injection from Hono

```typescript
// src/services/ai/core/config.ts

import type { Bindings } from "@/worker";
import type { LLMConfig, LLMProviderType } from "./types";

/**
 * AI Configuration Factory
 * Creates LLM configs from Cloudflare bindings
 *
 * This is the ONLY place where c.env is accessed for AI config
 */
export function createAIConfig(env: Bindings): AIConfigFactory {
  return new AIConfigFactory(env);
}

export class AIConfigFactory {
  constructor(private env: Bindings) {}

  /**
   * Get config for the default provider
   * Priority: OPENROUTER_API_KEY > AI_GATEWAY_API_KEY
   */
  getDefaultConfig(): LLMConfig {
    if (this.env.OPENROUTER_API_KEY) {
      return this.getOpenRouterConfig();
    }
    return this.getAIGatewayConfig();
  }

  /**
   * Get config for OpenRouter (recommended - 300+ models)
   */
  getOpenRouterConfig(model?: string): LLMConfig {
    const apiKey = this.env.OPENROUTER_API_KEY;
    if (!apiKey) {
      throw new Error("OPENROUTER_API_KEY binding is not configured");
    }
    return {
      provider: "openrouter",
      model: model || this.env.AI_BRIEF_MODEL || "openai/gpt-4o-mini",
      apiKey,
    };
  }

  /**
   * Get config for Vercel AI Gateway
   */
  getAIGatewayConfig(model?: string): LLMConfig {
    const apiKey = this.env.AI_GATEWAY_API_KEY;
    if (!apiKey) {
      throw new Error("AI_GATEWAY_API_KEY binding is not configured");
    }
    return {
      provider: "aigateway",
      model: model || this.env.AI_BRIEF_MODEL || "openai/gpt-4o",
      apiKey,
    };
  }

  /**
   * Get all available provider configs (for health checks)
   */
  getAvailableProviders(): LLMConfig[] {
    const configs: LLMConfig[] = [];

    if (this.env.OPENROUTER_API_KEY) {
      configs.push(this.getOpenRouterConfig());
    }
    if (this.env.AI_GATEWAY_API_KEY) {
      configs.push(this.getAIGatewayConfig());
    }

    return configs;
  }
}
```

---

## 4. Pillar 2: Pipeline Orchestrator

### 4.1 Design Goals

- **Modular Stages**: Each stage is independent and testable
- **Clear Contracts**: Explicit input/output types between stages
- **Progress Reporting**: Each stage reports progress to the orchestrator
- **Fail Fast**: Any stage failure stops the pipeline immediately

### 4.2 Stage Contracts

```typescript
// src/services/ai/pipeline/types.ts

import type { GitHubData, GitHubExtendedData } from "@shared/types";

/**
 * Pipeline input - GitHub data from the user
 */
export interface PipelineInput {
  githubData: GitHubData;
  extendedData: GitHubExtendedData;
  locale: "en" | "zh";
  promptVersion: string; // e.g., 'movie_poster_v1'
}

/**
 * Analyzer output - structured analysis results
 */
export interface AnalyzerOutput {
  metrics: {
    codeCreativity: number;
    collaboration: number;
    influence: number;
    exploration: number;
  };
  highlights: string[];
  techStack: string[];
  activityPattern: string;
  confidence: number;
}

/**
 * DeepAnalyzer output - insights and narrative
 */
export interface DeepAnalyzerOutput {
  insights: Array<{
    category: string;
    observation: string;
    evidence: string;
  }>;
  portrait: string; // Rich text portrait of the developer
  personality: string[];
  confidence: number;
}

/**
 * Writer output - the final brief
 */
export interface WriterOutput {
  tagline: string;
  why?: string[];
  imagePrompt: string;
  locale: "en" | "zh";
  promptVersion: string;
}

/**
 * Pipeline stage status
 */
export type StageStatus = "pending" | "running" | "completed" | "failed";

/**
 * Progress event emitted by stages
 */
export interface StageProgressEvent {
  stage: string;
  status: StageStatus;
  progress: number; // 0-100
  message?: string;
  data?: unknown;
}

/**
 * Pipeline result
 */
export interface PipelineResult {
  status: "success" | "failed";
  output?: WriterOutput;
  error?: string;
  stages: Record<string, { status: StageStatus; duration: number }>;
  totalDuration: number;
}
```

### 4.3 Base Module Pattern

```typescript
// src/services/ai/pipeline/BaseModule.ts

import type { LLMConfig, ILLMProvider, ChatOptions } from "../core/types";
import { llmClientManager } from "../core/LLMClientManager";

export type ProgressCallback = (event: StageProgressEvent) => void;

/**
 * Base class for all pipeline modules
 * Provides LLM access and progress reporting
 */
export abstract class BaseModule<TInput, TOutput> {
  protected llmConfig: LLMConfig;
  protected provider: ILLMProvider;

  abstract readonly stageName: string;

  constructor(llmConfig: LLMConfig) {
    this.llmConfig = llmConfig;
    this.provider = llmClientManager.getProvider(llmConfig);
  }

  /**
   * Execute the module with progress reporting
   */
  abstract execute(
    input: TInput,
    onProgress?: ProgressCallback
  ): Promise<TOutput>;

  /**
   * Helper: Call LLM with standard options
   */
  protected async callLLM(options: ChatOptions) {
    return this.provider.chat(options);
  }

  /**
   * Helper: Call LLM with streaming
   */
  protected async *callLLMStream(options: ChatOptions) {
    yield* this.provider.chatStream(options);
  }

  /**
   * Helper: Emit progress event
   */
  protected emitProgress(
    onProgress: ProgressCallback | undefined,
    progress: number,
    message?: string,
    data?: unknown
  ): void {
    if (onProgress) {
      onProgress({
        stage: this.stageName,
        status: "running",
        progress,
        message,
        data,
      });
    }
  }
}
```

### 4.4 Pipeline Orchestrator

```typescript
// src/services/ai/pipeline/PipelineOrchestrator.ts

import type { LLMConfig } from "../core/types";
import type {
  PipelineInput,
  PipelineResult,
  StageProgressEvent,
  AnalyzerOutput,
  DeepAnalyzerOutput,
  WriterOutput,
} from "./types";
import { AnalyzerModule } from "./modules/AnalyzerModule";
import { DeepAnalyzerModule } from "./modules/DeepAnalyzerModule";
import { WriterModule } from "./modules/WriterModule";

export type PipelineProgressCallback = (event: StageProgressEvent) => void;

/**
 * Orchestrates the AI generation pipeline
 * Analyzer → DeepAnalyzer → Writer
 */
export class PipelineOrchestrator {
  private analyzer: AnalyzerModule;
  private deepAnalyzer: DeepAnalyzerModule;
  private writer: WriterModule;

  constructor(llmConfig: LLMConfig) {
    this.analyzer = new AnalyzerModule(llmConfig);
    this.deepAnalyzer = new DeepAnalyzerModule(llmConfig);
    this.writer = new WriterModule(llmConfig);
  }

  /**
   * Execute the full pipeline
   */
  async execute(
    input: PipelineInput,
    onProgress?: PipelineProgressCallback
  ): Promise<PipelineResult> {
    const startTime = Date.now();
    const stageResults: PipelineResult["stages"] = {};

    try {
      // Stage 1: Analyzer
      const analyzerStart = Date.now();
      this.emitStageStart(onProgress, "analyzer");

      const analyzerOutput = await this.analyzer.execute(input, (event) => {
        onProgress?.({
          ...event,
          progress: this.scaleProgress(event.progress, 0, 33),
        });
      });

      stageResults.analyzer = {
        status: "completed",
        duration: Date.now() - analyzerStart,
      };
      this.emitStageComplete(onProgress, "analyzer", analyzerOutput);

      // Stage 2: DeepAnalyzer
      const deepAnalyzerStart = Date.now();
      this.emitStageStart(onProgress, "deepAnalyzer");

      const deepAnalyzerOutput = await this.deepAnalyzer.execute(
        { ...input, analyzerOutput },
        (event) => {
          onProgress?.({
            ...event,
            progress: this.scaleProgress(event.progress, 33, 66),
          });
        }
      );

      stageResults.deepAnalyzer = {
        status: "completed",
        duration: Date.now() - deepAnalyzerStart,
      };
      this.emitStageComplete(onProgress, "deepAnalyzer", deepAnalyzerOutput);

      // Stage 3: Writer
      const writerStart = Date.now();
      this.emitStageStart(onProgress, "writer");

      const writerOutput = await this.writer.execute(
        { ...input, analyzerOutput, deepAnalyzerOutput },
        (event) => {
          onProgress?.({
            ...event,
            progress: this.scaleProgress(event.progress, 66, 100),
          });
        }
      );

      stageResults.writer = {
        status: "completed",
        duration: Date.now() - writerStart,
      };
      this.emitStageComplete(onProgress, "writer", writerOutput);

      return {
        status: "success",
        output: writerOutput,
        stages: stageResults,
        totalDuration: Date.now() - startTime,
      };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : "Unknown error";

      onProgress?.({
        stage: "pipeline",
        status: "failed",
        progress: 0,
        message: errorMessage,
      });

      return {
        status: "failed",
        error: errorMessage,
        stages: stageResults,
        totalDuration: Date.now() - startTime,
      };
    }
  }

  private scaleProgress(
    stageProgress: number,
    min: number,
    max: number
  ): number {
    return min + (stageProgress / 100) * (max - min);
  }

  private emitStageStart(
    onProgress: PipelineProgressCallback | undefined,
    stage: string
  ) {
    onProgress?.({
      stage,
      status: "running",
      progress: 0,
      message: `Starting ${stage}...`,
    });
  }

  private emitStageComplete(
    onProgress: PipelineProgressCallback | undefined,
    stage: string,
    data: unknown
  ) {
    onProgress?.({ stage, status: "completed", progress: 100, data });
  }
}
```

---

## 5. Pillar 3: Streaming Event System

### 5.1 SSE Event Format

```typescript
// src/services/ai/streaming/types.ts

/**
 * SSE event types matching client expectations
 */
export type SSEEventType =
  | "stage_start"
  | "stage_progress"
  | "stage_complete"
  | "content_chunk"
  | "complete"
  | "error";

/**
 * SSE event payload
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
```

### 5.2 Streaming Service

```typescript
// src/services/ai/streaming/StreamingService.ts

import type { SSEEvent, SSEEventType } from "./types";
import type { StageProgressEvent } from "../pipeline/types";

/**
 * Converts pipeline events to SSE format
 */
export class StreamingService {
  private sessionId: string;

  constructor(sessionId: string) {
    this.sessionId = sessionId;
  }

  /**
   * Create SSE event from pipeline progress
   */
  fromPipelineEvent(event: StageProgressEvent): SSEEvent {
    let type: SSEEventType;

    switch (event.status) {
      case "running":
        type = event.progress === 0 ? "stage_start" : "stage_progress";
        break;
      case "completed":
        type = "stage_complete";
        break;
      case "failed":
        type = "error";
        break;
      default:
        type = "stage_progress";
    }

    return {
      type,
      stage: event.stage,
      data: {
        progress: event.progress,
        content: event.message,
        metadata: event.data ? { stageOutput: event.data } : undefined,
      },
      timestamp: Date.now(),
      sessionId: this.sessionId,
    };
  }

  /**
   * Create completion event
   */
  createCompleteEvent(
    content: string,
    metadata?: Record<string, unknown>
  ): SSEEvent {
    return {
      type: "complete",
      stage: "done",
      data: { content, progress: 100, metadata },
      timestamp: Date.now(),
      sessionId: this.sessionId,
    };
  }

  /**
   * Create error event
   */
  createErrorEvent(error: string): SSEEvent {
    return {
      type: "error",
      stage: "error",
      data: { error, progress: 0 },
      timestamp: Date.now(),
      sessionId: this.sessionId,
    };
  }

  /**
   * Format event for SSE transmission
   */
  formatForSSE(event: SSEEvent): string {
    return `data: ${JSON.stringify(event)}\n\n`;
  }
}
```

### 5.3 API Integration

```typescript
// src/api/routes/ai-brief.ts (example usage)

import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { authMiddleware } from "../middleware/auth";
import type { Bindings } from "@/worker";
import { createAIConfig } from "@services/ai/core/config";
import { PipelineOrchestrator } from "@services/ai/pipeline/PipelineOrchestrator";
import { StreamingService } from "@services/ai/streaming/StreamingService";

const aiBrief = new Hono<{ Bindings: Bindings }>();

aiBrief.post("/trigger", authMiddleware, async (c) => {
  const { user } = c.get("auth");
  const body = await c.req.json<{
    githubData: unknown;
    extendedData: unknown;
  }>();
  const sessionId = crypto.randomUUID();

  // Create AI config from bindings (NO process.env!)
  const aiConfig = createAIConfig(c.env);
  const llmConfig = aiConfig.getDefaultConfig();

  return streamSSE(c, async (stream) => {
    const streamingService = new StreamingService(sessionId);
    const pipeline = new PipelineOrchestrator(llmConfig);

    try {
      const result = await pipeline.execute(
        {
          githubData: body.githubData as any,
          extendedData: body.extendedData as any,
          locale: "en",
          promptVersion: "movie_poster_v1",
        },
        (event) => {
          const sseEvent = streamingService.fromPipelineEvent(event);
          stream.writeSSE({ data: JSON.stringify(sseEvent) });
        }
      );

      if (result.status === "success" && result.output) {
        const completeEvent = streamingService.createCompleteEvent(
          result.output.tagline,
          { ...result.output, duration: result.totalDuration }
        );
        await stream.writeSSE({ data: JSON.stringify(completeEvent) });
      } else {
        const errorEvent = streamingService.createErrorEvent(
          result.error || "Pipeline failed"
        );
        await stream.writeSSE({ data: JSON.stringify(errorEvent) });
      }

      await stream.writeSSE({ data: "[DONE]" });
    } catch (error) {
      const errorEvent = streamingService.createErrorEvent(
        error instanceof Error ? error.message : "Unknown error"
      );
      await stream.writeSSE({ data: JSON.stringify(errorEvent) });
    }
  });
});

export { aiBrief };
```

---

## 6. Directory Structure

```
src/services/ai/
├── core/
│   ├── types/
│   │   └── provider-config.ts      # Provider config interfaces
│   ├── clients/
│   │   ├── ILLMClient.ts           # Unified client interface
│   │   ├── OpenRouterClient.ts     # OpenRouter implementation
│   │   ├── AIGatewayClient.ts      # Vercel AI Gateway implementation
│   │   └── LLMClientFactory.ts     # Factory with DI
│   └── config.ts                   # AIConfigFactory (bindings → config)
├── pipeline/
│   ├── types.ts                    # Pipeline type definitions
│   ├── BaseModule.ts               # Base class for modules
│   ├── PipelineOrchestrator.ts     # Pipeline coordinator
│   └── modules/
│       ├── AnalyzerModule.ts       # Data analysis
│       ├── DeepAnalyzerModule.ts   # Insight generation
│       └── WriterModule.ts         # Text generation
├── streaming/
│   ├── types.ts                    # SSE event types
│   └── StreamingService.ts         # Event formatting
├── prompts/
│   ├── analyzer.ts                 # Analyzer prompts
│   ├── deep-analyzer.ts            # DeepAnalyzer prompts
│   └── writer.ts                   # Writer prompts (movie_poster_v1)
└── index.ts                        # Public exports
```

---

## 7. Migration Strategy (from github-card)

### What to Reuse (Logic & Prompts)

1. **Prompt Templates**: Copy prompts from original modules, adapt variable naming
2. **Analysis Logic**: Reuse scoring algorithms, metric calculations
3. **JSON Schemas**: Reuse structured output schemas

### What to Rewrite (Infrastructure)

1. **Configuration**: Replace `process.env` with `c.env` injection pattern
2. **LLM Clients**: Simplify to fetch-based clients (no node-fetch, no complex SDKs)
3. **Streaming**: Use Hono's `streamSSE` instead of EventEmitter
4. **Logging**: Remove complex logging system, use simple console.log for v1

### What to Drop (Not Needed for v1)

1. **CriticModule**: Skip optimization loop for v1
2. **Complex Log Management**: Overkill for initial release
3. **Multiple output formats**: Focus on tagline + imagePrompt only

---

## 8. Bindings Configuration

Add to `wrangler.toml`:

```toml
[vars]
AI_BRIEF_MODEL = "openai/gpt-4o-mini"
AI_BRIEF_PROVIDER = "openrouter"
GEMINI_IMAGE_MODEL = "gemini-2.5-flash-image"
IMAGE_GENERATION_TIMEOUT = "30000"

# Secrets (set via wrangler secret put)
# OPENROUTER_API_KEY = "..."
# AI_GATEWAY_API_KEY = "..."
# GEMINI_API_KEY = "..."
```

Update `src/worker/index.ts` Bindings type:

```typescript
export type Bindings = {
  // ... existing bindings

  // AI Text Generation (Multi-Provider)
  OPENROUTER_API_KEY?: string;    // OpenRouter - recommended for multi-model access
  AI_GATEWAY_API_KEY?: string;    // Vercel AI Gateway - OpenAI compatible
  AI_BRIEF_MODEL?: string;        // Optional, defaults to openai/gpt-4o-mini
  AI_BRIEF_PROVIDER?: string;     // Optional, defaults to "openrouter"

  // AI Image Generation (Gemini / Nano Banana) - PRD-06
  GEMINI_API_KEY: string;
  GEMINI_IMAGE_MODEL?: string;
  IMAGE_GENERATION_TIMEOUT?: string;
};
```

### Bindings 分类说明

| 用途     | Binding                    | 类型   | 必需 | 说明                                  |
| -------- | -------------------------- | ------ | ---- | ------------------------------------- |
| 文本生成 | `OPENROUTER_API_KEY`       | Secret | ⭐   | 推荐 - 300+ 模型，智能路由            |
| 文本生成 | `AI_GATEWAY_API_KEY`       | Secret | ⭐   | Vercel AI Gateway                     |
| 文本生成 | `AI_BRIEF_MODEL`           | Var    | ❌   | 默认 openai/gpt-4o-mini               |
| 文本生成 | `AI_BRIEF_PROVIDER`        | Var    | ❌   | 默认 openrouter                       |
| 图片生成 | `GEMINI_API_KEY`           | Secret | ✅   | Gemini/Nano Banana (PRD-06)           |
| 图片生成 | `GEMINI_IMAGE_MODEL`       | Var    | ❌   | 默认 gemini-2.5-flash-image           |
| 图片生成 | `IMAGE_GENERATION_TIMEOUT` | Var    | ❌   | 默认 30000ms                          |

> **注意**：
> - ⭐ 至少需要配置 `OPENROUTER_API_KEY` 或 `AI_GATEWAY_API_KEY` 之一
> - `GEMINI_API_KEY` 仅用于图片生成（PRD-06），不用于 AI Brief 文本生成

---

## 9. Testing Strategy

### Unit Tests

- Each provider: Mock fetch, verify request format
- Each module: Mock LLM responses, verify output transformation
- Pipeline: Mock modules, verify orchestration flow

### Integration Tests

- End-to-end pipeline with real LLM (dev environment)
- SSE streaming verification
- Error handling scenarios

### Manual Testing

- Use existing `/dashboard/test-4/` pattern as reference
- Create `/api/ai/debug/pipeline` endpoint for testing

---

## 10. Milestones

### Phase 1: Foundation (3-4 days)

- [ ] Core types and interfaces
- [ ] LLMClientManager with AIGateway provider
- [ ] AIConfigFactory (bindings injection)
- [ ] Basic health check endpoint

### Phase 2: Pipeline (4-5 days)

- [ ] BaseModule implementation
- [ ] AnalyzerModule (port prompts from original)
- [ ] DeepAnalyzerModule (port prompts from original)
- [ ] WriterModule with movie_poster_v1 prompt
- [ ] PipelineOrchestrator

### Phase 3: Integration (2-3 days)

- [ ] StreamingService
- [ ] API routes: trigger, status
- [ ] Database integration (ai_portraits table)
- [ ] Error handling refinement

### Phase 4: Polish (2 days)

- [ ] End-to-end testing
- [ ] Documentation
- [ ] Performance optimization

---

## 11. Dependencies

### Runtime

- `hono` (existing)
- `drizzle-orm` (existing, for DB)

### No New Dependencies Required

- Uses native `fetch` for HTTP
- Uses native `ReadableStream` for streaming
- Uses Hono's built-in `streamSSE`

---

## 12. Open Questions

1. **Rate Limiting**: Should we implement token bucket at the service layer, or rely on provider-side limits?
2. **Caching**: Should we cache intermediate analysis results (AnalyzerOutput)?
3. **Retry Strategy**: Implement exponential backoff, or fail fast for v1?

---

## Appendix A: Image Generation Extension

为支持文生图能力（AI Portrait Draw PRD），扩展现有 `ILLMProvider` 接口，**而非新增独立接口**。

### A.1 关键发现：Nano Banana = Gemini

> **Nano Banana 是 Gemini 2.5 Flash Image 的别名**，不是第三方服务！
>
> - Nano Banana = `gemini-2.5-flash-image`
> - Nano Banana Pro = `gemini-3-pro-image`
>
> 参考：[Gemini 官方文档](https://ai.google.dev/gemini-api/docs/image-generation?hl=zh-cn)

### A.2 为什么不新增 `IImageProvider`？

Gemini 图片生成使用**同一个 `generateContent` API**，只需更换模型名称：

```typescript
// 文本生成
await ai.models.generateContent({
  model: "gemini-2.5-flash",
  contents: prompt,
});

// 图片生成 - 同样的 API！
await ai.models.generateContent({
  model: "gemini-2.5-flash-image", // Nano Banana
  contents: prompt,
});
```

**统一接口的优势**：

| 对比项   | 新增 IImageProvider      | 扩展 ILLMProvider           |
| -------- | ------------------------ | --------------------------- |
| 代码重复 | 高（两套 Provider 管理） | 低（复用现有基础设施）      |
| 配置管理 | 需要独立管理             | 统一（共用 GEMINI_API_KEY） |
| 维护成本 | 高                       | 低                          |
| 灵活性   | 更高                     | 足够                        |

### A.3 扩展后的接口定义

```typescript
// src/services/ai/core/types.ts

export interface ILLMProvider {
  readonly providerType: LLMProviderType;

  // 文本生成（已有）
  chat(options: ChatOptions): Promise<ChatResponse>;
  chatStream(options: ChatOptions): AsyncGenerator<StreamChunk, void, unknown>;

  // 图片生成（新增，可选 - 只有 GeminiProvider 实现）
  generateImage?(options: ImageOptions): Promise<ImageResponse>;

  healthCheck(): Promise<boolean>;
}

export interface ImageOptions {
  prompt: string;
  aspectRatio?: "1:1" | "16:9" | "9:16" | "4:3" | "3:4";
}

export interface ImageResponse {
  base64: string; // 图片 base64 数据
  mimeType: string; // "image/png"
}
```

### A.4 GeminiProvider 实现（扩展图片生成）

```typescript
// src/services/ai/core/providers/GeminiProvider.ts

export class GeminiProvider implements ILLMProvider {
  readonly providerType = "gemini" as const;

  private config: LLMConfig;
  private baseUrl: string;

  constructor(config: LLMConfig) {
    if (!config.apiKey) {
      throw new Error("GEMINI_API_KEY is required");
    }
    this.config = config;
    this.baseUrl =
      config.baseUrl || "https://generativelanguage.googleapis.com/v1beta";
  }

  // 文本生成（已有）
  async chat(options: ChatOptions): Promise<ChatResponse> {
    // ... existing implementation
  }

  // 图片生成（新增）
  async generateImage(options: ImageOptions): Promise<ImageResponse> {
    const model = "gemini-2.5-flash-image"; // Nano Banana

    const response = await fetch(
      `${this.baseUrl}/models/${model}:generateContent?key=${this.config.apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: options.prompt }] }],
          generationConfig: {
            responseModalities: ["image", "text"],
            // aspectRatio 通过 prompt 控制或使用默认 1:1
          },
        }),
      }
    );

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Gemini Image API error: ${response.status} - ${error}`);
    }

    const data = await response.json();

    // 从响应中提取图片
    for (const part of data.candidates?.[0]?.content?.parts || []) {
      if (part.inlineData) {
        return {
          base64: part.inlineData.data,
          mimeType: part.inlineData.mimeType || "image/png",
        };
      }
    }

    throw new Error("No image in response");
  }

  async healthCheck(): Promise<boolean> {
    // ... existing implementation
  }
}
```

### A.5 使用示例

```typescript
// 在 API 路由中使用
const aiConfig = createAIConfig(c.env);
const geminiConfig = aiConfig.getGeminiConfig();
const provider = llmClientManager.getProvider(geminiConfig);

// 检查是否支持图片生成
if (!provider.generateImage) {
  throw new Error("Current provider does not support image generation");
}

const result = await provider.generateImage({
  prompt: imagePrompt,
  aspectRatio: "1:1",
});

// result.base64 → 写入 R2
const buffer = Buffer.from(result.base64, "base64");
await r2.put(key, buffer, { httpMetadata: { contentType: result.mimeType } });
```

### A.6 目录结构（无变化）

```
src/services/ai/
├── core/
│   ├── types.ts                    # 扩展 ILLMProvider + ImageOptions/ImageResponse
│   ├── config.ts                   # 无变化
│   ├── LLMClientManager.ts         # 无变化
│   └── providers/
│       ├── AIGatewayProvider.ts    # 不实现 generateImage
│       ├── OpenRouterProvider.ts   # 不实现 generateImage
│       └── GeminiProvider.ts       # 实现 generateImage
├── pipeline/
│   └── ...
└── ...
```

**关键点**：无需新增目录或管理器，只需扩展现有 GeminiProvider。

---

## Appendix B: Prompt Version Strategy

v1 uses `movie_poster_v1` as the locked prompt version:

```typescript
// src/services/ai/prompts/writer.ts

export const MOVIE_POSTER_V1_PROMPT = `
You are a creative writer crafting compelling taglines for developer profiles.
Your style is inspired by movie poster taglines - punchy, memorable, and evocative.

Based on the developer portrait below, create:
1. A tagline (1 sentence, max 15 words, movie-poster style)
2. An image prompt for AI image generation (cinematic, developer-themed)

Portrait:
{portrait}

Respond in JSON:
{
  "tagline": "...",
  "imagePrompt": "...",
  "why": ["evidence1", "evidence2"]
}
`;
```

Future versions can be added by:

1. Creating new prompt file (e.g., `writer-v2.ts`)
2. Adding version selector to WriterModule
3. Storing version in `ai_portraits.promptVersion`
