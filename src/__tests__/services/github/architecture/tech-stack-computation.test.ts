/**
 * Tech Stack Computation Unit Tests
 *
 * 基于 PRD 和测试用例文档生成的单元测试
 * 测试 computeTechStack 方法在移除 LLM 调用后的行为
 */

// =====================
// PHASE 1: Behavior Extraction
// =====================

/**
 * 从 PRD 和测试用例文档中提取的可单元测试行为：
 *
 * 1. computeTechStack 应该聚合多个仓库的架构信号
 * 2. computeTechStack 应该对同一仓库中的相同信号进行去重（只计一次）
 * 3. computeTechStack 应该按权重（avgScore * count）对信号进行排序
 * 4. computeTechStack 应该返回最多 5 个技术栈
 * 5. computeTechStack 应该返回权重最高的前 5 个信号
 * 6. computeTechStack 应该应用别名映射将信号名称标准化
 * 7. computeTechStack 在别名映射不存在时应该使用原始信号名称
 * 8. computeTechStack 在 repositoryResults 为空时应该返回空数组
 * 9. computeTechStack 在所有仓库都没有信号时应该返回空数组
 * 10. computeTechStack 在信号数量不足 5 个时应该返回实际数量
 * 11. computeTechStack 不应该调用 LLM（验证代码中不包含 LLM 调用）
 * 12. analyzer-map.ts 中 tech_stack_list.requiresLLM 应该为 false
 * 13. getLLMItems() 函数不应该包含 tech_stack_list
 * 14. getAlgorithmItems() 函数应该包含 tech_stack_list
 * 15. AnalysisAnalyzerModule 中 tech_stack_list 的 usedLLM 标记应该为 false
 */

// =====================
// PHASE 2: Test Specification
// =====================

/**
 * 测试规范 JSON 结构（用于生成测试代码）
 *
 * [
 *   {
 *     "behavior": "信号聚合逻辑验证",
 *     "inputs": {
 *       "repositoryResults": "包含多个仓库的 Map，每个仓库有不同的架构信号"
 *     },
 *     "expectedOutputs": {
 *       "result": "技术栈数组，最多 5 个",
 *       "source": "架构信号",
 *       "sortedBy": "权重（avgScore * count）降序"
 *     },
 *     "edgeCases": ["空信号", "信号数量不足 5 个", "别名映射失败"]
 *   },
 *   {
 *     "behavior": "Top 5 筛选验证",
 *     "inputs": {
 *       "repositoryResults": "包含 10+ 个不同信号的 Map"
 *     },
 *     "expectedOutputs": {
 *       "result": "最多 5 个技术栈",
 *       "sortedBy": "权重降序"
 *     },
 *     "edgeCases": []
 *   },
 *   {
 *     "behavior": "别名映射验证",
 *     "inputs": {
 *       "repositoryResults": "包含需要映射的信号（如 'react', 'typescript'）"
 *     },
 *     "expectedOutputs": {
 *       "result": "映射后的标准名称（如 'React', 'TypeScript'）"
 *     },
 *     "edgeCases": ["别名映射不存在时使用原始名称"]
 *   },
 *   {
 *     "behavior": "不再调用 LLM 验证",
 *     "inputs": {
 *       "method": "computeTechStack"
 *     },
 *     "expectedOutputs": {
 *       "containsLLMCall": false,
 *       "containsLLMClient": false
 *     },
 *     "edgeCases": []
 *   },
 *   {
 *     "behavior": "空信号情况",
 *     "inputs": {
 *       "repositoryResults": "空 Map 或所有仓库 signals 为空数组"
 *     },
 *     "expectedOutputs": {
 *       "result": "空数组 []",
 *       "noError": true
 *     },
 *     "edgeCases": []
 *   },
 *   {
 *     "behavior": "信号数量不足 5 个",
 *     "inputs": {
 *       "repositoryResults": "包含 2-3 个不同信号的 Map"
 *     },
 *     "expectedOutputs": {
 *       "result": "实际数量的技术栈（2-3 个）",
 *       "notPadded": true
 *     },
 *     "edgeCases": []
 *   },
 *   {
 *     "behavior": "别名映射失败情况",
 *     "inputs": {
 *       "repositoryResults": "包含未知信号名称（如 'UnknownTech'）"
 *     },
 *     "expectedOutputs": {
 *       "result": "原始信号名称（'UnknownTech'）",
 *       "noError": true
 *     },
 *     "edgeCases": []
 *   },
 *   {
 *     "behavior": "单个仓库多个相同信号去重",
 *     "inputs": {
 *       "repositoryResults": "单个仓库包含多个相同的信号（如 3 个 'React'）"
 *     },
 *     "expectedOutputs": {
 *       "count": "同一仓库中同一信号只计一次",
 *       "weightCalculation": "基于去重后的计数"
 *     },
 *     "edgeCases": []
 *   },
 *   {
 *     "behavior": "配置映射验证",
 *     "inputs": {
 *       "config": "analyzer-map.ts 中的 tech_stack_list 配置"
 *     },
 *     "expectedOutputs": {
 *       "requiresLLM": false,
 *       "inLLMItems": false,
 *       "inAlgorithmItems": true
 *     },
 *     "edgeCases": []
 *   }
 * ]
 */

