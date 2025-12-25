/**
 * Rule Loader
 *
 * 加载和验证规则引擎配置文件
 */

import rulesConfig from "@shared/config/rules.json";

/**
 * 规则条件类型
 */
export interface RuleConditions {
  /** 依赖项匹配（任意一个） */
  dependencies_any?: string[];
  /** 依赖项匹配（全部） */
  dependencies_all?: string[];
  /** 开发依赖项匹配（任意一个） */
  devDependencies_any?: string[];
  /** 开发依赖项匹配（全部） */
  devDependencies_all?: string[];
  /** 文件存在判断 */
  files_exist?: string[];
  /** 脚本匹配（任意一个） */
  scripts_any?: string[];
}

/**
 * 架构信号定义
 */
export interface SignalDefinition {
  /** 信号名称 */
  name: string;
  /** 信号分类 */
  category: string;
  /** 分类版本 */
  taxonomyVersion: string;
}

/**
 * 规则定义
 */
export interface RuleDefinition {
  /** 规则ID */
  id: string;
  /** 信号定义 */
  signal: SignalDefinition;
  /** 匹配条件 */
  conditions: RuleConditions;
}

/**
 * 规则配置
 */
export interface RulesConfig {
  /** 配置版本 */
  version: string;
  /** 分类版本 */
  taxonomyVersion: string;
  /** 规则列表 */
  rules: RuleDefinition[];
}

/**
 * 加载规则配置
 */
export function loadRulesConfig(): RulesConfig {
  return rulesConfig as RulesConfig;
}

/**
 * 验证规则配置
 */
export function validateRulesConfig(config: RulesConfig): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (!config.version) {
    errors.push("Missing version field");
  }

  if (!config.taxonomyVersion) {
    errors.push("Missing taxonomyVersion field");
  }

  if (!Array.isArray(config.rules)) {
    errors.push("Rules must be an array");
    return { valid: false, errors };
  }

  for (let i = 0; i < config.rules.length; i++) {
    const rule = config.rules[i];
    const prefix = `Rule[${i}]`;

    if (!rule.id) {
      errors.push(`${prefix}: Missing id field`);
    }

    if (!rule.signal) {
      errors.push(`${prefix}: Missing signal field`);
    } else {
      if (!rule.signal.name) {
        errors.push(`${prefix}.signal: Missing name field`);
      }
      if (!rule.signal.category) {
        errors.push(`${prefix}.signal: Missing category field`);
      }
      if (!rule.signal.taxonomyVersion) {
        errors.push(`${prefix}.signal: Missing taxonomyVersion field`);
      }
    }

    if (!rule.conditions) {
      errors.push(`${prefix}: Missing conditions field`);
    } else {
      // 验证条件字段类型
      if (rule.conditions.dependencies_any && !Array.isArray(rule.conditions.dependencies_any)) {
        errors.push(`${prefix}.conditions.dependencies_any: Must be an array`);
      }
      if (rule.conditions.dependencies_all && !Array.isArray(rule.conditions.dependencies_all)) {
        errors.push(`${prefix}.conditions.dependencies_all: Must be an array`);
      }
      if (rule.conditions.devDependencies_any && !Array.isArray(rule.conditions.devDependencies_any)) {
        errors.push(`${prefix}.conditions.devDependencies_any: Must be an array`);
      }
      if (rule.conditions.devDependencies_all && !Array.isArray(rule.conditions.devDependencies_all)) {
        errors.push(`${prefix}.conditions.devDependencies_all: Must be an array`);
      }
      if (rule.conditions.files_exist && !Array.isArray(rule.conditions.files_exist)) {
        errors.push(`${prefix}.conditions.files_exist: Must be an array`);
      }
      if (rule.conditions.scripts_any && !Array.isArray(rule.conditions.scripts_any)) {
        errors.push(`${prefix}.conditions.scripts_any: Must be an array`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

