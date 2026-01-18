/**
 * Node.js Rule Optimization Tests
 *
 * 测试 Node.js 规则优化后的行为
 */

import { describe, it, expect, beforeEach } from "vitest";
import { ArchitectureRuleEngine } from "@/services/github/architecture/rule-engine";
import type { ParsedTechStackFile } from "@/services/github/architecture/tech-stack-parser";

describe("Node.js Rule Optimization", () => {
  let ruleEngine: ArchitectureRuleEngine;

  beforeEach(() => {
    try {
      ruleEngine = new ArchitectureRuleEngine();
    } catch (error) {
      throw error;
    }
  });

  describe("B3: 规则引擎应匹配 any_of 规则中的第一个条件组", () => {
    it("应该匹配第一个条件组当多个条件组都匹配", () => {
      const parsedFiles: ParsedTechStackFile[] = [
        {
          fileType: "package.json",
          repository: "user/repo",
          dependencies: ["express"],
          devDependencies: [],
          scripts: [],
          filePaths: ["package.json", "server.js"],
        },
      ];

      const result = ruleEngine.analyzeRepository("user/repo", parsedFiles);

      const nodejsSignal = result.signals.find((s) => s.name === "Node.js");
      expect(nodejsSignal).toBeDefined();

      const nodejsEvidence = result.evidence.find((e) => e.ruleId === "nodejs");
      expect(nodejsEvidence).toBeDefined();
      if (nodejsEvidence) {
        // 应该匹配第一个条件组（express），而不是 server.js
        expect(
          nodejsEvidence.matchedConditions.some((c) => c.includes("express"))
        ).toBe(true);
      }
    });
  });

  describe("B4: 规则引擎应基于第一个命中的条件组计算得分", () => {
    it("应该基于第一个匹配的条件组计算得分", () => {
      const parsedFiles: ParsedTechStackFile[] = [
        {
          fileType: "package.json",
          repository: "user/repo",
          dependencies: ["express"],
          devDependencies: [],
          scripts: [],
          filePaths: ["package.json", "server.js"],
        },
      ];

      const result = ruleEngine.analyzeRepository("user/repo", parsedFiles);

      const nodejsSignal = result.signals.find((s) => s.name === "Node.js");
      expect(nodejsSignal).toBeDefined();
      expect(nodejsSignal?.score).toBeGreaterThan(0);
    });
  });

  describe("B5: 规则引擎应只返回第一个命中的条件组的匹配证据", () => {
    it("应该只返回第一个匹配组的证据", () => {
      const parsedFiles: ParsedTechStackFile[] = [
        {
          fileType: "package.json",
          repository: "user/repo",
          dependencies: ["express"],
          devDependencies: [],
          scripts: [],
          filePaths: ["package.json", "server.js"],
        },
      ];

      const result = ruleEngine.analyzeRepository("user/repo", parsedFiles);

      const nodejsEvidence = result.evidence.find((e) => e.ruleId === "nodejs");
      expect(nodejsEvidence).toBeDefined();
      if (nodejsEvidence) {
        // 应该包含 express 的证据
        expect(
          nodejsEvidence.matchedConditions.some((c) => c.includes("express"))
        ).toBe(true);
        // 不应该包含 server.js 的证据（因为第一个匹配组是 express）
        expect(
          nodejsEvidence.matchedConditions.some((c) => c.includes("server.js"))
        ).toBe(false);
      }
    });
  });

  describe("B6: 纯 React SPA 项目不应匹配 Node.js 规则", () => {
    it("纯 React SPA 项目不应检测到 Node.js", () => {
      const parsedFiles: ParsedTechStackFile[] = [
        {
          fileType: "package.json",
          repository: "user/repo",
          dependencies: ["react", "react-dom"],
          devDependencies: ["vite"],
          scripts: [],
          filePaths: ["package.json"],
        },
      ];

      const result = ruleEngine.analyzeRepository("user/repo", parsedFiles);

      const nodejsSignal = result.signals.find((s) => s.name === "Node.js");
      expect(nodejsSignal).toBeUndefined();
    });
  });

  describe("B7: 纯 Vue SPA 项目不应匹配 Node.js 规则", () => {
    it("纯 Vue SPA 项目不应检测到 Node.js", () => {
      const parsedFiles: ParsedTechStackFile[] = [
        {
          fileType: "package.json",
          repository: "user/repo",
          dependencies: ["vue"],
          devDependencies: ["vite"],
          scripts: [],
          filePaths: ["package.json"],
        },
      ];

      const result = ruleEngine.analyzeRepository("user/repo", parsedFiles);

      const nodejsSignal = result.signals.find((s) => s.name === "Node.js");
      expect(nodejsSignal).toBeUndefined();
    });
  });

  describe("B8: Express 项目应匹配 Node.js 规则", () => {
    it("Express 项目应检测到 Node.js", () => {
      const parsedFiles: ParsedTechStackFile[] = [
        {
          fileType: "package.json",
          repository: "user/repo",
          dependencies: ["express"],
          devDependencies: [],
          scripts: [],
          filePaths: ["package.json"],
        },
      ];

      const result = ruleEngine.analyzeRepository("user/repo", parsedFiles);

      const nodejsSignal = result.signals.find((s) => s.name === "Node.js");
      expect(nodejsSignal).toBeDefined();

      const nodejsEvidence = result.evidence.find((e) => e.ruleId === "nodejs");
      expect(nodejsEvidence).toBeDefined();
      if (nodejsEvidence) {
        expect(
          nodejsEvidence.matchedConditions.some((c) => c.includes("express"))
        ).toBe(true);
      }
    });
  });

  describe("B9: Fastify 项目应匹配 Node.js 规则", () => {
    it("Fastify 项目应检测到 Node.js", () => {
      const parsedFiles: ParsedTechStackFile[] = [
        {
          fileType: "package.json",
          repository: "user/repo",
          dependencies: ["fastify"],
          devDependencies: [],
          scripts: [],
          filePaths: ["package.json"],
        },
      ];

      const result = ruleEngine.analyzeRepository("user/repo", parsedFiles);

      const nodejsSignal = result.signals.find((s) => s.name === "Node.js");
      expect(nodejsSignal).toBeDefined();

      const nodejsEvidence = result.evidence.find((e) => e.ruleId === "nodejs");
      expect(nodejsEvidence).toBeDefined();
      if (nodejsEvidence) {
        expect(
          nodejsEvidence.matchedConditions.some((c) => c.includes("fastify"))
        ).toBe(true);
      }
    });
  });

  describe("B10: NestJS 项目应匹配 Node.js 规则", () => {
    it("NestJS 项目应检测到 Node.js", () => {
      const parsedFiles: ParsedTechStackFile[] = [
        {
          fileType: "package.json",
          repository: "user/repo",
          dependencies: ["@nestjs/core"],
          devDependencies: [],
          scripts: [],
          filePaths: ["package.json"],
        },
      ];

      const result = ruleEngine.analyzeRepository("user/repo", parsedFiles);

      const nodejsSignal = result.signals.find((s) => s.name === "Node.js");
      expect(nodejsSignal).toBeDefined();

      const nodejsEvidence = result.evidence.find((e) => e.ruleId === "nodejs");
      expect(nodejsEvidence).toBeDefined();
      if (nodejsEvidence) {
        expect(
          nodejsEvidence.matchedConditions.some((c) => c.includes("@nestjs/core"))
        ).toBe(true);
      }
    });
  });

  describe("B11: Koa 项目应匹配 Node.js 规则", () => {
    it("Koa 项目应检测到 Node.js", () => {
      const parsedFiles: ParsedTechStackFile[] = [
        {
          fileType: "package.json",
          repository: "user/repo",
          dependencies: ["koa"],
          devDependencies: [],
          scripts: [],
          filePaths: ["package.json"],
        },
      ];

      const result = ruleEngine.analyzeRepository("user/repo", parsedFiles);

      const nodejsSignal = result.signals.find((s) => s.name === "Node.js");
      expect(nodejsSignal).toBeDefined();

      const nodejsEvidence = result.evidence.find((e) => e.ruleId === "nodejs");
      expect(nodejsEvidence).toBeDefined();
      if (nodejsEvidence) {
        expect(
          nodejsEvidence.matchedConditions.some((c) => c.includes("koa"))
        ).toBe(true);
      }
    });
  });

  describe("B12: Hono 项目应匹配 Node.js 规则", () => {
    it("Hono 项目应检测到 Node.js", () => {
      const parsedFiles: ParsedTechStackFile[] = [
        {
          fileType: "package.json",
          repository: "user/repo",
          dependencies: ["hono"],
          devDependencies: [],
          scripts: [],
          filePaths: ["package.json"],
        },
      ];

      const result = ruleEngine.analyzeRepository("user/repo", parsedFiles);

      const nodejsSignal = result.signals.find((s) => s.name === "Node.js");
      expect(nodejsSignal).toBeDefined();

      const nodejsEvidence = result.evidence.find((e) => e.ruleId === "nodejs");
      expect(nodejsEvidence).toBeDefined();
      if (nodejsEvidence) {
        expect(
          nodejsEvidence.matchedConditions.some((c) => c.includes("hono"))
        ).toBe(true);
      }
    });
  });

  describe("B13: Commander 项目应匹配 Node.js 规则", () => {
    it("Commander 项目应检测到 Node.js", () => {
      const parsedFiles: ParsedTechStackFile[] = [
        {
          fileType: "package.json",
          repository: "user/repo",
          dependencies: ["commander"],
          devDependencies: [],
          scripts: [],
          filePaths: ["package.json"],
        },
      ];

      const result = ruleEngine.analyzeRepository("user/repo", parsedFiles);

      const nodejsSignal = result.signals.find((s) => s.name === "Node.js");
      expect(nodejsSignal).toBeDefined();

      const nodejsEvidence = result.evidence.find((e) => e.ruleId === "nodejs");
      expect(nodejsEvidence).toBeDefined();
      if (nodejsEvidence) {
        expect(
          nodejsEvidence.matchedConditions.some((c) => c.includes("commander"))
        ).toBe(true);
      }
    });
  });

  describe("B14: Oclif 项目应匹配 Node.js 规则", () => {
    it("Oclif 项目应检测到 Node.js", () => {
      const parsedFiles: ParsedTechStackFile[] = [
        {
          fileType: "package.json",
          repository: "user/repo",
          dependencies: ["oclif"],
          devDependencies: [],
          scripts: [],
          filePaths: ["package.json"],
        },
      ];

      const result = ruleEngine.analyzeRepository("user/repo", parsedFiles);

      const nodejsSignal = result.signals.find((s) => s.name === "Node.js");
      expect(nodejsSignal).toBeDefined();

      const nodejsEvidence = result.evidence.find((e) => e.ruleId === "nodejs");
      expect(nodejsEvidence).toBeDefined();
      if (nodejsEvidence) {
        expect(
          nodejsEvidence.matchedConditions.some((c) => c.includes("oclif"))
        ).toBe(true);
      }
    });
  });

  describe("B15: 存在 server.js 的项目应匹配 Node.js 规则", () => {
    it("存在 server.js 的项目应检测到 Node.js", () => {
      const parsedFiles: ParsedTechStackFile[] = [
        {
          fileType: "package.json",
          repository: "user/repo",
          dependencies: [],
          devDependencies: [],
          scripts: [],
          filePaths: ["package.json", "server.js"],
        },
      ];

      const result = ruleEngine.analyzeRepository("user/repo", parsedFiles);

      const nodejsSignal = result.signals.find((s) => s.name === "Node.js");
      expect(nodejsSignal).toBeDefined();

      const nodejsEvidence = result.evidence.find((e) => e.ruleId === "nodejs");
      expect(nodejsEvidence).toBeDefined();
      if (nodejsEvidence) {
        expect(
          nodejsEvidence.matchedConditions.some((c) => c.includes("server.js"))
        ).toBe(true);
      }
    });
  });

  describe("B16: 存在 server.ts 的项目应匹配 Node.js 规则", () => {
    it("存在 server.ts 的项目应检测到 Node.js", () => {
      const parsedFiles: ParsedTechStackFile[] = [
        {
          fileType: "package.json",
          repository: "user/repo",
          dependencies: [],
          devDependencies: [],
          scripts: [],
          filePaths: ["package.json", "server.ts"],
        },
      ];

      const result = ruleEngine.analyzeRepository("user/repo", parsedFiles);

      const nodejsSignal = result.signals.find((s) => s.name === "Node.js");
      expect(nodejsSignal).toBeDefined();

      const nodejsEvidence = result.evidence.find((e) => e.ruleId === "nodejs");
      expect(nodejsEvidence).toBeDefined();
      if (nodejsEvidence) {
        expect(
          nodejsEvidence.matchedConditions.some((c) => c.includes("server.ts"))
        ).toBe(true);
      }
    });
  });

  describe("B17: 存在 app.js 的项目应匹配 Node.js 规则", () => {
    it("存在 app.js 的项目应检测到 Node.js", () => {
      const parsedFiles: ParsedTechStackFile[] = [
        {
          fileType: "package.json",
          repository: "user/repo",
          dependencies: [],
          devDependencies: [],
          scripts: [],
          filePaths: ["package.json", "app.js"],
        },
      ];

      const result = ruleEngine.analyzeRepository("user/repo", parsedFiles);

      const nodejsSignal = result.signals.find((s) => s.name === "Node.js");
      expect(nodejsSignal).toBeDefined();

      const nodejsEvidence = result.evidence.find((e) => e.ruleId === "nodejs");
      expect(nodejsEvidence).toBeDefined();
      if (nodejsEvidence) {
        expect(
          nodejsEvidence.matchedConditions.some((c) => c.includes("app.js"))
        ).toBe(true);
      }
    });
  });

  describe("B18: 存在 app.ts 的项目应匹配 Node.js 规则", () => {
    it("存在 app.ts 的项目应检测到 Node.js", () => {
      const parsedFiles: ParsedTechStackFile[] = [
        {
          fileType: "package.json",
          repository: "user/repo",
          dependencies: [],
          devDependencies: [],
          scripts: [],
          filePaths: ["package.json", "app.ts"],
        },
      ];

      const result = ruleEngine.analyzeRepository("user/repo", parsedFiles);

      const nodejsSignal = result.signals.find((s) => s.name === "Node.js");
      expect(nodejsSignal).toBeDefined();

      const nodejsEvidence = result.evidence.find((e) => e.ruleId === "nodejs");
      expect(nodejsEvidence).toBeDefined();
      if (nodejsEvidence) {
        expect(
          nodejsEvidence.matchedConditions.some((c) => c.includes("app.ts"))
        ).toBe(true);
      }
    });
  });

  describe("B19: 仅存在 index.js 的项目不应匹配 Node.js 规则", () => {
    it("仅存在 index.js 的项目不应检测到 Node.js", () => {
      const parsedFiles: ParsedTechStackFile[] = [
        {
          fileType: "package.json",
          repository: "user/repo",
          dependencies: [],
          devDependencies: [],
          scripts: [],
          filePaths: ["package.json", "index.js"],
        },
      ];

      const result = ruleEngine.analyzeRepository("user/repo", parsedFiles);

      const nodejsSignal = result.signals.find((s) => s.name === "Node.js");
      expect(nodejsSignal).toBeUndefined();
    });
  });

  describe("B20: 多个条件组同时匹配时，只使用第一个匹配组", () => {
    it("应该只使用第一个匹配的条件组", () => {
      const parsedFiles: ParsedTechStackFile[] = [
        {
          fileType: "package.json",
          repository: "user/repo",
          dependencies: ["express"],
          devDependencies: [],
          scripts: [],
          filePaths: ["package.json", "server.js"],
        },
      ];

      const result = ruleEngine.analyzeRepository("user/repo", parsedFiles);

      const nodejsSignal = result.signals.find((s) => s.name === "Node.js");
      expect(nodejsSignal).toBeDefined();

      const nodejsEvidence = result.evidence.find((e) => e.ruleId === "nodejs");
      expect(nodejsEvidence).toBeDefined();
      if (nodejsEvidence) {
        // 应该匹配第一个条件组（express）
        expect(
          nodejsEvidence.matchedConditions.some((c) => c.includes("express"))
        ).toBe(true);
        // 不应该包含 server.js 的证据（因为第一个匹配组是 express）
        expect(
          nodejsEvidence.matchedConditions.some((c) => c.includes("server.js"))
        ).toBe(false);
      }
    });
  });
});

