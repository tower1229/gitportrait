/**
 * Pipeline Orchestrator Tests
 *
 * Tests for the three-stage AI Brief generation pipeline (PRD-05).
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { PipelineOrchestrator } from "@/services/ai-brief/pipeline/orchestrator";
import type { ILLMClient, ChatOptions, ChatResponse, StreamChunk } from "@/services/ai-brief/clients/types";
import type { PipelineInput } from "@/services/ai-brief/pipeline/types";

// Create mock LLM client
const createMockLLMClient = (responseContent: string): ILLMClient => ({
  chat: vi.fn().mockResolvedValue({
    choices: [
      {
        message: {
          content: responseContent,
          role: "assistant",
        },
        finish_reason: "stop",
      },
    ],
    usage: {
      prompt_tokens: 100,
      completion_tokens: 50,
      total_tokens: 150,
    },
    model: "test-model",
    created: Date.now(),
  } as ChatResponse),
  chatStream: vi.fn(),
  healthCheck: vi.fn().mockResolvedValue(true),
  getProviderType: vi.fn().mockReturnValue("openrouter"),
});

// Sample pipeline input matching PipelineInput interface
const createSampleInput = (): PipelineInput => ({
  userData: {
    login: "testuser",
    name: "Test User",
    bio: "A passionate developer",
    location: "Test City",
    publicRepos: 50,
    followers: 200,
    following: 100,
    totalStars: 500,
    totalForks: 50,
    commits: 1000,
    pullRequests: 100,
    issues: 50,
    reviews: 75,
    contributedRepos: 30,
    languageStats: { TypeScript: 50, JavaScript: 30, Python: 20 },
    userCreatedAt: new Date("2020-01-01T00:00:00Z").getTime(),
  },
  scores: {
    commitScore: 75,
    collaborationScore: 60,
    influenceScore: 80,
    explorationScore: 65,
    overallGrade: "A",
    totalScore: 280,
  },
  locale: "en",
});

// Valid JSON responses matching expected output types
const validAnalyzerResponse = JSON.stringify({
  highlights: [
    { metric: "commits", value: 1000, significance: "Highly active contributor" },
    { metric: "totalStars", value: 500, significance: "Well-recognized work" },
    { metric: "pullRequests", value: 100, significance: "Strong collaboration" },
  ],
  primaryStrength: "code_architect",
  techProfile: "Full-stack developer with TypeScript expertise",
  activityPattern: "Consistent contributor with daily coding habits",
  communityRole: "Active maintainer and code reviewer",
});

const validDeepAnalyzerResponse = JSON.stringify({
  insights: [
    {
      type: "strength",
      title: "System Architect",
      description: "Designs complex systems with clean architecture",
      evidence: ["High commit count", "Multiple contributed repos"],
    },
    {
      type: "unique",
      title: "TypeScript Champion",
      description: "Primarily works with TypeScript ecosystem",
      evidence: ["50% TypeScript usage"],
    },
  ],
  portrait: "A focused engineer who builds reliable, scalable solutions",
  persona: "Senior developer with deep expertise in system design",
  uniqueTraits: ["Architecture thinking", "Code quality focus", "TypeScript expertise"],
});

const validWriterResponse = JSON.stringify({
  tagline: {
    en: "Building the future, one commit at a time",
    zh: "一次提交，筑梦未来",
  },
  why: {
    en: "Based on your consistent contribution pattern and technical excellence...",
    zh: "基于您持续的贡献模式和卓越的技术能力...",
  },
  imagePrompt: "A cinematic movie poster featuring a developer at a glowing terminal, code streams flowing like digital rivers, dramatic lighting",
});

describe("PipelineOrchestrator", () => {
  let mockClient: ILLMClient;
  let orchestrator: PipelineOrchestrator;

  beforeEach(() => {
    mockClient = createMockLLMClient(validAnalyzerResponse);
    orchestrator = new PipelineOrchestrator(mockClient);
  });

  describe("execute", () => {
    it("returns success status with complete output", async () => {
      // Setup mock to return different responses for each stage
      let callCount = 0;
      const responses = [
        validAnalyzerResponse,
        validDeepAnalyzerResponse,
        validWriterResponse,
      ];

      (mockClient.chat as ReturnType<typeof vi.fn>).mockImplementation(() => {
        const response = responses[callCount] || validWriterResponse;
        callCount++;
        return Promise.resolve({
          choices: [
            {
              message: { content: response, role: "assistant" },
              finish_reason: "stop",
            },
          ],
          usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 },
          model: "test-model",
          created: Date.now(),
        });
      });

      const input = createSampleInput();
      const result = await orchestrator.execute(input);

      expect(result.status).toBe("success");
      expect(result.processingTime).toBeGreaterThan(0);
      expect(result.analyzer).toBeDefined();
      expect(result.deepAnalyzer).toBeDefined();
      expect(result.writer).toBeDefined();
    });

    it("returns failed status when analyzer fails", async () => {
      (mockClient.chat as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
        new Error("API error")
      );

      const input = createSampleInput();
      const result = await orchestrator.execute(input);

      expect(result.status).toBe("failed");
      expect(result.error).toContain("Analyzer");
    });

    it("calls LLM client three times for three stages", async () => {
      let callCount = 0;
      const responses = [
        validAnalyzerResponse,
        validDeepAnalyzerResponse,
        validWriterResponse,
      ];

      (mockClient.chat as ReturnType<typeof vi.fn>).mockImplementation(() => {
        const response = responses[callCount] || validWriterResponse;
        callCount++;
        return Promise.resolve({
          choices: [
            {
              message: { content: response, role: "assistant" },
              finish_reason: "stop",
            },
          ],
          usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 },
          model: "test-model",
          created: Date.now(),
        });
      });

      const input = createSampleInput();
      await orchestrator.execute(input);

      // Should call chat 3 times (once for each stage)
      expect(mockClient.chat).toHaveBeenCalledTimes(3);
    });
  });

  describe("progress callback", () => {
    it("calls progress callback during execution", async () => {
      let callCount = 0;
      const responses = [
        validAnalyzerResponse,
        validDeepAnalyzerResponse,
        validWriterResponse,
      ];

      (mockClient.chat as ReturnType<typeof vi.fn>).mockImplementation(() => {
        const response = responses[callCount] || validWriterResponse;
        callCount++;
        return Promise.resolve({
          choices: [
            {
              message: { content: response, role: "assistant" },
              finish_reason: "stop",
            },
          ],
          usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 },
          model: "test-model",
          created: Date.now(),
        });
      });

      const progressCallback = vi.fn();
      orchestrator.setProgressCallback(progressCallback);

      const input = createSampleInput();
      await orchestrator.execute(input);

      // Should have been called multiple times
      expect(progressCallback).toHaveBeenCalled();

      // Should include different stages
      const calls = progressCallback.mock.calls;
      const stages = calls.map(call => call[0].stage);
      expect(stages).toContain("analyzer");
    });
  });

  describe("extractBriefResult", () => {
    it("extracts brief result from successful output", async () => {
      let callCount = 0;
      const responses = [
        validAnalyzerResponse,
        validDeepAnalyzerResponse,
        validWriterResponse,
      ];

      (mockClient.chat as ReturnType<typeof vi.fn>).mockImplementation(() => {
        const response = responses[callCount] || validWriterResponse;
        callCount++;
        return Promise.resolve({
          choices: [
            {
              message: { content: response, role: "assistant" },
              finish_reason: "stop",
            },
          ],
          usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 },
          model: "test-model",
          created: Date.now(),
        });
      });

      const input = createSampleInput();
      const output = await orchestrator.execute(input);
      const briefResult = PipelineOrchestrator.extractBriefResult(output);

      expect(briefResult).not.toBeNull();
      expect(briefResult?.tagline).toBeDefined();
      expect(briefResult?.imagePrompt).toBeDefined();
      expect(briefResult?.promptVersion).toBe("movie_poster_v1");
    });

    it("returns null for failed output", () => {
      const failedOutput = {
        status: "failed" as const,
        error: "Test error",
        processingTime: 100,
      };

      const briefResult = PipelineOrchestrator.extractBriefResult(failedOutput);
      expect(briefResult).toBeNull();
    });
  });
});

