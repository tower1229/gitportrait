/**
 * 数据预处理器
 * 统一处理和准备分析所需的数据，避免重复处理
 *
 * 职责：
 * - 一次性处理所有数据源
 * - 提供结构化的分析数据
 * - 优化数据复用效果
 *
 * 设计原则：
 * - 数据复用：避免重复解析相同的文件
 * - 性能优化：批量处理提升效率
 * - 结构化输出：提供统一的数据格式
 */

import type {
  GitHubExtendedData,
  ProcessedAnalysisData,
  ProcessedTechStackFile,
  ProcessedRepository,
  LanguageDistribution,
  TechStackFileData,
  RepositoryDetailData,
  ReadmeDetailData,
} from '@/types';
import { decodeGitHubBase64Content } from "@/lib/utils/base64";

/**
 * 数据预处理器类
 */
export class DataPreprocessor {
  /**
   * 预处理分析数据
   * 一次性处理所有数据源，避免重复处理
   */
  preprocessForAnalysis(
    extendedData: GitHubExtendedData
  ): ProcessedAnalysisData {
    try {
      // 处理技术栈文件
      const techStackFiles = this.processTechStackFiles(
        extendedData.techStackFiles || []
      );

      // 处理README内容
      const readmeContent = this.processReadmeContent(
        extendedData.readmes || []
      );

      // 处理仓库数据
      const repositoryData = this.processRepositories([
        ...(extendedData.recentRepositories || []),
        ...(extendedData.popularRepositories || []),
      ]);

      // 提取语言统计
      const languageStats = this.extractLanguageStats(repositoryData);

      // 提取Topics标签
      const topics = this.extractTopics(repositoryData);

      return {
        techStackFiles,
        readmeContent,
        repositoryData,
        languageStats,
        topics,
      };
    } catch (error) {
      console.error("Data preprocessing failed:", error);
      // 返回空数据结构，确保分析器能够继续运行
      return {
        techStackFiles: [],
        readmeContent: "",
        repositoryData: [],
        languageStats: {},
        topics: [],
      };
    }
  }

  /**
   * 处理技术栈文件
   * 解码Base64内容并提供结构化数据
   */
  private processTechStackFiles(
    techStackFiles: TechStackFileData[]
  ): ProcessedTechStackFile[] {
    return techStackFiles.map((file) => {
      try {
        // 解码Base64内容
        const decodedContent = decodeGitHubBase64Content(file.content);

        // 解析结构化内容
        const parsedContent = this.parseTechStackFileContent(
          file.fileType,
          decodedContent
        );

        return {
          fileType: file.fileType,
          content: decodedContent,
          repository: file.repository,
          parsedContent,
        };
      } catch (error) {
        console.error(`Failed to process tech stack file ${file.name}:`, error);
        return {
          fileType: file.fileType,
          content: "",
          repository: file.repository,
          parsedContent: null,
        };
      }
    });
  }

  /**
   * 解析技术栈文件内容
   */
  private parseTechStackFileContent(
    fileType: string,
    content: string
  ): Record<string, unknown> {
    try {
      switch (fileType) {
        case "package.json":
          return JSON.parse(content);
        case "pyproject.toml":
        case "Cargo.toml":
          // 简单的TOML解析（仅提取关键信息）
          return this.parseTomlContent(content);
        case "requirements.txt":
          return this.parseRequirementsTxt(content);
        case "Pipfile":
          return this.parsePipfile(content);
        case "go.mod":
          return this.parseGoMod(content);
        case "pom.xml":
          return this.parsePomXml(content);
        case "build.gradle":
          return this.parseBuildGradle(content);
        case "Gemfile":
          return this.parseGemfile(content);
        case "pubspec.yaml":
          return this.parseYamlContent(content);
        default:
          return { raw: content };
      }
    } catch (error) {
      console.error(`Failed to parse ${fileType}:`, error);
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      return { raw: content, error: errorMessage };
    }
  }

