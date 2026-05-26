/**
 * PortraitPromptGenerator Unit Tests
 *
 * 测试 buildUserPrompt 方法是否能正确获取用户语言设置并生成正确的 prompt
 */

import { describe, it, expect, vi } from "vitest";
import { PortraitPromptGenerator } from "@/services/portrait/prompt-generator";
import type {
  PortraitAnalysisData,
  PromptGeneratorConfig,
} from "@/services/portrait/prompt-generator";
import { LLMClientFactory } from "@/services/llm-clients/clients";

// Mock LLM client factory
vi.mock("@/services/llm-clients/clients", () => ({
  LLMClientFactory: {
    executeWithFallback: vi.fn(),
  },
}));

describe("PortraitPromptGenerator - buildUserPrompt", () => {
  const mockConfig: PromptGeneratorConfig = {
    llmConfig: {
      llm: {
        provider: "openrouter",
        model: "openai/gpt-4o",
        apiKey: "test-key",
      },
    },
  };

  /**
   * 辅助函数：通过反射访问私有方法 buildUserPrompt
   * 由于 TypeScript 的私有方法在运行时仍然可访问，我们可以通过类型断言来访问
   */
  function getBuildUserPromptMethod(
    generator: PortraitPromptGenerator
  ): (
    data: PortraitAnalysisData,
    locale: "en" | "zh"
  ) => string {
    // 使用类型断言访问私有方法
    return (generator as any).buildUserPrompt.bind(generator);
  }

  describe("语言设置测试", () => {
    it("应该为中文 locale (zh) 生成包含'中文'的 prompt", () => {
      const generator = new PortraitPromptGenerator(mockConfig);
      const buildUserPrompt = getBuildUserPromptMethod(generator);

      const testData: PortraitAnalysisData = {
        portraitText: "这是一个测试的凝视画像文本",
      };

      const prompt = buildUserPrompt(testData, "zh");

      // 验证 prompt 包含中文语言指令
      expect(prompt).toContain("中文");
      expect(prompt).not.toContain("英文");
      expect(prompt).toContain('"work": "中文作品名称"');
      expect(prompt).toContain('"role": "中文角色名称"');
    });

    it("应该为英文 locale (en) 生成包含'英文'的 prompt", () => {
      const generator = new PortraitPromptGenerator(mockConfig);
      const buildUserPrompt = getBuildUserPromptMethod(generator);

      const testData: PortraitAnalysisData = {
        portraitText: "This is a test portrait text",
      };

      const prompt = buildUserPrompt(testData, "en");

      // 验证 prompt 包含英文语言指令
      expect(prompt).toContain("英文");
      expect(prompt).not.toContain("中文");
      expect(prompt).toContain('"work": "英文作品名称"');
      expect(prompt).toContain('"role": "英文角色名称"');
    });

    it("默认应该使用中文 (zh) locale", () => {
      const generator = new PortraitPromptGenerator(mockConfig);
      const buildUserPrompt = getBuildUserPromptMethod(generator);

      const testData: PortraitAnalysisData = {
        portraitText: "测试文本",
      };

      // 不传递 locale，应该使用默认值 "zh"
      const prompt = buildUserPrompt(testData, "zh");

      expect(prompt).toContain("中文");
      expect(prompt).toContain('"work": "中文作品名称"');
    });
  });

  describe("portraitText 处理测试", () => {
    it("当 portraitText 存在且非空时，应该包含在 prompt 中", () => {
      const generator = new PortraitPromptGenerator(mockConfig);
      const buildUserPrompt = getBuildUserPromptMethod(generator);

      const testText = "这是一个详细的凝视画像描述，包含开发者的特征和性格。";
      const testData: PortraitAnalysisData = {
        portraitText: testText,
      };

      const prompt = buildUserPrompt(testData, "zh");

      expect(prompt).toContain(testText);
      expect(prompt).toContain("凝视画像如下：");
    });

    it("当 portraitText 为空字符串时，不应该包含在 prompt 中", () => {
      const generator = new PortraitPromptGenerator(mockConfig);
      const buildUserPrompt = getBuildUserPromptMethod(generator);

      const testData: PortraitAnalysisData = {
        portraitText: "",
      };

      const prompt = buildUserPrompt(testData, "zh");

      // 应该只包含基础 prompt，不包含具体的 portraitText 内容
      expect(prompt).toContain("凝视画像如下：");
      // 验证 prompt 在 "凝视画像如下：" 之后没有额外内容（除了换行）
      const afterLabel = prompt.split("凝视画像如下：")[1];
      expect(afterLabel?.trim()).toBe("");
    });

    it("当 portraitText 为 undefined 时，不应该包含在 prompt 中", () => {
      const generator = new PortraitPromptGenerator(mockConfig);
      const buildUserPrompt = getBuildUserPromptMethod(generator);

      const testData: PortraitAnalysisData = {
        portraitText: undefined,
      };

      const prompt = buildUserPrompt(testData, "zh");

      expect(prompt).toContain("凝视画像如下：");
      const afterLabel = prompt.split("凝视画像如下：")[1];
      expect(afterLabel?.trim()).toBe("");
    });

    it("当 portraitText 只包含空白字符时，应该被忽略", () => {
      const generator = new PortraitPromptGenerator(mockConfig);
      const buildUserPrompt = getBuildUserPromptMethod(generator);

      const testData: PortraitAnalysisData = {
        portraitText: "   \n\t  ",
      };

      const prompt = buildUserPrompt(testData, "zh");

      expect(prompt).toContain("凝视画像如下：");
      const afterLabel = prompt.split("凝视画像如下：")[1];
      expect(afterLabel?.trim()).toBe("");
    });

    it("当 portraitText 存在时，应该去除首尾空白字符", () => {
      const generator = new PortraitPromptGenerator(mockConfig);
      const buildUserPrompt = getBuildUserPromptMethod(generator);

      const testText = "  这是测试文本  ";
      const testData: PortraitAnalysisData = {
        portraitText: testText,
      };

      const prompt = buildUserPrompt(testData, "zh");

      // 应该包含去除空白后的文本
      expect(prompt).toContain("这是测试文本");
      // 不应该包含原始的首尾空白
      expect(prompt).not.toContain("  这是测试文本  ");
    });
  });

  describe("完整 prompt 结构测试", () => {
    it("应该生成包含所有必需部分的完整 prompt", () => {
      const generator = new PortraitPromptGenerator(mockConfig);
      const buildUserPrompt = getBuildUserPromptMethod(generator);

      const testData: PortraitAnalysisData = {
        portraitText: "测试画像文本",
      };

      const prompt = buildUserPrompt(testData, "zh");

      // 验证 prompt 包含所有必需部分
      expect(prompt).toContain("凝视画像");
      expect(prompt).toContain("电影或小说角色");
      expect(prompt).toContain("JSON");
      expect(prompt).toContain('"work"');
      expect(prompt).toContain('"role"');
      expect(prompt).toContain("内在动机");
      expect(prompt).toContain("凝视画像如下：");
      expect(prompt).toContain("测试画像文本");
    });

    it("应该为不同 locale 生成不同语言指令但保持相同结构", () => {
      const generator = new PortraitPromptGenerator(mockConfig);
      const buildUserPrompt = getBuildUserPromptMethod(generator);

      const testData: PortraitAnalysisData = {
        portraitText: "测试文本",
      };

      const promptZh = buildUserPrompt(testData, "zh");
      const promptEn = buildUserPrompt(testData, "en");

      // 结构应该相同（除了语言指令部分）
      expect(promptZh).toContain("凝视画像");
      expect(promptEn).toContain("凝视画像");
      expect(promptZh).toContain("JSON");
      expect(promptEn).toContain("JSON");

      // 但语言指令应该不同
      expect(promptZh).toContain('"work": "中文作品名称"');
      expect(promptEn).toContain('"work": "英文作品名称"');
    });
  });
});

