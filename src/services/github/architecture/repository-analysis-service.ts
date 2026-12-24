/**
 * Repository Architecture Analysis Service
 *
 * 仓库架构分析服务，集成文件解析器和规则引擎
 */

import type { TechStackFileData, RuleEngineResult } from "@/shared/types/core/github";
import { TechStackParserFactory, type ParsedTechStackFile } from "./tech-stack-parser";
import { ArchitectureRuleEngine } from "./rule-engine";

/**
 * 仓库架构分析服务
 */
export class RepositoryArchitectureService {
  private ruleEngine: ArchitectureRuleEngine;

  constructor() {
    this.ruleEngine = new ArchitectureRuleEngine();
  }

  /**
   * 分析单个仓库
   * @param repository 仓库名称
   * @param techStackFiles 技术栈文件列表
   * @returns 规则引擎结果
   */
  async analyzeRepository(
    repository: string,
    techStackFiles: TechStackFileData[]
  ): Promise<RuleEngineResult> {
    // 解析所有技术栈文件
    const parsedFiles: ParsedTechStackFile[] = [];

    for (const file of techStackFiles) {
      const parser = TechStackParserFactory.create(file.fileType);
      if (!parser) {
        console.warn(`No parser available for file type: ${file.fileType}`);
        continue;
      }

      const parsed = await parser.parse(file);
      if (parsed) {
        parsedFiles.push(parsed);
      }
    }

    // 使用规则引擎分析
    return this.ruleEngine.analyzeRepository(repository, parsedFiles);
  }

  /**
   * 批量分析多个仓库（并行计算）
   * @param repositories 仓库名称到技术栈文件列表的映射
   * @returns 仓库名称到规则引擎结果的映射
   */
  async analyzeRepositories(
    repositories: Map<string, TechStackFileData[]>
  ): Promise<Map<string, RuleEngineResult>> {
    const results = new Map<string, RuleEngineResult>();

    // 并行处理所有仓库
    const promises = Array.from(repositories.entries()).map(async ([repository, files]) => {
      const result = await this.analyzeRepository(repository, files);
      return { repository, result };
    });

    const resolved = await Promise.all(promises);
    for (const { repository, result } of resolved) {
      results.set(repository, result);
    }

    return results;
  }
}

