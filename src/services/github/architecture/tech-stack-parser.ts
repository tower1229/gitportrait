/**
 * Tech Stack Parser
 *
 * 定义文件解析器接口和工厂，支持多种技术栈文件类型的解析
 */

import type { TechStackFileData, TechStackFileType } from "@/shared/types/core/github";
import { PackageJsonParser } from "./parsers/package-json-parser";
import { PyprojectTomlParser } from "./parsers/pyproject-toml-parser";
import { RequirementsTxtParser } from "./parsers/requirements-txt-parser";
import { CargoTomlParser } from "./parsers/cargo-toml-parser";
import { GoModParser } from "./parsers/go-mod-parser";

/**
 * 解析后的技术栈文件结构
 */
export interface ParsedTechStackFile {
  /** 文件类型 */
  fileType: TechStackFileType;
  /** 所属仓库 */
  repository: string;
  /** 解析后的依赖列表 */
  dependencies: string[];
  /** 解析后的开发依赖列表 */
  devDependencies: string[];
  /** 解析后的脚本列表 */
  scripts: string[];
  /** 文件路径列表（用于 files_exist 判断） */
  filePaths: string[];
}

/**
 * 技术栈解析器接口
 */
export interface TechStackParser {
  /**
   * 解析技术栈文件
   * @param fileData 原始文件数据
   * @returns 解析后的结构化数据
   */
  parse(fileData: TechStackFileData): Promise<ParsedTechStackFile | null>;
}

/**
 * 技术栈解析器工厂
 * 根据文件类型创建对应的解析器实例
 */
export class TechStackParserFactory {
  private static parsers: Map<TechStackFileType, () => TechStackParser> = new Map();

  /**
   * 初始化解析器注册
   */
  static initialize(): void {
    // 注册 package.json 解析器
    this.register("package.json", () => {
      return new PackageJsonParser();
    });

    // 注册 pyproject.toml 解析器
    this.register("pyproject.toml", () => {
      return new PyprojectTomlParser();
    });

    // 注册 requirements.txt 解析器
    this.register("requirements.txt", () => {
      return new RequirementsTxtParser();
    });

    // 注册 Cargo.toml 解析器
    this.register("Cargo.toml", () => {
      return new CargoTomlParser();
    });

    // 注册 go.mod 解析器
    this.register("go.mod", () => {
      return new GoModParser();
    });
  }

  /**
   * 注册解析器
   */
  static register(fileType: TechStackFileType, parserFactory: () => TechStackParser): void {
    this.parsers.set(fileType, parserFactory);
  }

  /**
   * 创建解析器实例
   */
  static create(fileType: TechStackFileType): TechStackParser | null {
    if (this.parsers.size === 0) {
      this.initialize();
    }

    const factory = this.parsers.get(fileType);
    if (!factory) {
      return null;
    }
    return factory();
  }

  /**
   * 检查是否支持该文件类型
   */
  static isSupported(fileType: TechStackFileType): boolean {
    if (this.parsers.size === 0) {
      this.initialize();
    }
    return this.parsers.has(fileType);
  }
}

