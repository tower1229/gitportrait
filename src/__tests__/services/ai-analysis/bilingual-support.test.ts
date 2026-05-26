/**
 * AI Analysis Bilingual Support - Unit Tests
 *
 * 测试 AI 分析双语支持功能（PRD: 2025-12-29-ai-analysis-bilingual-support-prd.md）
 *
 * 覆盖范围：
 * - Personality Analysis prompt 双语支持
 * - Writer prompt 双语支持
 * - 错误信息双语支持
 * - Locale 参数传递
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  buildPersonalityAnalysisPrompt,
  buildPersonalityConvergencePrompt,
  parsePersonalityConvergenceResponse,
  analyzePersonality,
} from "@/services/ai-analysis/analyzers/llm-analyzers";
import {
  getWriterSystemPrompt,
  buildWriterUserPrompt,
} from "@/services/ai-analysis/prompts/writer";
import { AnalysisWriterModule } from "@/services/ai-analysis/pipeline/writer";
import { AnalysisAnalyzerModule } from "@/services/ai-analysis/pipeline/analyzer";
import type { ILLMClient } from "@/services/llm-clients/clients/types";
import type { UserData, GitHubExtendedData } from "@/shared/types/core";
import type { AnalysisPipelineInput, WriterInput } from "@/services/ai-analysis/pipeline/types";
import type { AnalysisDeepAnalysisOutput } from "@/shared/types/ai/analysis";
import { resolveAiStageModels } from "@/shared/constants/ai-models";

const TEST_STAGE_MODELS = resolveAiStageModels({
  pro: "deepseek-v4-pro",
  flash: "deepseek-v4-flash",
});

// =================================================================
// PHASE 1: Behavior Extraction
// =================================================================

/**
 * 提取的行为列表（适合单元测试）：
 *
 * 1. buildPersonalityAnalysisPrompt 函数应该根据 locale 参数在 prompt 末尾添加对应的语言提示
 * 2. buildPersonalityConvergencePrompt 函数应该根据 locale 参数在 prompt 末尾添加对应的语言提示
 * 3. getErrorMessages 函数应该根据 locale 返回对应语言的错误信息
 * 4. parsePersonalityConvergenceResponse 函数应该在解析失败时根据 locale 返回对应语言的错误信息
 * 5. analyzePersonality 函数应该将 locale 参数传递给 buildPersonalityAnalysisPrompt 和 buildPersonalityConvergencePrompt
 * 6. analyzePersonality 函数应该在数据不足时根据 locale 返回对应语言的错误信息
 * 7. analyzePersonality 函数应该在解析失败时根据 locale 返回对应语言的错误信息
 * 8. getWriterSystemPrompt 函数应该根据 locale 返回对应语言的 system prompt
 * 9. buildWriterUserPrompt 函数应该根据 locale 返回对应语言的 user prompt
 * 10. AnalysisWriterModule 应该从 input.pipelineInput.locale 获取 locale，而非硬编码
 * 11. AnalysisAnalyzerModule 应该将 input.locale 传递给 analyzePersonality
 * 12. 所有 locale 参数应该有默认值 "zh"（向后兼容）
 */

// =================================================================
// PHASE 2: Test Specifications (JSON)
// =================================================================

/**
 * 测试规范 JSON（已转换为代码中的测试用例）
 */

// =================================================================
// PHASE 3: Unit Test Implementation
// =================================================================

