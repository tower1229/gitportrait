/**
 * 算法分析器协调器
 * 统一管理各类算法分析器
 */

import type {
  AnalyzerInput,
  AnalysisItem,
  AnalysisItemName,
  AnalyzerFunction,
} from '@/types';
import type {
  ProjectTypeResult,
  TechStackResult,
  ProcessedAnalysisData,
  ProcessedTechStackFile,
  TechStackItem,
  LanguageDistribution,
} from '@/types';

import { CommitAnalyzers } from "./CommitAnalyzers";
import { TimeAnalyzers } from "./TimeAnalyzers";
import { TechStackAnalyzers } from "./TechStackAnalyzers";
import { TechStackParsers } from "./TechStackParsers";
import { ProjectTypeAnalyzer } from "./ProjectTypeAnalyzer";
import { OpenSourceContributionAnalyzer } from "./OpenSourceContributionAnalyzer";

/**
 * 算法分析器主类
 */
export class AlgorithmAnalyzers {
  private commitAnalyzers = new CommitAnalyzers();
  private timeAnalyzers = new TimeAnalyzers();
  private techStackAnalyzers = new TechStackAnalyzers();
  private techStackParsers = new TechStackParsers();
  private projectTypeAnalyzer = new ProjectTypeAnalyzer();
  private openSourceContributionAnalyzer = new OpenSourceContributionAnalyzer();

  /**
   * 获取算法分析器
   */
  getAnalyzer(itemName: AnalysisItemName): AnalyzerFunction {
    const analyzers: Record<string, AnalyzerFunction> = {
      // 提交相关分析
      commit_density: this.commitAnalyzers.analyzeCommitDensity.bind(
        this.commitAnalyzers
      ),
      commit_consistency: this.commitAnalyzers.analyzeCommitConsistency.bind(
        this.commitAnalyzers
      ),
      commit_activity_type: this.commitAnalyzers.analyzeCommitActivityType.bind(
        this.commitAnalyzers
      ),
      long_pause_gaps: this.commitAnalyzers.analyzeLongPauseGaps.bind(
        this.commitAnalyzers
      ),

      // 时间相关分析
      active_hours: this.timeAnalyzers.analyzeActiveHours.bind(
        this.timeAnalyzers
      ),
      weekend_dev: this.timeAnalyzers.analyzeWeekendDev.bind(
        this.timeAnalyzers
      ),

      // 技术栈相关分析
      language_diversity: this.techStackAnalyzers.analyzeLanguageDiversity.bind(
        this.techStackAnalyzers
      ),
      experimental_ratio: this.techStackAnalyzers.analyzeExperimentalRatio.bind(
        this.techStackAnalyzers
      ),
      star_to_follower_ratio:
        this.techStackAnalyzers.analyzeStarToFollowerRatio.bind(
          this.techStackAnalyzers
        ),

      // 项目类型分析
      project_type: this.analyzeProjectTypeForAnalyzer.bind(this),

      // 开源贡献分析
      open_source_contribution:
        this.openSourceContributionAnalyzer.analyzeOpenSourceContribution.bind(
          this.openSourceContributionAnalyzer
        ),
    };

    const analyzer = analyzers[itemName];
    if (!analyzer) {
      throw new Error(`不支持的算法分析项: ${itemName}`);
    }

    return analyzer;
  }

  /**
   * 分析项目类型（用于 GitHubDataExpansionAnalyzer）
   * 基于预处理的分析数据进行项目类型识别
   */
  analyzeProjectType(data: ProcessedAnalysisData): ProjectTypeResult {
    return this.projectTypeAnalyzer.analyzeProjectType(data);
  }

  /**
   * 分析技术栈
   * 基于技术栈文件和语言生态系统进行技术栈识别
   */
  analyzeTechStack(data: ProcessedAnalysisData): TechStackResult {
    try {
      console.log(
        `🔧 Starting tech stack analysis with ${data.techStackFiles.length} files`
      );

      // 基于技术栈文件分析 (主要来源 85%)
      const primaryStack = this.extractFromTechStackFiles(data.techStackFiles);

      // 基于语言生态系统分析 (补充来源 15%)
      const ecosystemStack = this.analyzeLanguageEcosystem(data.languageStats);

      const result = this.fuseTechStackResults(primaryStack, ecosystemStack);

      console.log(
        `✅ Tech stack analysis completed: ${result.primaryStack.length} primary, ${result.supportingTools.length} supporting`
      );

      return result;
    } catch (error) {
      console.error("❌ Tech stack analysis failed:", error);
      return this.getDefaultTechStackResult();
    }
  }

  /**
   * 分析项目类型（用于 AnalyzerModule）
   * 从已存储的分析结果中提取项目类型信息
   *
   * 注意：如果 projectTypeAnalysis 不存在，说明数据获取阶段有问题，应该抛出错误
   */
  async analyzeProjectTypeForAnalyzer(
    input: AnalyzerInput
  ): Promise<AnalysisItem> {
    const projectTypeAnalysis = input.extendedData.projectTypeAnalysis;

    // 数据不存在时抛出错误，不提供默认值
    if (!projectTypeAnalysis) {
      throw new Error(
        "项目类型分析结果不存在，请检查 GitHubExtendedData 获取流程"
      );
    }

    // 验证数据完整性
    if (!projectTypeAnalysis.primaryType) {
      throw new Error("项目类型分析结果不完整：缺少 primaryType");
    }

    return {
      name: "project_type",
      value: [
        projectTypeAnalysis.primaryType,
        ...projectTypeAnalysis.secondaryTypes,
      ].join(","),
      source: "extendedData.projectTypeAnalysis",
      usedLLM: false,
      rawData: {
        primaryType: projectTypeAnalysis.primaryType,
        secondaryTypes: projectTypeAnalysis.secondaryTypes || [],
        sources: projectTypeAnalysis.sources || {},
      },
      metadata: {
        processingTime: 1, // 极快，直接读取
        dataCompleteness: 0.8, // 固定数据完整性
      },
    };
  }