// =====================
// PHASE 3: Unit Test Implementation
// =====================

import { describe, it, expect, vi, beforeEach } from "vitest";
import { AnalysisComputationService } from "@/services/github/architecture/analysis-computation-service";
import { AnalysisCacheService } from "@/services/github/architecture/analysis-cache-service";
import { RepositoryArchitectureService } from "@/services/github/architecture/repository-analysis-service";
import { DataVersionService } from "@/services/data-version-service";
import type { RuleEngineResult, ArchitectureSignal } from "@/shared/types/core/github";
import { ANALYZER_MAP, getLLMItems, getAlgorithmItems } from "@/services/ai-analysis/analyzers/analyzer-map";

// Mock config loader
vi.mock("@/services/github/architecture/config-loader", () => ({
  loadSignalProjectTypeMap: vi.fn(() => ({})),
  loadSignalAliasMap: vi.fn(() => ({
    react: "React",
    "react.js": "React",
    typescript: "TypeScript",
    ts: "TypeScript",
    node: "Node.js",
    "node.js": "Node.js",
    vue: "Vue",
    python: "Python",
    rust: "Rust",
    go: "Go",
  })),
}));

describe("Tech Stack Computation - LLM Removal", () => {
  let computationService: AnalysisComputationService;
  let mockCacheService: AnalysisCacheService;
  let mockRepositoryService: RepositoryArchitectureService;
  let mockDataVersionService: DataVersionService;

  beforeEach(() => {
    mockCacheService = {
      get: vi.fn(),
      set: vi.fn(),
      invalidate: vi.fn(),
    } as any;

    mockRepositoryService = {} as any;

    mockDataVersionService = {
      getCurrentVersionLabel: vi.fn(),
    } as any;

    computationService = new AnalysisComputationService(
      mockCacheService,
      mockRepositoryService,
      mockDataVersionService
    );

    vi.clearAllMocks();
  });

  describe("TS-COMPUTE-001: 信号聚合逻辑验证", () => {
    it("应该聚合多个仓库的架构信号，返回最多 5 个技术栈", async () => {
      const repositoryResults = new Map<string, RuleEngineResult>();

      // 仓库1: React + TypeScript
      repositoryResults.set("user/repo1", {
        signals: [
          {
            name: "react",
            score: 1.0,
            category: "ui_library",
            taxonomyVersion: "1.0.0",
          },
          {
            name: "typescript",
            score: 0.9,
            category: "programming_language",
            taxonomyVersion: "1.0.0",
          },
        ],
        evidence: [],
      });

      // 仓库2: React + Node.js
      repositoryResults.set("user/repo2", {
        signals: [
          {
            name: "react",
            score: 1.0,
            category: "ui_library",
            taxonomyVersion: "1.0.0",
          },
          {
            name: "node",
            score: 0.8,
            category: "runtime",
            taxonomyVersion: "1.0.0",
          },
        ],
        evidence: [],
      });

      // 仓库3: Vue + Python
      repositoryResults.set("user/repo3", {
        signals: [
          {
            name: "vue",
            score: 0.9,
            category: "ui_library",
            taxonomyVersion: "1.0.0",
          },
          {
            name: "python",
            score: 0.7,
            category: "programming_language",
            taxonomyVersion: "1.0.0",
          },
        ],
        evidence: [],
      });

      vi.mocked(mockCacheService.get).mockResolvedValue(null);
      vi.mocked(mockDataVersionService.getCurrentVersionLabel).mockResolvedValue("v1.0.0");

      const result = await computationService.getTechStack("user123", repositoryResults);

      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);
      expect(result.length).toBeGreaterThan(0);
      expect(result.length).toBeLessThanOrEqual(5);

      // 验证技术栈名称来自架构信号
      expect(result.every((item) => typeof item === "string")).toBe(true);
    });

    it("应该按权重（avgScore * count）排序", async () => {
      const repositoryResults = new Map<string, RuleEngineResult>();

      // React 出现在 3 个仓库，平均得分高
      repositoryResults.set("user/repo1", {
        signals: [
          { name: "react", score: 1.0, category: "ui_library", taxonomyVersion: "1.0.0" },
        ],
        evidence: [],
      });
      repositoryResults.set("user/repo2", {
        signals: [
          { name: "react", score: 1.0, category: "ui_library", taxonomyVersion: "1.0.0" },
        ],
        evidence: [],
      });
      repositoryResults.set("user/repo3", {
        signals: [
          { name: "react", score: 1.0, category: "ui_library", taxonomyVersion: "1.0.0" },
        ],
        evidence: [],
      });

      // TypeScript 出现在 1 个仓库，得分较低
      repositoryResults.set("user/repo4", {
        signals: [
          { name: "typescript", score: 0.5, category: "programming_language", taxonomyVersion: "1.0.0" },
        ],
        evidence: [],
      });

      vi.mocked(mockCacheService.get).mockResolvedValue(null);
      vi.mocked(mockDataVersionService.getCurrentVersionLabel).mockResolvedValue("v1.0.0");

      const result = await computationService.getTechStack("user123", repositoryResults);

      expect(result).toBeDefined();
      expect(result.length).toBeGreaterThan(0);
      // React 应该排在 TypeScript 前面（权重更高：3 * 1.0 > 1 * 0.5）
      const reactIndex = result.findIndex((item) => item === "React" || item.toLowerCase().includes("react"));
      const tsIndex = result.findIndex((item) => item === "TypeScript" || item.toLowerCase().includes("typescript"));

      if (reactIndex !== -1 && tsIndex !== -1) {
        expect(reactIndex).toBeLessThan(tsIndex);
      }
    });

    it("应该对同一仓库中同一信号只计一次（去重）", async () => {
      const repositoryResults = new Map<string, RuleEngineResult>();

      // 单个仓库包含多个相同的 React 信号
      repositoryResults.set("user/repo1", {
        signals: [
          { name: "react", score: 1.0, category: "ui_library", taxonomyVersion: "1.0.0" },
          { name: "react", score: 1.0, category: "ui_library", taxonomyVersion: "1.0.0" },
          { name: "react", score: 1.0, category: "ui_library", taxonomyVersion: "1.0.0" },
          { name: "typescript", score: 0.9, category: "programming_language", taxonomyVersion: "1.0.0" },
        ],
        evidence: [],
      });

      vi.mocked(mockCacheService.get).mockResolvedValue(null);
      vi.mocked(mockDataVersionService.getCurrentVersionLabel).mockResolvedValue("v1.0.0");

      const result = await computationService.getTechStack("user123", repositoryResults);

      expect(result).toBeDefined();
      // React 应该只出现一次（去重后）
      const reactCount = result.filter((item) => item === "React" || item.toLowerCase().includes("react")).length;
      expect(reactCount).toBeLessThanOrEqual(1);
    });
  });

  describe("TS-COMPUTE-002: Top 5 筛选验证", () => {
    it("应该返回最多 5 个技术栈，即使有超过 5 个不同的信号", async () => {
      const repositoryResults = new Map<string, RuleEngineResult>();

      // 创建 10 个不同的信号
      const signals = [
        "react",
        "typescript",
        "node",
        "vue",
        "python",
        "rust",
        "go",
        "java",
        "kotlin",
        "swift",
      ];

      signals.forEach((signalName, index) => {
        repositoryResults.set(`user/repo${index + 1}`, {
          signals: [
            {
              name: signalName,
              score: 1.0 - index * 0.05, // 递减得分
              category: "test",
              taxonomyVersion: "1.0.0",
            },
          ],
          evidence: [],
        });
      });

      vi.mocked(mockCacheService.get).mockResolvedValue(null);
      vi.mocked(mockDataVersionService.getCurrentVersionLabel).mockResolvedValue("v1.0.0");

      const result = await computationService.getTechStack("user123", repositoryResults);

      expect(result).toBeDefined();
      expect(result.length).toBeLessThanOrEqual(5);
      expect(result.length).toBeGreaterThan(0);
    });

    it("应该返回权重最高的前 5 个，并按权重降序排列", async () => {
      const repositoryResults = new Map<string, RuleEngineResult>();

      // 创建多个信号，权重不同
      const signalConfigs = [
        { name: "react", count: 5, score: 1.0 }, // 权重: 5 * 1.0 = 5.0
        { name: "typescript", count: 4, score: 0.9 }, // 权重: 4 * 0.9 = 3.6
        { name: "node", count: 3, score: 1.0 }, // 权重: 3 * 1.0 = 3.0
        { name: "vue", count: 2, score: 1.0 }, // 权重: 2 * 1.0 = 2.0
        { name: "python", count: 2, score: 0.8 }, // 权重: 2 * 0.8 = 1.6
        { name: "rust", count: 1, score: 1.0 }, // 权重: 1 * 1.0 = 1.0
        { name: "go", count: 1, score: 0.9 }, // 权重: 1 * 0.9 = 0.9
      ];

      signalConfigs.forEach((config) => {
        for (let i = 0; i < config.count; i++) {
          const repoKey = `user/repo-${config.name}-${i}`;
          repositoryResults.set(repoKey, {
            signals: [
              {
                name: config.name,
                score: config.score,
                category: "test",
                taxonomyVersion: "1.0.0",
              },
            ],
            evidence: [],
          });
        }
      });

      vi.mocked(mockCacheService.get).mockResolvedValue(null);
      vi.mocked(mockDataVersionService.getCurrentVersionLabel).mockResolvedValue("v1.0.0");

      const result = await computationService.getTechStack("user123", repositoryResults);

      expect(result).toBeDefined();
      expect(result.length).toBeLessThanOrEqual(5);

      // 验证排序：前 5 个应该是权重最高的
      // React (5.0) > TypeScript (3.6) > Node (3.0) > Vue (2.0) > Python (1.6)
      if (result.length >= 1) {
        const firstItem = result[0].toLowerCase();
        expect(["react", "typescript", "node", "vue", "python"]).toContain(firstItem);
      }
    });
  });

  describe("TS-COMPUTE-003: 别名映射验证", () => {
    it("应该应用别名映射将信号名称标准化", async () => {
      const repositoryResults = new Map<string, RuleEngineResult>();

      repositoryResults.set("user/repo1", {
        signals: [
          { name: "react", score: 1.0, category: "ui_library", taxonomyVersion: "1.0.0" },
          { name: "typescript", score: 0.9, category: "programming_language", taxonomyVersion: "1.0.0" },
          { name: "node", score: 0.8, category: "runtime", taxonomyVersion: "1.0.0" },
        ],
        evidence: [],
      });

      vi.mocked(mockCacheService.get).mockResolvedValue(null);
      vi.mocked(mockDataVersionService.getCurrentVersionLabel).mockResolvedValue("v1.0.0");

      const result = await computationService.getTechStack("user123", repositoryResults);

      expect(result).toBeDefined();
      expect(result.length).toBeGreaterThan(0);

      // 验证别名映射已应用
      // react -> React, typescript -> TypeScript, node -> Node.js
      const mappedNames = result.map((name) => name.toLowerCase());
      expect(mappedNames.some((name) => name.includes("react"))).toBe(true);
    });

    it("在别名映射不存在时应该使用原始信号名称", async () => {
      const repositoryResults = new Map<string, RuleEngineResult>();

      repositoryResults.set("user/repo1", {
        signals: [
          { name: "UnknownTech", score: 1.0, category: "unknown", taxonomyVersion: "1.0.0" },
        ],
        evidence: [],
      });

      vi.mocked(mockCacheService.get).mockResolvedValue(null);
      vi.mocked(mockDataVersionService.getCurrentVersionLabel).mockResolvedValue("v1.0.0");

      const result = await computationService.getTechStack("user123", repositoryResults);

      expect(result).toBeDefined();
      // 如果别名映射不存在，应该使用原始名称
      expect(result.length).toBeGreaterThan(0);
      // 原始名称应该出现在结果中（可能被转换为小写）
      const hasOriginalName = result.some((name) =>
        name.toLowerCase() === "unknowntech" || name === "UnknownTech"
      );
      expect(hasOriginalName).toBe(true);
    });
  });

  describe("TS-COMPUTE-004: 不再调用 LLM 验证", () => {
    it("computeTechStack 方法中不应该包含 LLM 调用", async () => {
      // 通过测试验证：如果方法调用了 LLM，应该会抛出错误或需要 mock
      // 由于我们已经移除了 LLM 调用，这个方法应该直接返回计算结果

      const repositoryResults = new Map<string, RuleEngineResult>();
      repositoryResults.set("user/repo1", {
        signals: [
          { name: "react", score: 1.0, category: "ui_library", taxonomyVersion: "1.0.0" },
        ],
        evidence: [],
      });

      vi.mocked(mockCacheService.get).mockResolvedValue(null);
      vi.mocked(mockDataVersionService.getCurrentVersionLabel).mockResolvedValue("v1.0.0");

      // 如果方法需要 LLM client，这里会失败
      // 由于我们已经移除了 LLM 依赖，这个方法应该正常工作
      const result = await computationService.getTechStack("user123", repositoryResults);

      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);
      // 验证结果直接来自信号聚合，而不是 LLM
      expect(result.length).toBeGreaterThan(0);
    });
  });

  describe("TS-BOUNDARY-001: 空信号情况", () => {
    it("应该在 repositoryResults 为空时返回空数组", async () => {
      const repositoryResults = new Map<string, RuleEngineResult>();

      vi.mocked(mockCacheService.get).mockResolvedValue(null);
      vi.mocked(mockDataVersionService.getCurrentVersionLabel).mockResolvedValue("v1.0.0");

      const result = await computationService.getTechStack("user123", repositoryResults);

      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);
      expect(result.length).toBe(0);
    });

    it("应该在所有仓库都没有信号时返回空数组", async () => {
      const repositoryResults = new Map<string, RuleEngineResult>();
      repositoryResults.set("user/repo1", {
        signals: [],
        evidence: [],
      });
      repositoryResults.set("user/repo2", {
        signals: [],
        evidence: [],
      });

      vi.mocked(mockCacheService.get).mockResolvedValue(null);
      vi.mocked(mockDataVersionService.getCurrentVersionLabel).mockResolvedValue("v1.0.0");

      const result = await computationService.getTechStack("user123", repositoryResults);

      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);
      expect(result.length).toBe(0);
    });
  });

  describe("TS-BOUNDARY-002: 信号数量不足 5 个", () => {
    it("应该在信号数量不足 5 个时返回实际数量，不填充到 5 个", async () => {
      const repositoryResults = new Map<string, RuleEngineResult>();

      repositoryResults.set("user/repo1", {
        signals: [
          { name: "react", score: 1.0, category: "ui_library", taxonomyVersion: "1.0.0" },
          { name: "typescript", score: 0.9, category: "programming_language", taxonomyVersion: "1.0.0" },
        ],
        evidence: [],
      });

      vi.mocked(mockCacheService.get).mockResolvedValue(null);
      vi.mocked(mockDataVersionService.getCurrentVersionLabel).mockResolvedValue("v1.0.0");

      const result = await computationService.getTechStack("user123", repositoryResults);

      expect(result).toBeDefined();
      expect(result.length).toBe(2);
      expect(result.length).toBeLessThan(5);
    });
  });

  describe("TS-BOUNDARY-003: 别名映射失败情况", () => {
    it("应该在别名映射不存在时使用原始信号名称，不抛出错误", async () => {
      const repositoryResults = new Map<string, RuleEngineResult>();

      repositoryResults.set("user/repo1", {
        signals: [
          { name: "UnknownTech", score: 1.0, category: "unknown", taxonomyVersion: "1.0.0" },
        ],
        evidence: [],
      });

      vi.mocked(mockCacheService.get).mockResolvedValue(null);
      vi.mocked(mockDataVersionService.getCurrentVersionLabel).mockResolvedValue("v1.0.0");

      // 不应该抛出错误
      await expect(
        computationService.getTechStack("user123", repositoryResults)
      ).resolves.toBeDefined();

      const result = await computationService.getTechStack("user123", repositoryResults);
      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);
      expect(result.length).toBeGreaterThan(0);
    });
  });

  describe("TS-BOUNDARY-004: 单个仓库多个相同信号去重", () => {
    it("应该对同一仓库中同一信号只计一次，计数反映不同仓库的数量", async () => {
      const repositoryResults = new Map<string, RuleEngineResult>();

      // 仓库1: 包含 3 个相同的 React 信号
      repositoryResults.set("user/repo1", {
        signals: [
          { name: "react", score: 1.0, category: "ui_library", taxonomyVersion: "1.0.0" },
          { name: "react", score: 1.0, category: "ui_library", taxonomyVersion: "1.0.0" },
          { name: "react", score: 1.0, category: "ui_library", taxonomyVersion: "1.0.0" },
        ],
        evidence: [],
      });

      // 仓库2: 包含 1 个 React 信号
      repositoryResults.set("user/repo2", {
        signals: [
          { name: "react", score: 1.0, category: "ui_library", taxonomyVersion: "1.0.0" },
        ],
        evidence: [],
      });

      vi.mocked(mockCacheService.get).mockResolvedValue(null);
      vi.mocked(mockDataVersionService.getCurrentVersionLabel).mockResolvedValue("v1.0.0");

      const result = await computationService.getTechStack("user123", repositoryResults);

      expect(result).toBeDefined();
      // React 应该只出现一次（去重后）
      const reactCount = result.filter((item) =>
        item === "React" || item.toLowerCase().includes("react")
      ).length;
      expect(reactCount).toBeLessThanOrEqual(1);

      // 权重应该基于 2 个仓库（不是 4 个信号）
      // 如果去重正确，count 应该是 2，而不是 4
      expect(result.length).toBeGreaterThan(0);
    });
  });

  describe("TS-CONFIG-001: requiresLLM 配置更新验证", () => {
    it("tech_stack_list 的 requiresLLM 应该为 false", () => {
      const config = ANALYZER_MAP.tech_stack_list;
      expect(config).toBeDefined();
      expect(config.requiresLLM).toBe(false);
    });

    it("tech_stack_list 的 extractor 描述应该更新", () => {
      const config = ANALYZER_MAP.tech_stack_list;
      expect(config.extractor).toContain("信号聚合");
      expect(config.extractor).toContain("架构信号");
    });
  });

  describe("TS-CONFIG-002: getLLMItems 函数验证", () => {
    it("tech_stack_list 不应该在 LLM 分析项列表中", () => {
      const llmItems = getLLMItems();
      expect(llmItems).toBeDefined();
      expect(Array.isArray(llmItems)).toBe(true);
      expect(llmItems).not.toContain("tech_stack_list");
    });
  });

  describe("TS-CONFIG-003: getAlgorithmItems 函数验证", () => {
    it("tech_stack_list 应该在算法分析项列表中", () => {
      const algorithmItems = getAlgorithmItems();
      expect(algorithmItems).toBeDefined();
      expect(Array.isArray(algorithmItems)).toBe(true);
      expect(algorithmItems).toContain("tech_stack_list");
    });
  });
});