  /**
   * 简单的TOML解析
   */
  private parseTomlContent(content: string): {
    dependencies: Array<{ name: string; version: string }>;
    devDependencies: Array<{ name: string; version: string }>;
  } {
    const result = {
      dependencies: [] as Array<{ name: string; version: string }>,
      devDependencies: [] as Array<{ name: string; version: string }>,
    };

    try {
      const lines = content.split("\n");
      let currentSection = "";

      for (const line of lines) {
        const trimmedLine = line.trim();

        // 检测section
        if (trimmedLine.startsWith("[") && trimmedLine.endsWith("]")) {
          currentSection = trimmedLine.slice(1, -1);
          continue;
        }

        // 解析依赖
        if (
          currentSection === "dependencies" ||
          currentSection === "dev-dependencies"
        ) {
          const match = trimmedLine.match(/^(\w+(?:-\w+)*)\s*=\s*"([^"]+)"/);
          if (match) {
            const [, name, version] = match;
            const targetArray =
              currentSection === "dependencies"
                ? result.dependencies
                : result.devDependencies;
            targetArray.push({ name, version });
          }
        }
      }
    } catch (error) {
      console.error("TOML parsing error:", error);
    }

    return result;
  }

  /**
   * 解析requirements.txt
   */
  private parseRequirementsTxt(content: string): { dependencies: string[] } {
    const dependencies: string[] = [];

    try {
      const lines = content.split("\n");
      for (const line of lines) {
        const trimmedLine = line.trim();
        if (trimmedLine && !trimmedLine.startsWith("#")) {
          // 提取包名（忽略版本号）
          const packageName = trimmedLine.split(/[>=<~!]/)[0].trim();
          if (packageName) {
            dependencies.push(packageName);
          }
        }
      }
    } catch (error) {
      console.error("Requirements.txt parsing error:", error);
    }

    return { dependencies };
  }

  /**
   * 解析Pipfile
   */
  private parsePipfile(content: string): {
    dependencies: Array<{ name: string; version: string }>;
    devDependencies: Array<{ name: string; version: string }>;
  } {
    try {
      // Pipfile是TOML格式
      return this.parseTomlContent(content);
    } catch (error) {
      console.error("Pipfile parsing error:", error);
      return { dependencies: [], devDependencies: [] };
    }
  }

  /**
   * 解析go.mod
   */
  private parseGoMod(content: string): { dependencies: string[] } {
    const dependencies: string[] = [];

    try {
      const lines = content.split("\n");
      let inRequireBlock = false;

      for (const line of lines) {
        const trimmedLine = line.trim();

        if (trimmedLine === "require (") {
          inRequireBlock = true;
          continue;
        }

        if (trimmedLine === ")" && inRequireBlock) {
          inRequireBlock = false;
          continue;
        }

        if (inRequireBlock || trimmedLine.startsWith("require ")) {
          const match = trimmedLine.match(/^(?:require\s+)?([^\s]+)/);
          if (match) {
            dependencies.push(match[1]);
          }
        }
      }
    } catch (error) {
      console.error("go.mod parsing error:", error);
    }

    return { dependencies };
  }

  /**
   * 解析pom.xml
   */
  private parsePomXml(content: string): { dependencies: string[] } {
    const dependencies: string[] = [];

    try {
      // 简单的XML解析，提取artifactId
      const artifactIdMatches = content.match(
        /<artifactId>([^<]+)<\/artifactId>/g
      );
      if (artifactIdMatches) {
        for (const match of artifactIdMatches) {
          const artifactId = match.replace(/<\/?artifactId>/g, "");
          dependencies.push(artifactId);
        }
      }
    } catch (error) {
      console.error("pom.xml parsing error:", error);
    }

    return { dependencies };
  }

  /**
   * 解析build.gradle
   */
  private parseBuildGradle(content: string): { dependencies: string[] } {
    const dependencies: string[] = [];

    try {
      // 提取implementation和compile依赖
      const dependencyMatches = content.match(
        /(?:implementation|compile|api)\s+['"](.*?)['"]|(?:implementation|compile|api)\s+group:\s*['"](.*?)['"],\s*name:\s*['"](.*?)['"]|(?:implementation|compile|api)\s+([\w.-]+:[\w.-]+)/g
      );

      if (dependencyMatches) {
        for (const match of dependencyMatches) {
          // 提取依赖名称
          const nameMatch = match.match(
            /['"](.*?)['"]|name:\s*['"](.*?)['"]|([\w.-]+):([\w.-]+)/
          );
          if (nameMatch) {
            const depName = nameMatch[1] || nameMatch[2] || nameMatch[4];
            if (depName) {
              dependencies.push(depName);
            }
          }
        }
      }
    } catch (error) {
      console.error("build.gradle parsing error:", error);
    }

    return { dependencies };
  }

  /**
   * 解析Gemfile
   */
  private parseGemfile(content: string): { dependencies: string[] } {
    const dependencies: string[] = [];

    try {
      const lines = content.split("\n");
      for (const line of lines) {
        const trimmedLine = line.trim();
        const match = trimmedLine.match(/^gem\s+['"](.*?)['"]|^gem\s+([\w-]+)/);
        if (match) {
          const gemName = match[1] || match[2];
          if (gemName) {
            dependencies.push(gemName);
          }
        }
      }
    } catch (error) {
      console.error("Gemfile parsing error:", error);
    }

    return { dependencies };
  }

  /**
   * 解析YAML内容
   */
  private parseYamlContent(content: string): {
    dependencies: Record<string, string>;
  } {
    try {
      // 简单的YAML解析，提取dependencies
      const dependencies: Record<string, string> = {};
      const lines = content.split("\n");
      let inDependenciesSection = false;

      for (const line of lines) {
        const trimmedLine = line.trim();

        if (trimmedLine === "dependencies:") {
          inDependenciesSection = true;
          continue;
        }

        if (inDependenciesSection) {
          if (trimmedLine.startsWith("  ") && trimmedLine.includes(":")) {
            const [name, version] = trimmedLine
              .trim()
              .split(":")
              .map((s) => s.trim());
            if (name && version) {
              dependencies[name] = version;
            }
          } else if (!trimmedLine.startsWith("  ") && trimmedLine !== "") {
            inDependenciesSection = false;
          }
        }
      }

      return { dependencies };
    } catch (error) {
      console.error("YAML parsing error:", error);
      return { dependencies: {} };
    }
  }

  /**
   * 处理README内容
   * 合并所有README文件的内容
   */
  private processReadmeContent(readmes: ReadmeDetailData[]): string {
    try {
      const contents: string[] = [];

      for (const readme of readmes) {
        try {
          const decodedContent = decodeGitHubBase64Content(readme.content);
          if (decodedContent.trim()) {
            contents.push(`=== ${readme.repository} ===\n${decodedContent}`);
          }
        } catch (error) {
          console.error(
            `Failed to process README for ${readme.repository}:`,
            error
          );
        }
      }

      return contents.join("\n\n");
    } catch (error) {
      console.error("README processing failed:", error);
      return "";
    }
  }

  /**
   * 处理仓库数据
   * 去重并提供统一的仓库信息
   */
  private processRepositories(
    repositories: RepositoryDetailData[]
  ): ProcessedRepository[] {
    try {
      // 去重（基于fullName）
      const uniqueRepos = new Map<string, RepositoryDetailData>();

      for (const repo of repositories) {
        if (repo.fullName && !uniqueRepos.has(repo.fullName)) {
          uniqueRepos.set(repo.fullName, repo);
        }
      }

      // 转换为处理后的格式
      return Array.from(uniqueRepos.values()).map((repo) => ({
        name: repo.name || "",
        fullName: repo.fullName || "",
        description: repo.description || "",
        language: repo.language || "",
        topics: repo.topics || [],
        stargazersCount: repo.stargazersCount || 0,
      }));
    } catch (error) {
      console.error("Repository processing failed:", error);
      return [];
    }
  }

  /**
   * 提取语言统计
   * 基于仓库数据计算语言分布
   */
  private extractLanguageStats(
    repositories: ProcessedRepository[]
  ): LanguageDistribution {
    try {
      const languageCounts = new Map<string, number>();
      let totalRepos = 0;

      for (const repo of repositories) {
        if (repo.language) {
          languageCounts.set(
            repo.language,
            (languageCounts.get(repo.language) || 0) + 1
          );
          totalRepos++;
        }
      }

      // 转换为百分比
      const languageStats: LanguageDistribution = {};
      for (const [language, count] of languageCounts) {
        languageStats[language] = totalRepos > 0 ? count / totalRepos : 0;
      }

      return languageStats;
    } catch (error) {
      console.error("Language stats extraction failed:", error);
      return {};
    }
  }

  /**
   * 提取Topics标签
   * 合并所有仓库的Topics标签
   */
  private extractTopics(repositories: ProcessedRepository[]): string[] {
    try {
      const topicsSet = new Set<string>();

      for (const repo of repositories) {
        if (repo.topics) {
          for (const topic of repo.topics) {
            if (topic.trim()) {
              topicsSet.add(topic.toLowerCase().trim());
            }
          }
        }
      }

      return Array.from(topicsSet);
    } catch (error) {
      console.error("Topics extraction failed:", error);
      return [];
    }
  }

  /**
   * 健康检查
   */
  healthCheck(): boolean {
    return true;
  }
}
