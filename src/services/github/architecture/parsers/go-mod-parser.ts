/**
 * Go.mod Parser
 *
 * 解析 go.mod 文件（Go）
 */

import type { TechStackFileData } from "@/shared/types/core/github";
import type { TechStackParser, ParsedTechStackFile } from "../tech-stack-parser";

export class GoModParser implements TechStackParser {
  async parse(fileData: TechStackFileData): Promise<ParsedTechStackFile | null> {
    try {
      // 解码 Base64 内容
      const content = Buffer.from(fileData.content, "base64").toString("utf-8");

      const dependencies: string[] = [];
      const lines = content.split("\n");

      for (const line of lines) {
        const trimmed = line.trim();

        // 跳过注释和空行
        if (!trimmed || trimmed.startsWith("//")) {
          continue;
        }

        // 匹配 require 语句: require module/path v1.0.0
        const requireMatch = trimmed.match(/^require\s+([^\s]+)/);
        if (requireMatch) {
          const modulePath = requireMatch[1];
          // 提取模块名（第一个路径段）
          const moduleName = modulePath.split("/")[0];
          if (moduleName && !moduleName.startsWith(".")) {
            dependencies.push(moduleName);
          }
        }

        // 匹配 replace 或 exclude 语句中的模块
        const replaceMatch = trimmed.match(/^(?:replace|exclude)\s+([^\s]+)/);
        if (replaceMatch) {
          const modulePath = replaceMatch[1];
          const moduleName = modulePath.split("/")[0];
          if (moduleName && !moduleName.startsWith(".")) {
            dependencies.push(moduleName);
          }
        }
      }

      return {
        fileType: "go.mod",
        repository: fileData.repository,
        dependencies,
        devDependencies: [],
        scripts: [],
        filePaths: [fileData.path],
      };
    } catch (error) {
      console.error(`Failed to parse go.mod for ${fileData.repository}:`, error);
      return null;
    }
  }
}

