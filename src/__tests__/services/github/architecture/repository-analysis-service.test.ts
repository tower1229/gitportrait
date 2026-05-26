/**
 * Repository Architecture Analysis Service Tests
 *
 * 测试仓库架构分析服务（RA-REPO-*）
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { RepositoryArchitectureService } from "@/services/github/architecture/repository-analysis-service";
import type { TechStackFileData, RuleEngineResult } from "@/shared/types/core/github";

describe("RepositoryArchitectureService", () => {
  let service: RepositoryArchitectureService;

  beforeEach(() => {
    service = new RepositoryArchitectureService();
  });

  describe("RA-REPO-001: 单个仓库分析 - 正常情况", () => {
    it("应该成功分析单个仓库并返回 RuleEngineResult", async () => {
      const techStackFiles: TechStackFileData[] = [
        {
          repository: "user/repo",
          path: "package.json",
          fileType: "package.json",
          content: Buffer.from(
            JSON.stringify({
              dependencies: { react: "^18.0.0" },
              devDependencies: { typescript: "^5.0.0" },
              scripts: { build: "vite build" },
            })
          ).toString("base64"),
        },
      ];

      const result = await service.analyzeRepository("user/repo", techStackFiles);

      expect(result).toBeDefined();
      expect(result.signals).toBeDefined();
      expect(Array.isArray(result.signals)).toBe(true);
      expect(result.evidence).toBeDefined();
      expect(Array.isArray(result.evidence)).toBe(true);

      // 应该匹配到一些信号（如 React、TypeScript、Node.js）
      expect(result.signals.length).toBeGreaterThan(0);
    });
  });

  describe("RA-REPO-002: 单个仓库分析 - 无 techStackFiles", () => {
    it("应该处理空的 techStackFiles 数组，返回空结果", async () => {
      const result = await service.analyzeRepository("user/repo", []);

      expect(result).toBeDefined();
      expect(result.signals).toEqual([]);
      expect(result.evidence).toEqual([]);
    });
  });

  describe("RA-REPO-003: 批量仓库分析 - 正常情况", () => {
    it("应该成功批量分析多个仓库", async () => {
      const repositories = new Map<string, TechStackFileData[]>();

      // 仓库1: Node.js 项目
      repositories.set("user/repo1", [
        {
          repository: "user/repo1",
          path: "package.json",
          fileType: "package.json",
          content: Buffer.from(
            JSON.stringify({
              dependencies: { react: "^18.0.0" },
            })
          ).toString("base64"),
        },
      ]);

      // 仓库2: Python 项目
      repositories.set("user/repo2", [
        {
          repository: "user/repo2",
          path: "pyproject.toml",
          fileType: "pyproject.toml",
          content: Buffer.from(
            `
[tool.poetry.dependencies]
python = "^3.9"
fastapi = "^0.100.0"
`
          ).toString("base64"),
        },
      ]);

      // 仓库3: Go 项目
      repositories.set("user/repo3", [
        {
          repository: "user/repo3",
          path: "go.mod",
          fileType: "go.mod",
          content: Buffer.from("module github.com/user/repo3\ngo 1.21\n").toString("base64"),
        },
      ]);

      const results = await service.analyzeRepositories(repositories);

      expect(results).toBeInstanceOf(Map);
      expect(results.size).toBe(3);
      expect(results.has("user/repo1")).toBe(true);
      expect(results.has("user/repo2")).toBe(true);
      expect(results.has("user/repo3")).toBe(true);

      // 验证每个结果都是 RuleEngineResult
      for (const [repoName, result] of results.entries()) {
        expect(result).toBeDefined();
        expect(result.signals).toBeDefined();
        expect(Array.isArray(result.signals)).toBe(true);
        expect(result.evidence).toBeDefined();
        expect(Array.isArray(result.evidence)).toBe(true);
      }
    });
  });

  describe("RA-REPO-004: 批量仓库分析 - 部分仓库失败", () => {
    it("应该处理部分仓库解析失败的情况，不中断整个流程", async () => {
      const repositories = new Map<string, TechStackFileData[]>();

      // 仓库1: 有效文件
      repositories.set("user/repo1", [
        {
          repository: "user/repo1",
          path: "package.json",
          fileType: "package.json",
          content: Buffer.from(
            JSON.stringify({
              dependencies: { react: "^18.0.0" },
            })
          ).toString("base64"),
        },
      ]);

      // 仓库2: 无效文件（无效 JSON）
      repositories.set("user/repo2", [
        {
          repository: "user/repo2",
          path: "package.json",
          fileType: "package.json",
          content: Buffer.from("invalid json {").toString("base64"),
        },
      ]);

      // 仓库3: 有效文件
      repositories.set("user/repo3", [
        {
          repository: "user/repo3",
          path: "go.mod",
          fileType: "go.mod",
          content: Buffer.from("module github.com/user/repo3\ngo 1.21\n").toString("base64"),
        },
      ]);

      const results = await service.analyzeRepositories(repositories);

      expect(results).toBeInstanceOf(Map);
      expect(results.size).toBe(3);

      // 所有仓库都应该有结果（即使解析失败，也会返回空结果）
      expect(results.has("user/repo1")).toBe(true);
      expect(results.has("user/repo2")).toBe(true);
      expect(results.has("user/repo3")).toBe(true);

      // 仓库1 应该有信号
      const repo1Result = results.get("user/repo1")!;
      expect(repo1Result.signals.length).toBeGreaterThan(0);

      // 仓库2 可能没有信号（因为解析失败）
      const repo2Result = results.get("user/repo2")!;
      expect(Array.isArray(repo2Result.signals)).toBe(true);

      // 仓库3 应该有信号
      const repo3Result = results.get("user/repo3")!;
      expect(repo3Result.signals.length).toBeGreaterThan(0);
    });
  });
});

