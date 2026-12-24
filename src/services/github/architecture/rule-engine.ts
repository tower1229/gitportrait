/**
 * Architecture Rule Engine
 *
 * 规则引擎核心实现，根据规则配置匹配技术栈文件并生成架构信号
 */

import type { ArchitectureSignal, RuleEngineResult } from "@/shared/types/core/github";
import type { ParsedTechStackFile } from "./tech-stack-parser";
import {
  loadRulesConfig,
  validateRulesConfig,
  type RuleConditions,
  type RuleDefinition,
} from "./rule-loader";

/**
 * 架构规则引擎
 */
export class ArchitectureRuleEngine {
  private rules: RuleDefinition[] = [];
  private taxonomyVersion: string = "1.0.0";

  /**
   * 初始化规则引擎
   */
  constructor() {
    const config = loadRulesConfig();
    const validation = validateRulesConfig(config);

    if (!validation.valid) {
      console.error("Invalid rules config:", validation.errors);
      throw new Error(`Invalid rules config: ${validation.errors.join(", ")}`);
    }

    this.rules = config.rules;
    this.taxonomyVersion = config.taxonomyVersion;
  }

  /**
   * 分析单个仓库
   * @param repository 仓库名称
   * @param parsedFiles 解析后的技术栈文件列表
   * @returns 规则引擎结果
   */
  analyzeRepository(
    repository: string,
    parsedFiles: ParsedTechStackFile[]
  ): RuleEngineResult {
    const signals: ArchitectureSignal[] = [];
    const evidence: RuleEngineResult["evidence"] = [];

    // 合并所有文件的依赖、脚本和文件路径
    const allDependencies = new Set<string>();
    const allDevDependencies = new Set<string>();
    const allScripts = new Set<string>();
    const allFilePaths = new Set<string>();

    for (const file of parsedFiles) {
      file.dependencies.forEach(dep => allDependencies.add(dep));
      file.devDependencies.forEach(dep => allDevDependencies.add(dep));
      file.scripts.forEach(script => allScripts.add(script));
      file.filePaths.forEach(path => allFilePaths.add(path));
    }

    // 匹配每个规则
    const matchContext = {
      dependencies: Array.from(allDependencies),
      devDependencies: Array.from(allDevDependencies),
      scripts: Array.from(allScripts),
      filePaths: Array.from(allFilePaths),
    };

    for (const rule of this.rules) {
      const matchResult = this.matchRule(rule, matchContext);
      if (matchResult.matched) {
        // 计算信号得分（基于匹配的条件组）
        const score = this.calculateSignalScore(rule, matchResult.matchedGroup);

        signals.push({
          name: rule.signal.name,
          score,
          category: rule.signal.category,
          taxonomyVersion: rule.signal.taxonomyVersion,
        });

        evidence.push({
          ruleId: rule.id,
          matchedFiles: parsedFiles.map(f => f.filePaths[0]).filter(Boolean),
          matchedConditions: this.getMatchedConditions(rule, matchContext, matchResult.matchedGroup),
        });
      }
    }

    return {
      signals,
      evidence,
    };
  }

  /**
   * 匹配条件组（AND 逻辑）
   */
  private matchConditions(
    conditions: RuleConditions,
    context: {
      dependencies: string[];
      devDependencies: string[];
      scripts: string[];
      filePaths: string[];
    }
  ): boolean {
    // dependencies_any: 任意一个依赖匹配
    if (conditions.dependencies_any && conditions.dependencies_any.length > 0) {
      const matched = conditions.dependencies_any.some(dep =>
        context.dependencies.some(d => d.toLowerCase() === dep.toLowerCase())
      );
      if (!matched) return false;
    }

    // devDependencies_any: 任意一个开发依赖匹配
    if (conditions.devDependencies_any && conditions.devDependencies_any.length > 0) {
      const matched = conditions.devDependencies_any.some(dep =>
        context.devDependencies.some(d => d.toLowerCase() === dep.toLowerCase())
      );
      if (!matched) return false;
    }

    // dependencies_all: 全部依赖匹配
    if (conditions.dependencies_all && conditions.dependencies_all.length > 0) {
      const matched = conditions.dependencies_all.every(dep =>
        context.dependencies.some(d => d.toLowerCase() === dep.toLowerCase())
      );
      if (!matched) return false;
    }

    // devDependencies_all: 全部开发依赖匹配
    if (conditions.devDependencies_all && conditions.devDependencies_all.length > 0) {
      const matched = conditions.devDependencies_all.every(dep =>
        context.devDependencies.some(d => d.toLowerCase() === dep.toLowerCase())
      );
      if (!matched) return false;
    }

    // files_exist: 文件存在判断
    if (conditions.files_exist && conditions.files_exist.length > 0) {
      const matched = conditions.files_exist.some(fileName => {
        return context.filePaths.some(path => this.matchesFilePath(path, fileName));
      });
      if (!matched) return false;
    }

    // scripts_any: 任意一个脚本匹配
    if (conditions.scripts_any && conditions.scripts_any.length > 0) {
      const matched = conditions.scripts_any.some(script =>
        context.scripts.some(s => s.toLowerCase() === script.toLowerCase())
      );
      if (!matched) return false;
    }

    return true;
  }

