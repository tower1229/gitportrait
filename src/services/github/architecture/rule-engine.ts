/**
 * Architecture Rule Engine
 *
 * 规则引擎核心实现，根据规则配置匹配技术栈文件并生成架构信号
 */

import type { ArchitectureSignal, RuleEngineResult } from "@shared/types/core/github";
import type { ParsedTechStackFile } from "./tech-stack-parser";
import { loadRulesConfig, validateRulesConfig, type RuleDefinition } from "./rule-loader";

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
    for (const rule of this.rules) {
      if (this.matchRule(rule, {
        dependencies: Array.from(allDependencies),
        devDependencies: Array.from(allDevDependencies),
        scripts: Array.from(allScripts),
        filePaths: Array.from(allFilePaths),
      })) {
        // 计算信号得分（简单实现：基于匹配的条件数量）
        const score = this.calculateSignalScore(rule);

        signals.push({
          name: rule.signal.name,
          score,
          category: rule.signal.category,
          taxonomyVersion: rule.signal.taxonomyVersion,
        });

        evidence.push({
          ruleId: rule.id,
          matchedFiles: parsedFiles.map(f => f.filePaths[0]).filter(Boolean),
          matchedConditions: this.getMatchedConditions(rule, {
            dependencies: Array.from(allDependencies),
            devDependencies: Array.from(allDevDependencies),
            scripts: Array.from(allScripts),
            filePaths: Array.from(allFilePaths),
          }),
        });
      }
    }

    return {
      signals,
      evidence,
    };
  }

  /**
   * 匹配规则
   */
  private matchRule(
    rule: RuleDefinition,
    context: {
      dependencies: string[];
      devDependencies: string[];
      scripts: string[];
      filePaths: string[];
    }
  ): boolean {
    const { conditions } = rule;

    // 特殊处理：如果 dependencies_any 和 devDependencies_any 包含相同的值，使用 OR 逻辑
    // 例如 Vue 规则：dependencies_any: ["vue"], devDependencies_any: ["vue"]
    // 应该匹配：vue 在 dependencies 中 OR vue 在 devDependencies 中
    const depsAny = conditions.dependencies_any || [];
    const devDepsAny = conditions.devDependencies_any || [];
    const commonValues = depsAny.filter(dep =>
      devDepsAny.some(devDep => devDep.toLowerCase() === dep.toLowerCase())
    );

    if (commonValues.length > 0 && depsAny.length === devDepsAny.length && depsAny.length === commonValues.length) {
      // 使用 OR 逻辑：任意一个地方匹配即可
      const matchedInDeps = commonValues.some(dep =>
        context.dependencies.some(d => d.toLowerCase() === dep.toLowerCase())
      );
      const matchedInDevDeps = commonValues.some(dep =>
        context.devDependencies.some(d => d.toLowerCase() === dep.toLowerCase())
      );
      if (!matchedInDeps && !matchedInDevDeps) return false;
    } else {
      // 原有逻辑：AND 关系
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
        // 检查文件名或路径
        return context.filePaths.some(path => {
          const pathLower = path.toLowerCase();
          const fileNameLower = fileName.toLowerCase();
          return pathLower.includes(fileNameLower) || pathLower.endsWith(fileNameLower);
        });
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
   * 计算信号得分
   */
  private calculateSignalScore(rule: RuleDefinition): number {
    // 简单实现：基于匹配的条件数量
    const conditions = rule.conditions;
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
    }
  ): string[] {
    const matched: string[] = [];
    const { conditions } = rule;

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
        context.filePaths.some(path => {
          const pathLower = path.toLowerCase();
          const fileNameLower = fileName.toLowerCase();
          return pathLower.includes(fileNameLower) || pathLower.endsWith(fileNameLower);
        })
      );
      if (matchedFiles.length > 0) {
        matched.push(`files_exist: ${matchedFiles.join(", ")}`);
      }
    }

    if (conditions.scripts_any) {
      const matchedScripts = conditions.scripts_any.filter(script =>
        context.scripts.some(s => s.toLowerCase() === script.toLowerCase())
      );
      if (matchedScripts.length > 0) {
        matched.push(`scripts_any: ${matchedScripts.join(", ")}`);
      }
    }

    return matched;
  }
}

