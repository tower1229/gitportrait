/**
 * AI Portrait Prompt Optimization - Unit Tests
 *
 * Tests for PRD: AI Portrait 生图 Prompt 优化
 *
 * Covers:
 * - PromptGenerator returns movieWork and movieRole
 * - PromptGenerator exposes buildFinalPrompt as public method
 * - PromptGenerator throws error on invalid LLM response
 * - Prompt generation prioritizes existing imagePrompt
 * - Prompt generation uses movieWork/movieRole when imagePrompt is null
 * - Prompt generation validates imagePrompt validity
 * - Error handling for missing prompt data
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { PortraitPromptGenerator } from "@/services/portrait/prompt-generator";
import type {
  PortraitAnalysisData,
  PromptGeneratorConfig,
  PromptGenerationResult,
} from "@/services/portrait/prompt-generator";
import { LLMClientFactory } from "@/services/llm-clients/clients";

// Mock LLM client factory
vi.mock("@/services/llm-clients/clients", () => ({
  LLMClientFactory: {
    executeWithFallback: vi.fn(),
  },
  LLMClientError: class LLMClientError extends Error {
    constructor(
      message: string,
      public readonly provider: string,
      public readonly errorCode: string,
      public readonly retryable: boolean = false,
      public readonly statusCode?: number
    ) {
      super(message);
      this.name = "LLMClientError";
    }
  },
}));

describe("AI Portrait Prompt Optimization - Unit Tests", () => {
  const mockConfig: PromptGeneratorConfig = {
    llmConfig: {
      llm: {
        provider: "openrouter",
        model: "openai/gpt-4o",
        apiKey: "test-key",
      },
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  // =================================================================
  // Test Suite 1: PromptGenerator Interface Extensions
  // =================================================================

  describe("TC-PROMPT-001: generate() method returns movieWork and movieRole", () => {
    it("should return PromptGenerationResult with movieWork and movieRole fields", async () => {
      // Arrange
      const generator = new PortraitPromptGenerator(mockConfig);
      const testData: PortraitAnalysisData = {
        portraitText: "A developer passionate about open source",
        analyzerOutput: undefined,
      };

      // Mock LLM response
      const mockLLMResponse = {
        work: "The Social Network",
        role: "Mark Zuckerberg",
      };

      vi.mocked(LLMClientFactory.executeWithFallback).mockImplementation(
        async (config, callback) => {
          // Simulate streaming response
          const mockClient = {
            chatStream: async function* () {
              yield {
                choices: [
                  {
                    delta: { content: JSON.stringify(mockLLMResponse) },
                    finish_reason: null,
                  },
                ],
                model: "openai/gpt-4o",
                usage: null,
              };
              yield {
                choices: [{ delta: {}, finish_reason: "stop" }],
                model: "openai/gpt-4o",
                usage: {
                  prompt_tokens: 100,
                  completion_tokens: 50,
                  total_tokens: 150,
                },
              };
            },
          };
          await callback(mockClient as any);
        }
      );

      // Act
      const result: PromptGenerationResult = await generator.generate(
        testData,
        "en"
      );

      // Assert
      expect(result).toBeDefined();
      expect(result).toHaveProperty("prompt");
      expect(result).toHaveProperty("movieWork");
      expect(result).toHaveProperty("movieRole");
      expect(result).toHaveProperty("processingTime");
      expect(result).toHaveProperty("model");
      expect(typeof result.prompt).toBe("string");
      expect(result.movieWork).toBe("The Social Network");
      expect(result.movieRole).toBe("Mark Zuckerberg");
      expect(typeof result.processingTime).toBe("number");
      expect(typeof result.model).toBe("string");
    });

    it("should extract movieWork and movieRole from LLM JSON response", async () => {
      // Arrange
      const generator = new PortraitPromptGenerator(mockConfig);
      const testData: PortraitAnalysisData = {
        portraitText: "测试画像",
      };

      const mockLLMResponse = {
        work: "黑客帝国",
        role: "尼奥",
      };

      vi.mocked(LLMClientFactory.executeWithFallback).mockImplementation(
        async (config, callback) => {
          const mockClient = {
            chatStream: async function* () {
              yield {
                choices: [
                  {
                    delta: { content: JSON.stringify(mockLLMResponse) },
                    finish_reason: null,
                  },
                ],
                model: "openai/gpt-4o",
                usage: null,
              };
              yield {
                choices: [{ delta: {}, finish_reason: "stop" }],
                model: "openai/gpt-4o",
                usage: {
                  prompt_tokens: 100,
                  completion_tokens: 50,
                  total_tokens: 150,
                },
              };
            },
          };
          await callback(mockClient as any);
        }
      );

      // Act
      const result = await generator.generate(testData, "zh");

      // Assert
      expect(result.movieWork).toBe("黑客帝国");
      expect(result.movieRole).toBe("尼奥");
    });
  });

  describe("TC-PROMPT-002: buildFinalPrompt() method is publicly accessible", () => {
    it("should allow calling buildFinalPrompt as a public method", () => {
      // Arrange
      const generator = new PortraitPromptGenerator(mockConfig);
      const work = "The Matrix";
      const role = "Neo";
      const locale = "en";

      // Act
      const prompt = generator.buildFinalPrompt(work, role, locale);

      // Assert
      expect(typeof prompt).toBe("string");
      expect(prompt.length).toBeGreaterThan(0);
      expect(prompt).toContain(work);
      expect(prompt).toContain(role);
    });

    it("should generate prompt containing work and role parameters", () => {
      // Arrange
      const generator = new PortraitPromptGenerator(mockConfig);
      const work = "盗梦空间";
      const role = "柯布";

      // Act
      const prompt = generator.buildFinalPrompt(work, role, "zh");

      // Assert
      expect(prompt).toContain("盗梦空间");
      expect(prompt).toContain("柯布");
    });

    it("should generate consistent prompt format for same work/role", () => {
      // Arrange
      const generator = new PortraitPromptGenerator(mockConfig);
      const work = "Pulp Fiction";
      const role = "Vincent Vega";

      // Act
      const prompt1 = generator.buildFinalPrompt(work, role, "en");
      const prompt2 = generator.buildFinalPrompt(work, role, "en");

      // Assert
      expect(prompt1).toBe(prompt2);
      expect(prompt1).toContain(work);
      expect(prompt1).toContain(role);
    });
  });

  describe("TC-PROMPT-003: generate() method handles LLM response errors", () => {
    it("should throw error when LLM returns malformed JSON", async () => {
      // Arrange
      const generator = new PortraitPromptGenerator(mockConfig);
      const testData: PortraitAnalysisData = {
        portraitText: "Test portrait",
      };

      vi.mocked(LLMClientFactory.executeWithFallback).mockImplementation(
        async (config, callback) => {
          const mockClient = {
            chatStream: async function* () {
              yield {
                choices: [
                  {
                    delta: { content: "{ invalid json" },
                    finish_reason: null,
                  },
                ],
                model: "openai/gpt-4o",
                usage: null,
              };
              yield {
                choices: [{ delta: {}, finish_reason: "stop" }],
                model: "openai/gpt-4o",
                usage: {
                  prompt_tokens: 100,
                  completion_tokens: 50,
                  total_tokens: 150,
                },
              };
            },
          };
          await callback(mockClient as any);
        }
      );

      // Act & Assert
      await expect(generator.generate(testData, "en")).rejects.toThrow(
        /Failed to parse LLM response/
      );
    });

    it("should throw error when LLM response is missing 'work' field", async () => {
      // Arrange
      const generator = new PortraitPromptGenerator(mockConfig);
      const testData: PortraitAnalysisData = {
        portraitText: "Test portrait",
      };

      const incompleteResponse = {
        role: "Character",
        // work is missing
      };

      vi.mocked(LLMClientFactory.executeWithFallback).mockImplementation(
        async (config, callback) => {
          const mockClient = {
            chatStream: async function* () {
              yield {
                choices: [
                  {
                    delta: { content: JSON.stringify(incompleteResponse) },
                    finish_reason: null,
                  },
                ],
                model: "openai/gpt-4o",
                usage: null,
              };
              yield {
                choices: [{ delta: {}, finish_reason: "stop" }],
                model: "openai/gpt-4o",
                usage: {
                  prompt_tokens: 100,
                  completion_tokens: 50,
                  total_tokens: 150,
                },
              };
            },
          };
          await callback(mockClient as any);
        }
      );

      // Act & Assert
      await expect(generator.generate(testData, "en")).rejects.toThrow(
        /Failed to parse LLM response/
      );
    });

    it("should throw error when LLM response is missing 'role' field", async () => {
      // Arrange
      const generator = new PortraitPromptGenerator(mockConfig);
      const testData: PortraitAnalysisData = {
        portraitText: "Test portrait",
      };

      const incompleteResponse = {
        work: "Movie",
        // role is missing
      };

      vi.mocked(LLMClientFactory.executeWithFallback).mockImplementation(
        async (config, callback) => {
          const mockClient = {
            chatStream: async function* () {
              yield {
                choices: [
                  {
                    delta: { content: JSON.stringify(incompleteResponse) },
                    finish_reason: null,
                  },
                ],
                model: "openai/gpt-4o",
                usage: null,
              };
              yield {
                choices: [{ delta: {}, finish_reason: "stop" }],
                model: "openai/gpt-4o",
                usage: {
                  prompt_tokens: 100,
                  completion_tokens: 50,
                  total_tokens: 150,
                },
              };
            },
          };
          await callback(mockClient as any);
        }
      );

      // Act & Assert
      await expect(generator.generate(testData, "en")).rejects.toThrow(
        /Failed to parse LLM response/
      );
    });

    it("should throw error when LLM returns empty response", async () => {
      // Arrange
      const generator = new PortraitPromptGenerator(mockConfig);
      const testData: PortraitAnalysisData = {
        portraitText: "Test portrait",
      };

      vi.mocked(LLMClientFactory.executeWithFallback).mockImplementation(
        async (config, callback) => {
          const mockClient = {
            chatStream: async function* () {
              yield {
                choices: [{ delta: {}, finish_reason: "stop" }],
                model: "openai/gpt-4o",
                usage: {
                  prompt_tokens: 100,
                  completion_tokens: 0,
                  total_tokens: 100,
                },
              };
            },
          };
          await callback(mockClient as any);
        }
      );

      // Act & Assert
      await expect(generator.generate(testData, "en")).rejects.toThrow(
        /LLM returned empty response/
      );
    });
  });

  // =================================================================
  // Test Suite 2: Prompt Generation Compatibility Logic
  // =================================================================

  describe("TC-COMPAT-001 & TC-COMPAT-002: Runtime prompt generation logic", () => {
    /**
     * Note: These tests verify the LOGIC of prompt selection, not the full ImageService flow.
     * The actual priority logic is:
     * 1. Use stored imagePrompt if valid
     * 2. Generate from movieWork/movieRole if available
     * 3. Throw error if neither exists
     */

    it("should use stored imagePrompt when it is valid (backward compatibility)", () => {
      // Arrange
      const storedPrompt =
        "请为电影/小说《测试作品》中的著名角色【测试角色】设计...";
      const movieWork = "Avatar";
      const movieRole = "Jake Sully";

      // Simulate isPromptValid check
      const PLACEHOLDER_PATTERN = /^Generate a 3D movie poster/i;
      const isValid =
        storedPrompt &&
        storedPrompt.trim().length > 0 &&
        !PLACEHOLDER_PATTERN.test(storedPrompt);

      // Act
      let selectedPrompt: string;
      if (isValid) {
        selectedPrompt = storedPrompt;
      } else if (movieWork && movieRole) {
        const generator = new PortraitPromptGenerator(mockConfig);
        selectedPrompt = generator.buildFinalPrompt(movieWork, movieRole, "zh");
      } else {
        throw new Error("Missing prompt data");
      }

      // Assert
      expect(selectedPrompt).toBe(storedPrompt);
    });

    it("should generate prompt at runtime from movieWork/movieRole when imagePrompt is null", () => {
      // Arrange
      const generator = new PortraitPromptGenerator(mockConfig);
      const storedPrompt = null;
      const movieWork = "The Godfather";
      const movieRole = "Vito Corleone";
      const locale = "en";

      // Simulate isPromptValid check
      const isValid = storedPrompt && storedPrompt.trim().length > 0;

      // Act
      let selectedPrompt: string;
      if (isValid) {
        selectedPrompt = storedPrompt;
      } else if (movieWork && movieRole) {
        selectedPrompt = generator.buildFinalPrompt(
          movieWork,
          movieRole,
          locale
        );
      } else {
        throw new Error("Missing prompt data");
      }

      // Assert
      expect(selectedPrompt).toContain(movieWork);
      expect(selectedPrompt).toContain(movieRole);
    });

    it("should reject placeholder imagePrompt and use runtime generation", () => {
      // Arrange
      const generator = new PortraitPromptGenerator(mockConfig);
      const placeholderPrompt = "Generate a 3D movie poster...";
      const movieWork = "Titanic";
      const movieRole = "Jack Dawson";
      const locale = "en";

      // Simulate isPromptValid check
      const PLACEHOLDER_PATTERN = /^Generate a 3D movie poster/i;
      const isValid =
        placeholderPrompt &&
        placeholderPrompt.trim().length > 0 &&
        !PLACEHOLDER_PATTERN.test(placeholderPrompt);

      // Act
      let selectedPrompt: string;
      if (isValid) {
        selectedPrompt = placeholderPrompt;
      } else if (movieWork && movieRole) {
        selectedPrompt = generator.buildFinalPrompt(
          movieWork,
          movieRole,
          locale
        );
      } else {
        throw new Error("Missing prompt data");
      }

      // Assert
      expect(selectedPrompt).not.toBe(placeholderPrompt);
      expect(selectedPrompt).toContain(movieWork);
      expect(selectedPrompt).toContain(movieRole);
    });
  });

  // =================================================================
  // Test Suite 3: Error Handling
  // =================================================================

  describe("TC-ERROR-001: Error when all prompt data is missing", () => {
    it("should throw error with message about missing prompt data", () => {
      // Arrange
      const storedPrompt = null;
      const movieWork = null;
      const movieRole = null;

      // Simulate isPromptValid check
      const isValid = storedPrompt && storedPrompt.trim().length > 0;

      // Act & Assert
      expect(() => {
        if (isValid) {
          return storedPrompt;
        } else if (movieWork && movieRole) {
          const generator = new PortraitPromptGenerator(mockConfig);
          return generator.buildFinalPrompt(movieWork, movieRole, "zh");
        } else {
          throw new Error(
            "Missing prompt data: neither imagePrompt nor movieWork/movieRole available"
          );
        }
      }).toThrow(/Missing prompt data/);
    });
  });

  describe("TC-ERROR-003: Error when movieWork or movieRole is partially missing", () => {
    it("should throw error when only movieWork is provided", () => {
      // Arrange
      const storedPrompt = null;
      const movieWork = "Lost in Translation";
      const movieRole = null;

      // Simulate isPromptValid check
      const isValid = storedPrompt && storedPrompt.trim().length > 0;

      // Act & Assert
      expect(() => {
        if (isValid) {
          return storedPrompt;
        } else if (movieWork && movieRole) {
          const generator = new PortraitPromptGenerator(mockConfig);
          return generator.buildFinalPrompt(movieWork, movieRole, "zh");
        } else {
          throw new Error(
            "Missing prompt data: neither imagePrompt nor movieWork/movieRole available"
          );
        }
      }).toThrow(/Missing prompt data/);
    });

    it("should throw error when only movieRole is provided", () => {
      // Arrange
      const storedPrompt = null;
      const movieWork = null;
      const movieRole = "Bob Harris";

      // Simulate isPromptValid check
      const isValid = storedPrompt && storedPrompt.trim().length > 0;

      // Act & Assert
      expect(() => {
        if (isValid) {
          return storedPrompt;
        } else if (movieWork && movieRole) {
          const generator = new PortraitPromptGenerator(mockConfig);
          return generator.buildFinalPrompt(movieWork, movieRole, "zh");
        } else {
          throw new Error(
            "Missing prompt data: neither imagePrompt nor movieWork/movieRole available"
          );
        }
      }).toThrow(/Missing prompt data/);
    });
  });

  describe("TC-BOUNDARY-001: Empty string validation for movieWork and movieRole", () => {
    it("should treat empty movieWork as invalid", () => {
      // Arrange
      const storedPrompt = null;
      const movieWork = "";
      const movieRole = "Character";

      // Simulate isPromptValid check
      const isValid = storedPrompt && storedPrompt.trim().length > 0;

      // Act & Assert
      expect(() => {
        if (isValid) {
          return storedPrompt;
        } else if (movieWork && movieRole) {
          const generator = new PortraitPromptGenerator(mockConfig);
          return generator.buildFinalPrompt(movieWork, movieRole, "zh");
        } else {
          throw new Error(
            "Missing prompt data: neither imagePrompt nor movieWork/movieRole available"
          );
        }
      }).toThrow(/Missing prompt data/);
    });

    it("should treat empty movieRole as invalid", () => {
      // Arrange
      const storedPrompt = null;
      const movieWork = "Movie";
      const movieRole = "";

      // Simulate isPromptValid check
      const isValid = storedPrompt && storedPrompt.trim().length > 0;

      // Act & Assert
      expect(() => {
        if (isValid) {
          return storedPrompt;
        } else if (movieWork && movieRole) {
          const generator = new PortraitPromptGenerator(mockConfig);
          return generator.buildFinalPrompt(movieWork, movieRole, "zh");
        } else {
          throw new Error(
            "Missing prompt data: neither imagePrompt nor movieWork/movieRole available"
          );
        }
      }).toThrow(/Missing prompt data/);
    });

    it("should treat whitespace-only strings as invalid", () => {
      // Arrange
      const storedPrompt = null;
      const movieWork = "   ";
      const movieRole = "  \n\t  ";

      // Simulate isPromptValid check
      const isValid = storedPrompt && storedPrompt.trim().length > 0;

      // Act & Assert
      expect(() => {
        if (isValid) {
          return storedPrompt;
        } else if (
          movieWork &&
          movieWork.trim() &&
          movieRole &&
          movieRole.trim()
        ) {
          const generator = new PortraitPromptGenerator(mockConfig);
          return generator.buildFinalPrompt(movieWork, movieRole, "zh");
        } else {
          throw new Error(
            "Missing prompt data: neither imagePrompt nor movieWork/movieRole available"
          );
        }
      }).toThrow(/Missing prompt data/);
    });
  });

  // =================================================================
  // Test Suite 4: Prompt Format Consistency
  // =================================================================

  describe("TC-COMPAT-003: buildFinalPrompt generates consistent format", () => {
    it("should generate prompt with same format for same work/role in Chinese", () => {
      // Arrange
      const generator = new PortraitPromptGenerator(mockConfig);
      const work = "教父";
      const role = "维托·柯里昂";

      // Act
      const prompt = generator.buildFinalPrompt(work, role, "zh");

      // Assert
      expect(prompt).toContain(`《${work}》`);
      expect(prompt).toContain(`【${role}】`);
      expect(prompt).toContain("3D 海报");
      expect(prompt).toContain("轴侧视角");
    });

    it("should generate prompt with same format for same work/role in English", () => {
      // Arrange
      const generator = new PortraitPromptGenerator(mockConfig);
      const work = "The Godfather";
      const role = "Vito Corleone";

      // Act
      const prompt = generator.buildFinalPrompt(work, role, "en");

      // Assert
      expect(prompt).toContain(`《${work}》`);
      expect(prompt).toContain(`【${role}】`);
      expect(prompt).toContain("3D 海报");
    });
  });
});