  /**
   * 健康检查
   */
  healthCheck(): boolean {
    return true;
  }

  // ==================== 技术栈分析辅助方法 ====================

  /**
   * 从技术栈文件中提取技术栈信息
   */
  private extractFromTechStackFiles(
    techStackFiles: ProcessedTechStackFile[]
  ): TechStackItem[] {
    const techStackItems: TechStackItem[] = [];
    let successCount = 0;
    let errorCount = 0;

    techStackFiles.forEach((file) => {
      try {
        const items = this.parseTechStackFile(file);
        if (items.length > 0) {
          techStackItems.push(...items);
          successCount++;
        }
      } catch (error) {
        errorCount++;
        console.error(
          `Failed to parse tech stack file ${file.repository}/${file.fileType}:`,
          error
        );
      }
    });

    console.log(
      `📊 Tech stack parsing: ${successCount} success, ${errorCount} errors`
    );
    return this.deduplicateAndRankTechStack(techStackItems);
  }

  /**
   * 解析技术栈文件
   * 注意：ProcessedTechStackFile.content 已经在 DataPreprocessor 中解码过了
   */
  private parseTechStackFile(file: ProcessedTechStackFile): TechStackItem[] {
    try {
      // 验证 content 是否存在（已经是解码后的普通文本）
      if (!file.content || !file.content.trim()) {
        console.warn(`Empty content for ${file.repository}/${file.fileType}`);
        return [];
      }

      // 直接使用已解码的内容，不需要再次解码
      const content = file.content;

      switch (file.fileType) {
        case "package.json":
          return this.techStackParsers.parsePackageJson(content);
        case "Cargo.toml":
          return this.techStackParsers.parseCargoToml(content);
        case "requirements.txt":
          return this.techStackParsers.parseRequirementsTxt(content);
        case "pyproject.toml":
          return this.techStackParsers.parsePyprojectToml(content);
        case "go.mod":
          return this.techStackParsers.parseGoMod(content);
        case "composer.json":
          return this.techStackParsers.parseComposerJson(content);
        case "pom.xml":
          return this.techStackParsers.parsePomXml(content);
        case "build.gradle":
          return this.techStackParsers.parseBuildGradle(content);
        case "Gemfile":
          return this.techStackParsers.parseGemfile(content);
        case "pubspec.yaml":
          return this.techStackParsers.parsePubspecYaml(content);
        case "deno.json":
          return this.techStackParsers.parseDenoJson(content);
        case "bun.lockb":
          return []; // Binary file, skip parsing
        default:
          console.warn(`Unsupported tech stack file type: ${file.fileType}`);
          return [];
      }
    } catch (error) {
      console.error(
        `Failed to decode or parse ${file.repository}/${file.fileType}:`,
        error
      );
      return [];
    }
  }

  /**
   * 分析语言生态系统
   */
  private analyzeLanguageEcosystem(
    languageStats: LanguageDistribution
  ): TechStackItem[] {
    const items: TechStackItem[] = [];

    Object.entries(languageStats).forEach(([language, percentage]) => {
      const pct = typeof percentage === "number" ? percentage : 0;
      if (pct > 0.1) {
        items.push({
          name: language,
          category: "programming_language",
          importance: pct > 0.5 ? "primary" : "secondary",
          confidence: 0.8, // 固定置信度
        });
      }
    });

    return items;
  }

  /**
   * 去重并排序技术栈
   */
  private deduplicateAndRankTechStack(items: TechStackItem[]): TechStackItem[] {
    const uniqueItems = new Map<string, TechStackItem>();

    items.forEach((item) => {
      const existing = uniqueItems.get(item.name);
      if (!existing) {
        uniqueItems.set(item.name, item);
      }
    });

    return Array.from(uniqueItems.values()).sort((a, b) => {
      const importanceOrder = { primary: 3, secondary: 2, supporting: 1 };
      const importanceDiff =
        importanceOrder[b.importance] - importanceOrder[a.importance];
      if (importanceDiff !== 0) return importanceDiff;

      return 0; // 如果重要性相同，保持原有顺序
    });
  }

  /**
   * 融合技术栈分析结果
   */
  private fuseTechStackResults(
    primaryStack: TechStackItem[],
    ecosystemStack: TechStackItem[]
  ): TechStackResult {
    const allItems = [...primaryStack, ...ecosystemStack];
    const finalStack = this.deduplicateAndRankTechStack(allItems);

    const primaryItems = finalStack.filter(
      (item) => item.importance === "primary"
    );
    const supportingItems = finalStack.filter(
      (item) => item.importance !== "primary"
    );

    return {
      primaryStack: primaryItems.slice(0, 10),
      supportingTools: supportingItems.slice(0, 20),
      confidence: 0.8, // 固定置信度
      sources: {
        techStackFiles: 0.85,
        readme: 0.15,
      },
    };
  }

  /**
   * 获取默认技术栈结果
   */
  private getDefaultTechStackResult(): TechStackResult {
    return {
      primaryStack: [],
      supportingTools: [],
      confidence: 0.5, // 默认置信度
      sources: {
        techStackFiles: 0,
        readme: 0,
      },
    };
  }
}