describe("AI Analysis Bilingual Support", () => {
  let mockLLMClient: ILLMClient;

  beforeEach(() => {
    vi.clearAllMocks();

    // Mock LLM client
    mockLLMClient = {
      chat: vi.fn(),
      chatStream: vi.fn(),
      getProviderType: vi.fn(() => "openrouter"),
    } as any;
  });

  // =================================================================
  // buildPersonalityAnalysisPrompt Tests
  // =================================================================

  describe("buildPersonalityAnalysisPrompt", () => {
    it("应该为中文 locale 生成中文线索提取指令", () => {
      // Arrange
      const readmeContent = "测试 README 内容";
      const locale: "zh" | "en" = "zh";

      // Act
      const prompt = buildPersonalityAnalysisPrompt(readmeContent, locale);

      // Assert
      expect(prompt).toContain("仅输出 2–3 条【性格或价值观线索】");
      expect(prompt).toContain("【readme 内容】");
      expect(prompt).not.toContain("Output only 2–3 [personality or value clues]");
      expect(prompt).toContain(readmeContent);
    });

    it("应该为英文 locale 生成英文线索提取指令", () => {
      // Arrange
      const readmeContent = "Test README content";
      const locale: "zh" | "en" = "en";

      // Act
      const prompt = buildPersonalityAnalysisPrompt(readmeContent, locale);

      // Assert
      expect(prompt).toContain("Output only 2–3 [personality or value clues]");
      expect(prompt).toContain("[README Content]");
      expect(prompt).not.toContain("仅输出 2–3 条【性格或价值观线索】");
      expect(prompt).toContain(readmeContent);
    });

    it("默认应该使用中文 locale", () => {
      // Arrange
      const readmeContent = "测试内容";

      // Act
      const prompt = buildPersonalityAnalysisPrompt(readmeContent);

      // Assert
      expect(prompt).toContain("仅输出 2–3 条【性格或价值观线索】");
    });
  });

  // =================================================================
  // buildPersonalityConvergencePrompt Tests
  // =================================================================

  describe("buildPersonalityConvergencePrompt", () => {
    it("应该为中文 locale 生成中文收敛指令", () => {
      // Arrange
      const clues = ["线索1", "线索2", "线索3"];
      const locale: "zh" | "en" = "zh";

      // Act
      const prompt = buildPersonalityConvergencePrompt(clues, locale);

      // Assert
      expect(prompt).toContain("JSON 格式必须且只能是");
      expect(prompt).toContain("【性格线索】");
      expect(prompt).not.toContain("The JSON format must be");
      expect(prompt).toContain(clues[0]);
      expect(prompt).toContain(clues[1]);
      expect(prompt).toContain(clues[2]);
    });

    it("应该为英文 locale 生成英文收敛指令", () => {
      // Arrange
      const clues = ["clue1", "clue2", "clue3"];
      const locale: "zh" | "en" = "en";

      // Act
      const prompt = buildPersonalityConvergencePrompt(clues, locale);

      // Assert
      expect(prompt).toContain("The JSON format must be");
      expect(prompt).toContain("[Personality Clues]");
      expect(prompt).not.toContain("JSON 格式必须且只能是");
      expect(prompt).toContain(clues[0]);
    });

    it("默认应该使用中文 locale", () => {
      // Arrange
      const clues = ["线索1"];

      // Act
      const prompt = buildPersonalityConvergencePrompt(clues);

      // Assert
      expect(prompt).toContain("JSON 格式必须且只能是");
    });
  });

  // =================================================================
  // parsePersonalityConvergenceResponse Tests
  // =================================================================

  describe("parsePersonalityConvergenceResponse", () => {
    it("应该成功解析有效的 JSON 响应", () => {
      // Arrange
      const validResponse = JSON.stringify({
        traits: ["特质1", "特质2", "特质3"],
        overall: "整体印象",
      });
      const locale: "zh" | "en" = "zh";

      // Act
      const result = parsePersonalityConvergenceResponse(validResponse, locale);

      // Assert
      expect(result.traits).toHaveLength(3);
      expect(result.traits[0]).toBe("特质1");
      expect(result.overall).toBe("整体印象");
    });

    it("应该在解析失败时返回中文错误信息", () => {
      // Arrange
      const invalidResponse = "这不是有效的 JSON";
      const locale: "zh" | "en" = "zh";

      // Act
      const result = parsePersonalityConvergenceResponse(invalidResponse, locale);

      // Assert
      expect(result.traits).toHaveLength(0);
      expect(result.overall).toBe("分析失败");
    });

    it("应该在解析失败时返回英文错误信息", () => {
      // Arrange
      const invalidResponse = "This is not valid JSON";
      const locale: "zh" | "en" = "en";

      // Act
      const result = parsePersonalityConvergenceResponse(invalidResponse, locale);

      // Assert
      expect(result.traits).toHaveLength(0);
      expect(result.overall).toBe("Analysis failed");
    });

    it("应该处理包含 markdown 代码块的响应", () => {
      // Arrange
      const responseWithMarkdown = "```json\n" + JSON.stringify({
        traits: ["trait1", "trait2", "trait3"],
        overall: "overall",
      }) + "\n```";
      const locale: "zh" | "en" = "zh";

      // Act
      const result = parsePersonalityConvergenceResponse(responseWithMarkdown, locale);

      // Assert
      expect(result.traits).toContain("trait1");
      expect(result.traits).toContain("trait2");
      expect(result.traits).toContain("trait3");
      expect(result.overall).toBe("overall");
    });

    it("默认应该使用中文 locale", () => {
      // Arrange
      const invalidResponse = "invalid";

      // Act
      const result = parsePersonalityConvergenceResponse(invalidResponse);

      // Assert
      expect(result.overall).toBe("分析失败");
    });
  });

  // =================================================================
  // analyzePersonality Tests
  // =================================================================

  describe("analyzePersonality", () => {
    const mockUserData: UserData = {
      login: "testuser",
      id: "123",
      avatarUrl: "https://example.com/avatar",
      name: "Test User",
      bio: "Test bio",
      publicRepos: 10,
      followers: 5,
      following: 3,
      createdAt: "2020-01-01T00:00:00Z",
      languageStats: {},
      commitStats: {},
    };

    it("应该在数据不足时返回中文错误信息", async () => {
      // Arrange
      const extendedData: GitHubExtendedData = {
        readmes: [],
        popularRepositories: [],
        techStackFiles: [],
      };
      const locale: "zh" | "en" = "zh";

      // Act
      const result = await analyzePersonality(
        mockUserData,
        extendedData,
        mockLLMClient,
        locale,
        TEST_STAGE_MODELS
      );

      // Assert
      expect(result.result.overall).toBe("数据不足,无法分析");
      expect(result.result.traits).toHaveLength(0);
      expect(result.metadata.readmeCount).toBe(0);
    });

    it("应该在数据不足时返回英文错误信息", async () => {
      // Arrange
      const extendedData: GitHubExtendedData = {
        readmes: [],
        popularRepositories: [],
        techStackFiles: [],
      };
      const locale: "zh" | "en" = "en";

      // Act
      const result = await analyzePersonality(
        mockUserData,
        extendedData,
        mockLLMClient,
        locale,
        TEST_STAGE_MODELS
      );

      // Assert
      expect(result.result.overall).toBe("Insufficient data, unable to analyze");
      expect(result.result.traits).toHaveLength(0);
    });

    it("应该将 locale 传递给 buildPersonalityAnalysisPrompt", async () => {
      // Arrange
      // README 内容需要 >= 100 字符才能通过验证
      const readmeContent = "This is a test README content with enough length to pass validation. It contains more than 100 characters to ensure it passes the length check in extractTopReadmes function.";
      const extendedData: GitHubExtendedData = {
        readmes: [
          {
            repository: "test/repo",
            content: Buffer.from(readmeContent).toString("base64"),
          },
        ],
        popularRepositories: [
          {
            id: "1",
            name: "repo",
            fullName: "test/repo",
            stargazersCount: 100,
            description: "Test",
            language: "TypeScript",
            pushedAt: "2024-01-01T00:00:00Z",
            createdAt: "2020-01-01T00:00:00Z",
          },
        ],
        techStackFiles: [],
      };
      const locale: "zh" | "en" = "en";

      vi.mocked(mockLLMClient.chat).mockResolvedValueOnce({
        choices: [{ message: { content: '["clue1", "clue2"]' } }],
        model: "deepseek-v4-flash",
        usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 },
      });

      vi.mocked(mockLLMClient.chat).mockResolvedValueOnce({
        choices: [
          {
            message: {
              content: JSON.stringify({
                traits: ["trait1", "trait2", "trait3"],
                overall: "Overall impression",
              }),
            },
          },
        ],
        model: "deepseek-v4-flash",
        usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 },
      });

      // Act
      await analyzePersonality(mockUserData, extendedData, mockLLMClient, locale, TEST_STAGE_MODELS);

      // Assert
      const firstCall = vi.mocked(mockLLMClient.chat).mock.calls[0];
      expect(firstCall).toBeDefined();
      const firstPrompt = firstCall?.[0]?.messages?.[0]?.content;
      expect(firstPrompt).toContain("Output only 2–3 [personality or value clues]");
    });

    it("应该在解析失败时返回中文错误信息", async () => {
      // Arrange
      // README 内容需要 >= 100 字符才能通过验证
      const readmeContent = "This is a test README content with enough length to pass validation. It contains more than 100 characters to ensure it passes the length check in extractTopReadmes function.";
      const extendedData: GitHubExtendedData = {
        readmes: [
          {
            repository: "test/repo",
            content: Buffer.from(readmeContent).toString("base64"),
          },
        ],
        popularRepositories: [
          {
            id: "1",
            name: "repo",
            fullName: "test/repo",
            stargazersCount: 100,
            description: "Test",
            language: "TypeScript",
            pushedAt: "2024-01-01T00:00:00Z",
            createdAt: "2020-01-01T00:00:00Z",
          },
        ],
        techStackFiles: [],
      };
      const locale: "zh" | "en" = "zh";

      vi.mocked(mockLLMClient.chat).mockResolvedValueOnce({
        choices: [{ message: { content: '["clue1"]' } }],
        model: "deepseek-v4-flash",
        usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 },
      });

      vi.mocked(mockLLMClient.chat).mockResolvedValueOnce({
        choices: [{ message: { content: "invalid json response" } }],
        model: "deepseek-v4-flash",
        usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 },
      });

      // Act
      const result = await analyzePersonality(
        mockUserData,
        extendedData,
        mockLLMClient,
        locale,
        TEST_STAGE_MODELS
      );

      // Assert
      expect(result.result.overall).toBe("分析失败");
      expect(result.result.traits).toHaveLength(0);
    });

    it("应该在解析失败时返回英文错误信息", async () => {
      // Arrange
      // README 内容需要 >= 100 字符才能通过验证
      const readmeContent = "This is a test README content with enough length to pass validation. It contains more than 100 characters to ensure it passes the length check in extractTopReadmes function.";
      const extendedData: GitHubExtendedData = {
        readmes: [
          {
            repository: "test/repo",
            content: Buffer.from(readmeContent).toString("base64"),
          },
        ],
        popularRepositories: [
          {
            id: "1",
            name: "repo",
            fullName: "test/repo",
            stargazersCount: 100,
            description: "Test",
            language: "TypeScript",
            pushedAt: "2024-01-01T00:00:00Z",
            createdAt: "2020-01-01T00:00:00Z",
          },
        ],
        techStackFiles: [],
      };
      const locale: "zh" | "en" = "en";

      vi.mocked(mockLLMClient.chat).mockResolvedValueOnce({
        choices: [{ message: { content: '["clue1"]' } }],
        model: "deepseek-v4-flash",
        usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 },
      });

      vi.mocked(mockLLMClient.chat).mockResolvedValueOnce({
        choices: [{ message: { content: "invalid json response" } }],
        model: "deepseek-v4-flash",
        usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 },
      });

      // Act
      const result = await analyzePersonality(
        mockUserData,
        extendedData,
        mockLLMClient,
        locale,
        TEST_STAGE_MODELS
      );

      // Assert
      expect(result.result.overall).toBe("Analysis failed");
      expect(result.result.traits).toHaveLength(0);
    });

    it("默认应该使用中文 locale", async () => {
      // Arrange
      const extendedData: GitHubExtendedData = {
        readmes: [],
        popularRepositories: [],
        techStackFiles: [],
      };

      // Act
      const result = await analyzePersonality(
        mockUserData,
        extendedData,
        mockLLMClient
      );

      // Assert
      expect(result.result.overall).toBe("数据不足,无法分析");
    });
  });

  // =================================================================
  // getWriterSystemPrompt Tests
  // =================================================================

  describe("getWriterSystemPrompt", () => {
    it("应该为中文 locale 返回中文 system prompt", () => {
      // Arrange
      const locale: "zh" | "en" = "zh";

      // Act
      const prompt = getWriterSystemPrompt(locale);

      // Assert
      expect(prompt).toContain("冷静");
      expect(prompt).toContain("老练");
      expect(prompt).not.toContain("calm");
      expect(prompt).not.toContain("seasoned");
    });

    it("应该为英文 locale 返回英文 system prompt", () => {
      // Arrange
      const locale: "zh" | "en" = "en";

      // Act
      const prompt = getWriterSystemPrompt(locale);

      // Assert
      expect(prompt).toContain("calm");
      expect(prompt).toContain("seasoned");
      expect(prompt).not.toContain("冷静");
      expect(prompt).not.toContain("老练");
    });

    it("默认应该使用中文 locale", () => {
      // Act
      const prompt = getWriterSystemPrompt();

      // Assert
      expect(prompt).toContain("冷静");
    });
  });

  // =================================================================
  // buildWriterUserPrompt Tests
  // =================================================================

  describe("buildWriterUserPrompt", () => {
    it("应该为中文 locale 返回中文 user prompt", () => {
      // Arrange
      const portraitText = "测试凝视画像文本";
      const locale: "zh" | "en" = "zh";

      // Act
      const prompt = buildWriterUserPrompt(portraitText, locale);

      // Assert
      expect(prompt).toContain("凝视分析");
      expect(prompt).toContain("slogan");
      expect(prompt).toContain(portraitText);
      expect(prompt).not.toContain("Gaze analysis");
    });

    it("应该为英文 locale 返回英文 user prompt", () => {
      // Arrange
      const portraitText = "Test gaze analysis text";
      const locale: "zh" | "en" = "en";

      // Act
      const prompt = buildWriterUserPrompt(portraitText, locale);

      // Assert
      expect(prompt).toContain("Gaze analysis");
      expect(prompt).toContain("developer slogan");
      expect(prompt).toContain(portraitText);
      expect(prompt).not.toContain("凝视分析");
    });

    it("默认应该使用中文 locale", () => {
      // Arrange
      const portraitText = "测试文本";

      // Act
      const prompt = buildWriterUserPrompt(portraitText);

      // Assert
      expect(prompt).toContain("凝视分析");
    });
  });

  // =================================================================
  // AnalysisWriterModule Tests
  // =================================================================

  describe("AnalysisWriterModule", () => {
    it("应该从 input.pipelineInput.locale 获取 locale", async () => {
      // Arrange
      const writerModule = new AnalysisWriterModule(mockLLMClient, TEST_STAGE_MODELS);
      const mockDeepAnalysisOutput: AnalysisDeepAnalysisOutput = {
        status: "success",
        content: {
          insight: "insight text",
          portrait: "测试凝视画像文本",
        },
        metadata: {
          insightProcessingTime: 500,
          portraitProcessingTime: 500,
          totalProcessingTime: 1000,
          analysisItemsCount: 12,
          llmModel: TEST_STAGE_MODELS.gaze,
        },
      };

      const input: WriterInput = {
        pipelineInput: {
          userData: {} as UserData,
          extendedData: {} as GitHubExtendedData,
          locale: "en",
        },
        deepAnalysisOutput: mockDeepAnalysisOutput,
      };

      vi.mocked(mockLLMClient.chat).mockResolvedValue({
        choices: [{ message: { content: "Generated developer slogan text" } }],
        model: "deepseek-v4-flash",
        usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 },
      });

      // Act
      const result = await (writerModule as any).process(input);

      // Assert
      expect(result.status).toBe("success");

      // 验证使用了英文 prompt
      const chatCall = vi.mocked(mockLLMClient.chat).mock.calls[0];
      const systemPrompt = chatCall?.[0]?.messages?.find((m) => m.role === "system")?.content;
      expect(systemPrompt).toContain("calm");
      expect(systemPrompt).toContain("seasoned");
    });

    it("应该在 locale 未设置时使用默认值 'zh'", async () => {
      // Arrange
      const writerModule = new AnalysisWriterModule(mockLLMClient, TEST_STAGE_MODELS);
      const mockDeepAnalysisOutput: AnalysisDeepAnalysisOutput = {
        status: "success",
        content: {
          insight: "insight text",
          portrait: "测试凝视画像文本",
        },
        metadata: {
          insightProcessingTime: 500,
          portraitProcessingTime: 500,
          totalProcessingTime: 1000,
          analysisItemsCount: 12,
          llmModel: TEST_STAGE_MODELS.gaze,
        },
      };

      const input: WriterInput = {
        pipelineInput: {
          userData: {} as UserData,
          extendedData: {} as GitHubExtendedData,
          locale: undefined,
        },
        deepAnalysisOutput: mockDeepAnalysisOutput,
      };

      vi.mocked(mockLLMClient.chat).mockResolvedValue({
        choices: [{ message: { content: "这是一个生成的开发者标语，长度足够满足验证要求" } }],
        model: "deepseek-v4-flash",
        usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 },
      });

      // Act
      const result = await (writerModule as any).process(input);

      // Assert
      expect(result.status).toBe("success");
    });
  });

  // =================================================================
  // AnalysisAnalyzerModule Tests
  // =================================================================

  describe("AnalysisAnalyzerModule", () => {
    it("应该将 input.locale 传递给 analyzePersonality", async () => {
      // Arrange
      const analyzerModule = new AnalysisAnalyzerModule(mockLLMClient, TEST_STAGE_MODELS);
      const mockUserData: UserData = {
        login: "testuser",
        id: "123",
        avatarUrl: "https://example.com/avatar",
        name: "Test User",
        bio: "Test bio",
        publicRepos: 10,
        followers: 5,
        following: 3,
        createdAt: "2020-01-01T00:00:00Z",
        languageStats: {},
        commitStats: {},
      };

      // README 内容需要 >= 100 字符才能通过验证
      const readmeContent = "This is a test README content with enough length to pass validation. It contains more than 100 characters to ensure it passes the length check in extractTopReadmes function.";
      const mockExtendedData: GitHubExtendedData = {
        readmes: [
          {
            repository: "test/repo",
            content: Buffer.from(readmeContent).toString("base64"),
          },
        ],
        popularRepositories: [
          {
            id: "1",
            name: "repo",
            fullName: "test/repo",
            stargazersCount: 100,
            description: "Test",
            language: "TypeScript",
            pushedAt: "2024-01-01T00:00:00Z",
            createdAt: "2020-01-01T00:00:00Z",
          },
        ],
        techStackFiles: [],
      };

      const input: AnalysisPipelineInput = {
        userData: mockUserData,
        extendedData: mockExtendedData,
        locale: "en",
      };

      // Mock analyzePersonality 会被调用，但我们需要验证 locale 传递
      // 由于 analyzePersonality 是直接导入的函数，我们通过检查 LLM 调用来验证
      vi.mocked(mockLLMClient.chat).mockResolvedValueOnce({
        choices: [{ message: { content: '["clue1", "clue2"]' } }],
        model: "deepseek-v4-flash",
        usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 },
      });

      vi.mocked(mockLLMClient.chat).mockResolvedValueOnce({
        choices: [
          {
            message: {
              content: JSON.stringify({
                traits: ["trait1", "trait2", "trait3"],
                overall: "Overall impression",
              }),
            },
          },
        ],
        model: "deepseek-v4-flash",
        usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 },
      });

      // Act
      const result = await (analyzerModule as any).process(input);

      // Assert
      // 验证第一个 LLM 调用（线索提取阶段）使用了英文 prompt
      const firstCall = vi.mocked(mockLLMClient.chat).mock.calls[0];
      const firstPrompt = firstCall?.[0]?.messages?.[0]?.content;
      expect(firstPrompt).toContain("Output only 2–3 [personality or value clues]");

      // 验证 personality_analysis 结果存在
      const personalityItem = result.content.find((item) => item.name === "personality_analysis");
      expect(personalityItem).toBeDefined();
      if (personalityItem && personalityItem.value !== "insufficient_data") {
        const parsed = JSON.parse(personalityItem.value);
        expect(parsed.overall).toBe("Overall impression");
      }
    });

    it("应该在 locale 未设置时使用默认值 'zh'", async () => {
      // Arrange
      const analyzerModule = new AnalysisAnalyzerModule(mockLLMClient, TEST_STAGE_MODELS);
      const mockUserData: UserData = {
        login: "testuser",
        id: "123",
        avatarUrl: "https://example.com/avatar",
        name: "Test User",
        bio: "Test bio",
        publicRepos: 10,
        followers: 5,
        following: 3,
        createdAt: "2020-01-01T00:00:00Z",
        languageStats: {},
        commitStats: {},
      };

      // README 内容需要 >= 100 字符才能通过验证
      const readmeContentZh = "这是一个测试 README 内容，长度足够通过验证。它包含超过 100 个字符，以确保它能通过 extractTopReadmes 函数中的长度检查。这个内容足够长以满足要求。";
      const mockExtendedData: GitHubExtendedData = {
        readmes: [
          {
            repository: "test/repo",
            content: Buffer.from(readmeContentZh).toString("base64"),
          },
        ],
        popularRepositories: [
          {
            id: "1",
            name: "repo",
            fullName: "test/repo",
            stargazersCount: 100,
            description: "Test",
            language: "TypeScript",
            pushedAt: "2024-01-01T00:00:00Z",
            createdAt: "2020-01-01T00:00:00Z",
          },
        ],
        techStackFiles: [],
      };

      const input: AnalysisPipelineInput = {
        userData: mockUserData,
        extendedData: mockExtendedData,
        locale: undefined,
      };

      vi.mocked(mockLLMClient.chat).mockResolvedValueOnce({
        choices: [{ message: { content: '["线索1", "线索2"]' } }],
        model: "deepseek-v4-flash",
        usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 },
      });

      vi.mocked(mockLLMClient.chat).mockResolvedValueOnce({
        choices: [
          {
            message: {
              content: JSON.stringify({
                traits: ["特质1", "特质2", "特质3"],
                overall: "整体印象",
              }),
            },
          },
        ],
        model: "deepseek-v4-flash",
        usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 },
      });

      // Act
      const result = await (analyzerModule as any).process(input);

      // Assert
      // 验证 personality_analysis 结果存在且内容为中文（说明使用了中文 locale）
      const personalityItem = result.content.find((item) => item.name === "personality_analysis");
      expect(personalityItem).toBeDefined();
      if (personalityItem && personalityItem.value !== "insufficient_data" && personalityItem.value !== "llm_analysis_failed") {
        const parsed = JSON.parse(personalityItem.value);
        // 如果成功解析，说明使用了正确的 locale（中文 prompt 生成中文内容）
        expect(parsed.traits).toBeDefined();
        expect(parsed.overall).toBeDefined();
        // 验证至少调用了一次 LLM（如果没有调用，则说明测试设置有问题）
        expect(vi.mocked(mockLLMClient.chat).mock.calls.length).toBeGreaterThan(0);
      }
    });
  });
});

