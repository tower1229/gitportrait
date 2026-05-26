/**
 * Package.json Parser
 *
 * 解析 package.json 文件，提取 dependencies、devDependencies、scripts
 */

import type { TechStackFileData } from "@/shared/types/core/github";
import type { TechStackParser, ParsedTechStackFile } from "../tech-stack-parser";

export class PackageJsonParser implements TechStackParser {
  async parse(fileData: TechStackFileData): Promise<ParsedTechStackFile | null> {
    try {
      // 解码 Base64 内容
      const content = Buffer.from(fileData.content, "base64").toString("utf-8");
      const packageJson = JSON.parse(content);

      const dependencies: string[] = [];
      const devDependencies: string[] = [];
      const scripts: string[] = [];

      // 提取 dependencies
      if (packageJson.dependencies && typeof packageJson.dependencies === "object") {
        dependencies.push(...Object.keys(packageJson.dependencies));
      }

      // 提取 devDependencies
      if (packageJson.devDependencies && typeof packageJson.devDependencies === "object") {
        devDependencies.push(...Object.keys(packageJson.devDependencies));
      }

      // 提取 scripts
      if (packageJson.scripts && typeof packageJson.scripts === "object") {
        scripts.push(...Object.keys(packageJson.scripts));
      }

      return {
        fileType: "package.json",
        repository: fileData.repository,
        dependencies,
        devDependencies,
        scripts,
        filePaths: [fileData.path],
      };
    } catch (error) {
      console.error(`Failed to parse package.json for ${fileData.repository}:`, error);
      return null;
    }
  }
}

