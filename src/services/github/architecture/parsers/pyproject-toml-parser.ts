/**
 * Pyproject.toml Parser
 *
 * 解析 pyproject.toml 文件（Python Poetry）
 */

import type { TechStackFileData } from "@/shared/types/core/github";
import type { TechStackParser, ParsedTechStackFile } from "../tech-stack-parser";

export class PyprojectTomlParser implements TechStackParser {
  async parse(fileData: TechStackFileData): Promise<ParsedTechStackFile | null> {
    try {
      // 解码 Base64 内容
      const content: string = Buffer.from(fileData.content, "base64").toString("utf-8");

      // 简单的 TOML 解析（仅提取 dependencies）
      // 注意：完整的 TOML 解析需要库，这里使用简单正则匹配
      const dependencies: string[] = [];
      const devDependencies: string[] = [];

      // 匹配 [tool.poetry.dependencies] 或 [project.dependencies] 部分
      const depsMatch = content.match(/\[(?:tool\.poetry|project)\.dependencies\]([\s\S]*?)(?=\[|$)/);
      if (depsMatch) {
        const depsSection = depsMatch[1];
        const depLines = depsSection.match(/^\s*([a-zA-Z0-9_-]+)\s*=/gm);
        if (depLines) {
          dependencies.push(...depLines.map((line: string) => {
            const match = line.match(/^\s*([a-zA-Z0-9_-]+)\s*=/);
            return match ? match[1] : "";
          }).filter(Boolean));
        }
      }

      // 匹配 [tool.poetry.group.dev.dependencies] 部分
      const devDepsMatch = content.match(/\[tool\.poetry\.group\.dev\.dependencies\]([\s\S]*?)(?=\[|$)/);
      if (devDepsMatch) {
        const devDepsSection = devDepsMatch[1];
        const devDepLines = devDepsSection.match(/^\s*([a-zA-Z0-9_-]+)\s*=/gm);
        if (devDepLines) {
          devDependencies.push(...devDepLines.map((line: string) => {
            const match = line.match(/^\s*([a-zA-Z0-9_-]+)\s*=/);
            return match ? match[1] : "";
          }).filter(Boolean));
        }
      }

      return {
        fileType: "pyproject.toml",
        repository: fileData.repository,
        dependencies,
        devDependencies,
        scripts: [],
        filePaths: [fileData.path],
      };
    } catch (error) {
      console.error(`Failed to parse pyproject.toml for ${fileData.repository}:`, error);
      return null;
    }
  }
}