  /**
   * 匹配规则
   * @returns 匹配结果，包含是否匹配和匹配的条件组（用于 any_of）
   */
  private matchRule(
    rule: RuleDefinition,
    context: {
      dependencies: string[];
      devDependencies: string[];
      scripts: string[];
      filePaths: string[];
    }
  ): { matched: boolean; matchedGroup?: RuleConditions } {
    // 如果规则定义了 any_of，使用 OR 逻辑（第一个命中策略）
    if (rule.any_of && rule.any_of.length > 0) {
      const matchedGroup = rule.any_of.find(conditionGroup =>
        this.matchConditions(conditionGroup, context)
      );
      if (matchedGroup) {
        return { matched: true, matchedGroup };
      }
      return { matched: false };
    }

    // 否则使用原有的 conditions（AND 逻辑）
    if (rule.conditions) {
      const matched = this.matchConditions(rule.conditions, context);
      return { matched, matchedGroup: matched ? rule.conditions : undefined };
    }

    return { matched: false };
  }

  /**
   * 计算信号得分
   */
  private calculateSignalScore(rule: RuleDefinition, matchedGroup?: RuleConditions): number {
    // 如果规则定义了 any_of 且提供了匹配的条件组，基于该组计算得分
    if (rule.any_of && matchedGroup) {
      return this.calculateScoreForConditions(matchedGroup);
    }

    // 否则使用原有的 conditions 逻辑
    if (rule.conditions) {
      return this.calculateScoreForConditions(rule.conditions);
    }

    return 0;
  }

  /**
   * 基于条件组计算得分
   */
  private calculateScoreForConditions(conditions: RuleConditions): number {
    let conditionCount = 0;

    if (conditions.dependencies_any) conditionCount++;
    if (conditions.dependencies_all) conditionCount++;
    if (conditions.devDependencies_any) conditionCount++;
    if (conditions.devDependencies_all) conditionCount++;
    if (conditions.files_exist) conditionCount++;
    if (conditions.scripts_any) conditionCount++;

    // 归一化到 0-1 范围
    return Math.min(1.0, conditionCount / 3.0);
  }

  /**
   * 获取匹配的条件列表
   */
  private getMatchedConditions(
    rule: RuleDefinition,
    context: {
      dependencies: string[];
      devDependencies: string[];
      scripts: string[];
      filePaths: string[];
    },
    matchedGroup?: RuleConditions
  ): string[] {
    // 如果规则定义了 any_of 且提供了匹配的条件组，只返回该组的匹配证据
    if (rule.any_of && matchedGroup) {
      return this.extractMatchedConditions(matchedGroup, context);
    }

    // 否则使用原有的 conditions 逻辑
    if (rule.conditions) {
      return this.extractMatchedConditions(rule.conditions, context);
    }

    return [];
  }

  /**
   * 从条件组中提取匹配的证据
   */
  private extractMatchedConditions(
    conditions: RuleConditions,
    context: {
      dependencies: string[];
      devDependencies: string[];
      scripts: string[];
      filePaths: string[];
    }
  ): string[] {
    const matched: string[] = [];

    if (conditions.dependencies_any) {
      const matchedDeps = conditions.dependencies_any.filter(dep =>
        context.dependencies.some(d => d.toLowerCase() === dep.toLowerCase())
      );
      if (matchedDeps.length > 0) {
        matched.push(`dependencies_any: ${matchedDeps.join(", ")}`);
      }
    }

    if (conditions.devDependencies_any) {
      const matchedDeps = conditions.devDependencies_any.filter(dep =>
        context.devDependencies.some(d => d.toLowerCase() === dep.toLowerCase())
      );
      if (matchedDeps.length > 0) {
        matched.push(`devDependencies_any: ${matchedDeps.join(", ")}`);
      }
    }

    if (conditions.files_exist) {
      const matchedFiles = conditions.files_exist.filter(fileName =>
        context.filePaths.some(path => this.matchesFilePath(path, fileName))
      );
      if (matchedFiles.length > 0) {
        matched.push(`files_exist: ${matchedFiles.join(", ")}`);
      }
    }

    if (conditions.scripts_any) {
      const matchedScripts = conditions.scripts_any.filter((script: string) =>
        context.scripts.some(s => s.toLowerCase() === script.toLowerCase())
      );
      if (matchedScripts.length > 0) {
        matched.push(`scripts_any: ${matchedScripts.join(", ")}`);
      }
    }

    return matched;
  }

  /**
   * files_exist 精确匹配策略：
   * - 支持完整相对路径匹配（如 src/main.ts）
   * - 支持路径后缀匹配（如 nested/src/main.ts）
   * - 当规则仅给出文件名时，仅匹配 basename（避免 broad includes 误判）
   */
  private matchesFilePath(actualPath: string, expectedFile: string): boolean {
    const normalizedPath = actualPath.toLowerCase().replace(/\\/g, "/");
    const normalizedExpected = expectedFile
      .toLowerCase()
      .replace(/\\/g, "/")
      .replace(/^\.\//, "")
      .replace(/^\/+/, "");

    if (!normalizedExpected) {
      return false;
    }

    if (normalizedPath === normalizedExpected) {
      return true;
    }

    if (normalizedPath.endsWith(`/${normalizedExpected}`)) {
      return true;
    }

    if (!normalizedExpected.includes("/")) {
      const baseName = normalizedPath.split("/").pop();
      return baseName === normalizedExpected;
    }

    return false;
  }
}

