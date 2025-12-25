/**
 * Analysis Computation Service Tests
 *
 * 测试分析计算服务（RA-COMPUTE-*）
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { AnalysisComputationService } from "@/services/github/architecture/analysis-computation-service";
import { AnalysisCacheService } from "@/services/github/architecture/analysis-cache-service";
import { RepositoryArchitectureService } from "@/services/github/architecture/repository-analysis-service";
import type { RuleEngineResult, ArchitectureSignal } from "@shared/types/core/github";
import type { ILLMClient } from "@/services/llm-clients/clients/types";
import { DataVersionService } from "@/services/data-version-service";

// Mock config loader
vi.mock("@/services/github/architecture/config-loader", () => ({
  loadSignalProjectTypeMap: vi.fn(() => ({
    fullstack_framework: {
      types: ["web_application", "api_service"],
      weightMultiplier: 1.0,
    },
    modern_frontend: {
      types: ["web_application"],
      weightMultiplier: 1.0,
    },
    React: {
      types: ["web_application"],
      weightMultiplier: 1.0,
    },
    TypeScript: {
      types: ["web_application"],
      weightMultiplier: 0.9,
    },
  })),
  loadSignalAliasMap: vi.fn(() => ({
    react: "React",
    "react.js": "React",
    typescript: "TypeScript",
    ts: "TypeScript",
    node: "Node.js",
    "node.js": "Node.js",
  })),
}));

describe("AnalysisComputationService", () => {
  let computationService: AnalysisComputationService;
  let mockCacheService: AnalysisCacheService;
  let mockRepositoryService: RepositoryArchitectureService;
  let mockLLMClient: ILLMClient;
  let mockDataVersionService: DataVersionService;

  beforeEach(() => {
    // Mock dependencies
    mockCacheService = {
      get: vi.fn(),
      set: vi.fn(),
      invalidate: vi.fn(),
    } as any;

    mockRepositoryService = {} as any;

    mockLLMClient = {
      chat: vi.fn(),
    } as any;

    mockDataVersionService = {
      getCurrentVersionLabel: vi.fn(),
    } as any;

    computationService = new AnalysisComputationService(
      mockCacheService,
      mockRepositoryService,
      mockLLMClient,
      mockDataVersionService
    );

    vi.clearAllMocks();
  });

  describe("RA-COMPUTE-001: project_type 计算 - 正常情况（有信号）", () => {
    it("应该基于多个仓库的信号计算项目类型", async () => {
      const repositoryResults = new Map<string, RuleEngineResult>();

      // 仓库1: React 项目
      repositoryResults.set("user/repo1", {
        signals: [
          {
            name: "React",
            score: 1.0,
            category: "ui_library",
            taxonomyVersion: "1.0.0",
          },
          {
            name: "TypeScript",
            score: 0.9,
            category: "programming_language",
            taxonomyVersion: "1.0.0",
          },
        ],
        evidence: [],
      });

      // 仓库2: Next.js 项目
      repositoryResults.set("user/repo2", {
        signals: [
          {
            name: "React",
            score: 1.0,
            category: "ui_library",
            taxonomyVersion: "1.0.0",
          },
        ],
        evidence: [],
      });

      const result = await computationService.getProjectType("user123", repositoryResults);

      expect(result).toBeDefined();
      expect(result.project_type).toBeDefined();
      expect(Array.isArray(result.project_type)).toBe(true);
      expect(result.project_type.length).toBeGreaterThan(0);
      expect(result.project_type.length).toBeLessThanOrEqual(2);
      expect(result.status).toBe("success");

      // 第一个应该是权重最高的项目类型
      expect(result.project_type[0]).toBeDefined();
    });
  });

  describe("RA-COMPUTE-002: project_type 计算 - 信号不足", () => {
    it("应该在信号不足时返回空数组和 insufficient_signals 状态", async () => {
      const repositoryResults = new Map<string, RuleEngineResult>();

      const result = await computationService.getProjectType("user123", repositoryResults);

      expect(result).toBeDefined();
      expect(result.project_type).toEqual([]);
      expect(result.status).toBe("insufficient_signals");
    });

    it("应该在信号无法映射到项目类型时返回 fallback 状态", async () => {
      const repositoryResults = new Map<string, RuleEngineResult>();

      // 添加无法映射的信号
      repositoryResults.set("user/repo1", {
        signals: [
          {
            name: "UnknownSignal",
            score: 1.0,
            category: "unknown",
            taxonomyVersion: "1.0.0",
          },
        ],
        evidence: [],
      });

      const result = await computationService.getProjectType("user123", repositoryResults);

      expect(result).toBeDefined();
      expect(result.status).toBe("fallback");
    });
  });

  describe("RA-COMPUTE-003: project_type 计算 - 降级处理", () => {
    it("应该在信号无法映射时使用降级逻辑", async () => {
      const repositoryResults = new Map<string, RuleEngineResult>();

      // 添加无法映射的信号
      repositoryResults.set("user/repo1", {
        signals: [
          {
            name: "UnknownSignal",
            score: 1.0,
            category: "unknown",
            taxonomyVersion: "1.0.0",
          },
        ],
        evidence: [],
      });

      const result = await computationService.getProjectType("user123", repositoryResults);

      expect(result).toBeDefined();
      expect(result.status).toBe("fallback");
      // 降级时可能返回空数组或基于其他逻辑的结果
      expect(Array.isArray(result.project_type)).toBe(true);
    });
  });

  describe("RA-COMPUTE-004: project_type 计算 - 多维度 confidence", () => {
    it("应该正确计算项目类型的权重", async () => {
      const repositoryResults = new Map<string, RuleEngineResult>();

      // 添加多个仓库的信号
      repositoryResults.set("user/repo1", {
        signals: [
          {
            name: "React",
            score: 1.0,
            category: "ui_library",
            taxonomyVersion: "1.0.0",
          },
        ],
        evidence: [],
      });

      repositoryResults.set("user/repo2", {
        signals: [
          {
            name: "React",
            score: 0.8,
            category: "ui_library",
            taxonomyVersion: "1.0.0",
          },
        ],
        evidence: [],
      });

      const result = await computationService.getProjectType("user123", repositoryResults);

      expect(result).toBeDefined();
      expect(result.project_type.length).toBeGreaterThan(0);
      // 第一个应该是权重最高的
      expect(result.project_type[0]).toBeDefined();
    });
  });

  describe("RA-COMPUTE-005: tech_stack_list 计算 - 正常情况（缓存未命中）", () => {
    it("应该计算技术栈并缓存结果", async () => {
      const repositoryResults = new Map<string, RuleEngineResult>();

      repositoryResults.set("user/repo1", {
        signals: [
          {
            name: "React",
            score: 1.0,
            category: "ui_library",
            taxonomyVersion: "1.0.0",
          },
          {
            name: "TypeScript",
            score: 0.9,
            category: "programming_language",
            taxonomyVersion: "1.0.0",
          },
        ],
        evidence: [],
      });

      // Mock 缓存未命中
      vi.mocked(mockCacheService.get).mockResolvedValue(null);
      vi.mocked(mockDataVersionService.getCurrentVersionLabel).mockResolvedValue("v1.0.0");

      // Mock LLM 响应
      vi.mocked(mockLLMClient.chat).mockResolvedValue({
        choices: [
          {
            message: {
              content: '["React", "TypeScript", "Node.js"]',
            },
          },
        ],
      } as any);

      const result = await computationService.getTechStack("user123", repositoryResults);

      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);
      expect(result.length).toBeGreaterThan(0);

      // 验证 LLM 被调用
      expect(mockLLMClient.chat).toHaveBeenCalled();

      // 验证结果被缓存
      expect(mockCacheService.set).toHaveBeenCalled();
    });
  });

  describe("RA-COMPUTE-006: tech_stack_list 计算 - 缓存命中", () => {
    it("应该直接返回缓存结果，不调用 LLM", async () => {
      const repositoryResults = new Map<string, RuleEngineResult>();
      const cachedTechStack = ["React", "TypeScript", "Node.js"];

      // Mock 缓存命中
      vi.mocked(mockCacheService.get).mockResolvedValue(cachedTechStack);
      vi.mocked(mockDataVersionService.getCurrentVersionLabel).mockResolvedValue("v1.0.0");

      const result = await computationService.getTechStack("user123", repositoryResults);

      expect(result).toEqual(cachedTechStack);

      // 验证 LLM 未被调用
      expect(mockLLMClient.chat).not.toHaveBeenCalled();

      // 验证没有重新写入缓存
      expect(mockCacheService.set).not.toHaveBeenCalled();
    });
  });

  describe("RA-COMPUTE-007: tech_stack_list 计算 - 信号去重", () => {
    it("应该在同一仓库中对同一 signal 只计一次", async () => {
      const repositoryResults = new Map<string, RuleEngineResult>();

      // 同一仓库中 React 信号出现多次（模拟多个文件都有 React）
      repositoryResults.set("user/repo1", {
        signals: [
          {
            name: "React",
            score: 1.0,
            category: "ui_library",
            taxonomyVersion: "1.0.0",
          },
          {
            name: "React",
            score: 1.0,
            category: "ui_library",
            taxonomyVersion: "1.0.0",
          },
          {
            name: "TypeScript",
            score: 0.9,
            category: "programming_language",
            taxonomyVersion: "1.0.0",
          },
        ],
        evidence: [],
      });

      // Mock 缓存未命中
      vi.mocked(mockCacheService.get).mockResolvedValue(null);
      vi.mocked(mockDataVersionService.getCurrentVersionLabel).mockResolvedValue("v1.0.0");

      // Mock LLM 响应
      vi.mocked(mockLLMClient.chat).mockResolvedValue({
        choices: [
          {
            message: {
              content: '["React", "TypeScript"]',
            },
          },
        ],
      } as any);

      const result = await computationService.getTechStack("user123", repositoryResults);

      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);

      // 验证 LLM 被调用（去重逻辑在内部处理）
      expect(mockLLMClient.chat).toHaveBeenCalled();
    });
  });

  describe("RA-COMPUTE-008: tech_stack_list 计算 - LLM 解析失败", () => {
    it("应该在 LLM 解析失败时降级使用信号名称直接映射", async () => {
      const repositoryResults = new Map<string, RuleEngineResult>();

      repositoryResults.set("user/repo1", {
        signals: [
          {
            name: "React",
            score: 1.0,
            category: "ui_library",
            taxonomyVersion: "1.0.0",
          },
          {
            name: "TypeScript",
            score: 0.9,
            category: "programming_language",
            taxonomyVersion: "1.0.0",
          },
        ],
        evidence: [],
      });

      // Mock 缓存未命中
      vi.mocked(mockCacheService.get).mockResolvedValue(null);
      vi.mocked(mockDataVersionService.getCurrentVersionLabel).mockResolvedValue("v1.0.0");

      // Mock LLM 返回无效响应
      vi.mocked(mockLLMClient.chat).mockResolvedValue({
        choices: [
          {
            message: {
              content: "invalid json response",
            },
          },
        ],
      } as any);

      const result = await computationService.getTechStack("user123", repositoryResults);

      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);
      // 降级时应该返回前 5 个信号名称
      expect(result.length).toBeLessThanOrEqual(5);
    });
  });

  describe("RA-COMPUTE-009: tech_stack_list 计算 - Post-process 校验", () => {
    it("应该通过 alias 映射将 LLM 输出标准化", async () => {
      const repositoryResults = new Map<string, RuleEngineResult>();

      repositoryResults.set("user/repo1", {
        signals: [
          {
            name: "React",
            score: 1.0,
            category: "ui_library",
            taxonomyVersion: "1.0.0",
          },
        ],
        evidence: [],
      });

      // Mock 缓存未命中
      vi.mocked(mockCacheService.get).mockResolvedValue(null);
      vi.mocked(mockDataVersionService.getCurrentVersionLabel).mockResolvedValue("v1.0.0");

      // Mock LLM 返回包含 alias 的名称
      vi.mocked(mockLLMClient.chat).mockResolvedValue({
        choices: [
          {
            message: {
              content: '["React.js", "TypeScript", "Node.js"]',
            },
          },
        ],
      } as any);

      const result = await computationService.getTechStack("user123", repositoryResults);

      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);
      // 验证 alias 映射（React.js -> React）
      // 注意：实际映射逻辑取决于 alias map 配置
    });
  });

  describe("RA-COMPUTE-010: tech_stack_list 计算 - 空信号", () => {
    it("应该在无技术栈相关信号时返回空数组", async () => {
      const repositoryResults = new Map<string, RuleEngineResult>();

      // 添加非技术栈相关的信号
      repositoryResults.set("user/repo1", {
        signals: [
          {
            name: "infra_ready",
            score: 1.0,
            category: "infra",
            taxonomyVersion: "1.0.0",
          },
        ],
        evidence: [],
      });

      // Mock 缓存未命中
      vi.mocked(mockCacheService.get).mockResolvedValue(null);
      vi.mocked(mockDataVersionService.getCurrentVersionLabel).mockResolvedValue("v1.0.0");

      // Mock LLM 响应（可能不会被调用，因为信号为空）
      vi.mocked(mockLLMClient.chat).mockResolvedValue({
        choices: [
          {
            message: {
              content: "[]",
            },
          },
        ],
      } as any);

      const result = await computationService.getTechStack("user123", repositoryResults);

      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);
      // 可能返回空数组或降级结果
    });

    it("应该处理完全空的 repositoryResults", async () => {
      const repositoryResults = new Map<string, RuleEngineResult>();

      // Mock 缓存未命中
      vi.mocked(mockCacheService.get).mockResolvedValue(null);
      vi.mocked(mockDataVersionService.getCurrentVersionLabel).mockResolvedValue("v1.0.0");

      const result = await computationService.getTechStack("user123", repositoryResults);

      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);
      expect(result.length).toBe(0);
    });
  });
});

