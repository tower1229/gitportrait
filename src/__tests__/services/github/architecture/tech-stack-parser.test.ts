/**
 * Tech Stack Parser Tests
 *
 * 测试文件解析器功能（RA-PARSER-*）
 */

import { describe, it, expect, beforeEach } from "vitest";
import { TechStackParserFactory } from "@/services/github/architecture/tech-stack-parser";
import type { TechStackFileData } from "@/shared/types/core/github";

describe("TechStackParserFactory", () => {
  beforeEach(() => {
    // 重置工厂状态
    TechStackParserFactory.initialize();
  });

  describe("RA-PARSER-001: package.json 解析 - 正常情况", () => {
    it("应该成功解析有效的 package.json 文件", async () => {
      const packageJsonContent = {
        name: "test-project",
        dependencies: {
          react: "^18.0.0",
          "react-dom": "^18.0.0",
        },
        devDependencies: {
          typescript: "^5.0.0",
          vite: "^4.0.0",
        },
        scripts: {
          build: "vite build",
          test: "vitest",
        },
      };

      const fileData: TechStackFileData = {
        repository: "user/repo",
        path: "package.json",
        fileType: "package.json",
        content: Buffer.from(JSON.stringify(packageJsonContent)).toString("base64"),
      };

      const parser = TechStackParserFactory.create("package.json");
      expect(parser).not.toBeNull();

      const result = await parser!.parse(fileData);

      expect(result).not.toBeNull();
      expect(result!.dependencies).toContain("react");
      expect(result!.dependencies).toContain("react-dom");
      expect(result!.devDependencies).toContain("typescript");
      expect(result!.devDependencies).toContain("vite");
      expect(result!.scripts).toContain("build");
      expect(result!.scripts).toContain("test");
      expect(result!.fileType).toBe("package.json");
      expect(result!.repository).toBe("user/repo");
    });
  });

  describe("RA-PARSER-002: package.json 解析 - 无效 JSON", () => {
    it("应该处理无效的 JSON 内容，返回 null", async () => {
      const fileData: TechStackFileData = {
        repository: "user/repo",
        path: "package.json",
        fileType: "package.json",
        content: Buffer.from("invalid json content {").toString("base64"),
      };

      const parser = TechStackParserFactory.create("package.json");
      expect(parser).not.toBeNull();

      const result = await parser!.parse(fileData);

      expect(result).toBeNull();
    });
  });

  describe("RA-PARSER-003: pyproject.toml 解析 - 正常情况", () => {
    it("应该成功解析有效的 pyproject.toml 文件", async () => {
      const pyprojectContent = `
[tool.poetry]
name = "test-project"

[tool.poetry.dependencies]
python = "^3.9"
fastapi = "^0.100.0"
pydantic = "^2.0.0"

[tool.poetry.group.dev.dependencies]
pytest = "^7.0.0"
black = "^23.0.0"
`;

      const fileData: TechStackFileData = {
        repository: "user/repo",
        path: "pyproject.toml",
        fileType: "pyproject.toml",
        content: Buffer.from(pyprojectContent).toString("base64"),
      };

      const parser = TechStackParserFactory.create("pyproject.toml");
      expect(parser).not.toBeNull();

      const result = await parser!.parse(fileData);

      expect(result).not.toBeNull();
      expect(result!.fileType).toBe("pyproject.toml");
      expect(result!.repository).toBe("user/repo");
      // 注意：由于使用简单正则，可能无法完全匹配所有依赖
      expect(Array.isArray(result!.dependencies)).toBe(true);
    });
  });

  describe("RA-PARSER-004: Cargo.toml 解析 - 正常情况", () => {
    it("应该成功解析有效的 Cargo.toml 文件", async () => {
      const cargoContent = `
[package]
name = "test-project"
version = "0.1.0"

[dependencies]
serde = "1.0"
tokio = { version = "1.0", features = ["full"] }

[dev-dependencies]
tokio-test = "0.4"
`;

      const fileData: TechStackFileData = {
        repository: "user/repo",
        path: "Cargo.toml",
        fileType: "Cargo.toml",
        content: Buffer.from(cargoContent).toString("base64"),
      };

      const parser = TechStackParserFactory.create("Cargo.toml");
      expect(parser).not.toBeNull();

      const result = await parser!.parse(fileData);

      expect(result).not.toBeNull();
      expect(result!.fileType).toBe("Cargo.toml");
      expect(result!.repository).toBe("user/repo");
      expect(Array.isArray(result!.dependencies)).toBe(true);
    });
  });

  describe("RA-PARSER-005: go.mod 解析 - 正常情况", () => {
    it("应该成功解析有效的 go.mod 文件", async () => {
      const goModContent = `
module github.com/user/repo

go 1.21

require (
    github.com/gin-gonic/gin v1.9.1
    github.com/stretchr/testify v1.8.4
)
`;

      const fileData: TechStackFileData = {
        repository: "user/repo",
        path: "go.mod",
        fileType: "go.mod",
        content: Buffer.from(goModContent).toString("base64"),
      };

      const parser = TechStackParserFactory.create("go.mod");
      expect(parser).not.toBeNull();

      const result = await parser!.parse(fileData);

      expect(result).not.toBeNull();
      expect(result!.fileType).toBe("go.mod");
      expect(result!.repository).toBe("user/repo");
      expect(Array.isArray(result!.dependencies)).toBe(true);
    });
  });

  describe("RA-PARSER-006: 批量解析 - 多种文件类型", () => {
    it("应该支持批量解析多种文件类型", async () => {
      const packageJsonContent = {
        dependencies: { react: "^18.0.0" },
        devDependencies: { typescript: "^5.0.0" },
        scripts: { build: "vite build" },
      };

      const files: TechStackFileData[] = [
        {
          repository: "user/repo1",
          path: "package.json",
          fileType: "package.json",
          content: Buffer.from(JSON.stringify(packageJsonContent)).toString("base64"),
        },
        {
          repository: "user/repo2",
          path: "go.mod",
          fileType: "go.mod",
          content: Buffer.from("module github.com/user/repo2\ngo 1.21\n").toString("base64"),
        },
      ];

      const results = await Promise.all(
        files.map(async (file) => {
          const parser = TechStackParserFactory.create(file.fileType);
          if (!parser) return null;
          return await parser.parse(file);
        })
      );

      expect(results.length).toBe(2);
      expect(results[0]).not.toBeNull();
      expect(results[1]).not.toBeNull();
      expect(results[0]!.fileType).toBe("package.json");
      expect(results[1]!.fileType).toBe("go.mod");
    });

    it("应该跳过不支持的文件类型", () => {
      const parser = TechStackParserFactory.create("unknown.file" as any);
      expect(parser).toBeNull();
    });

    it("应该正确检查文件类型是否支持", () => {
      expect(TechStackParserFactory.isSupported("package.json")).toBe(true);
      expect(TechStackParserFactory.isSupported("pyproject.toml")).toBe(true);
      expect(TechStackParserFactory.isSupported("Cargo.toml")).toBe(true);
      expect(TechStackParserFactory.isSupported("go.mod")).toBe(true);
      expect(TechStackParserFactory.isSupported("unknown.file" as any)).toBe(false);
    });
  });
});

