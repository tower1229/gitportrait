/**
 * Requirements.txt Parser
 *
 * 解析 requirements.txt 文件（Python pip）
 */

import type { TechStackFileData } from "@/shared/types/core/github";
import type { TechStackParser, ParsedTechStackFile } from "../tech-stack-parser";

export class RequirementsTxtParser implements TechStackParser {
  async parse(fileData: TechStackFileData): Promise<ParsedTechStackFile | null> {
    try {
      // 解码 Base64 内容
      const content = Buffer.from(fileData.content, "base64").toString("utf-8");

      const dependencies: string[] = [];
      const lines = content.split("\n");

      for (const line of lines) {
        const trimmed = line.trim();

        // 跳过注释和空行
        if (!trimmed || trimmed.startsWith("#")) {
          continue;
        }

        // 提取包名（去除版本号、URL 等）
        // 格式可能是: package==1.0.0, package>=1.0.0, package@git+https://...
        const match = trimmed.match(/^([a-zA-Z0-9_-]+(?:\[[^\]]+\])?)/);
        if (match) {
          const packageName = match[1].split("[")[0]; // 去除 extras
          if (packageName) {
            dependencies.push(packageName.toLowerCase());
          }
        }
      }

      return {
        fileType: "requirements.txt",
        repository: fileData.repository,
        dependencies,
        devDependencies: [],
        scripts: [],
        filePaths: [fileData.path],
      };
    } catch (error) {
      console.error(`Failed to parse requirements.txt for ${fileData.repository}:`, error);
      return null;
    }
  }
}

