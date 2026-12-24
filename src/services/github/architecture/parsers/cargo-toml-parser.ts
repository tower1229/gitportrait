/**
 * Cargo.toml Parser
 *
 * 解析 Cargo.toml 文件（Rust）
 */

import type { TechStackFileData } from "@/shared/types/core/github";
import type { TechStackParser, ParsedTechStackFile } from "../tech-stack-parser";

export class CargoTomlParser implements TechStackParser {
  async parse(fileData: TechStackFileData): Promise<ParsedTechStackFile | null> {
    try {
      // 解码 Base64 内容
      const content: string = Buffer.from(fileData.content, "base64").toString("utf-8");

      const dependencies: string[] = [];
      const devDependencies: string[] = [];

      // 匹配 [dependencies] 部分
      const depsMatch = content.match(/\[dependencies\]([\s\S]*?)(?=\[|$)/);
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

      // 匹配 [dev-dependencies] 部分
      const devDepsMatch = content.match(/\[dev-dependencies\]([\s\S]*?)(?=\[|$)/);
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
        fileType: "Cargo.toml",
        repository: fileData.repository,
        dependencies,
        devDependencies,
        scripts: [],
        filePaths: [fileData.path],
      };
    } catch (error) {
      console.error(`Failed to parse Cargo.toml for ${fileData.repository}:`, error);
      return null;
    }
  }
}

