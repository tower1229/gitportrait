/**
 * 技术栈文件解析器
 * 专门处理各种技术栈文件的解析逻辑
 */

import type { TechStackItem, TechStackCategory } from "@/types";

export class TechStackParsers {
  /**
   * 解析package.json文件
   */
  parsePackageJson(content: string): TechStackItem[] {
    try {
      const packageJson = JSON.parse(content);
      const items: TechStackItem[] = [];

      // 解析依赖项
      if (packageJson.dependencies) {
        Object.entries(packageJson.dependencies).forEach(([name, version]) => {
          items.push({
            name,
            category: this.categorizeTechStack(name, "javascript"),
            importance: "primary",
            version: version as string,
            confidence: 0.9,
          });
        });
      }

      // 解析开发依赖项
      if (packageJson.devDependencies) {
        Object.entries(packageJson.devDependencies).forEach(
          ([name, version]) => {
            items.push({
              name,
              category: this.categorizeTechStack(name, "javascript"),
              importance: "supporting",
              version: version as string,
              confidence: 0.9,
            });
          }
        );
      }

      return items;
    } catch (error) {
      console.error("Failed to parse package.json:", error);
      return [];
    }
  }

  /**
   * 解析pyproject.toml文件
   */
  parsePyprojectToml(content: string): TechStackItem[] {
    try {
      const items: TechStackItem[] = [];

      // 简单的TOML解析（简化版本）
      const lines = content.split("\n");
      let inDependencies = false;
      let inDevDependencies = false;

      for (const line of lines) {
        const trimmedLine = line.trim();

        if (trimmedLine === "[tool.poetry.dependencies]") {
          inDependencies = true;
          inDevDependencies = false;
        } else if (trimmedLine === "[tool.poetry.dev-dependencies]") {
          inDependencies = false;
          inDevDependencies = true;
        } else if (trimmedLine.startsWith("[") && trimmedLine.endsWith("]")) {
          inDependencies = false;
          inDevDependencies = false;
        } else if (inDependencies || inDevDependencies) {
          const match = trimmedLine.match(/^(\w+)\s*=\s*"([^"]+)"$/);
          if (match) {
            const [, name, version] = match;
            items.push({
              name,
              category: this.categorizeTechStack(name, "python"),
              importance: inDependencies ? "primary" : "supporting",
              version,
              confidence: 0.9,
            });
          }
        }
      }

      return items;
    } catch (error) {
      console.error("Failed to parse pyproject.toml:", error);
      return [];
    }
  }

  /**
   * 解析requirements.txt文件
   */
  parseRequirementsTxt(content: string): TechStackItem[] {
    try {
      const items: TechStackItem[] = [];
      const lines = content.split("\n");

      for (const line of lines) {
        const trimmedLine = line.trim();
        if (trimmedLine && !trimmedLine.startsWith("#")) {
          const match = trimmedLine.match(
            /^([a-zA-Z0-9_-]+)(?:==|>=|<=|~=)?([0-9.]+)?/
          );
          if (match) {
            const [, name, version] = match;
            items.push({
              name,
              category: this.categorizeTechStack(name, "python"),
              importance: "primary",
              version: version || undefined,
              confidence: 0.9,
            });
          }
        }
      }

      return items;
    } catch (error) {
      console.error("Failed to parse requirements.txt:", error);
      return [];
    }
  }

  /**
   * 解析Cargo.toml文件
   */
  parseCargoToml(content: string): TechStackItem[] {
    try {
      const items: TechStackItem[] = [];

      // 简单的TOML解析（简化版本）
      const lines = content.split("\n");
      let inDependencies = false;

      for (const line of lines) {
        const trimmedLine = line.trim();

        if (trimmedLine === "[dependencies]") {
          inDependencies = true;
        } else if (trimmedLine.startsWith("[") && trimmedLine.endsWith("]")) {
          inDependencies = false;
        } else if (inDependencies) {
          const match = trimmedLine.match(/^(\w+)\s*=\s*"([^"]+)"$/);
          if (match) {
            const [, name, version] = match;
            items.push({
              name,
              category: this.categorizeTechStack(name, "rust"),
              importance: "primary",
              version,
              confidence: 0.9,
            });
          }
        }
      }

      return items;
    } catch (error) {
      console.error("Failed to parse Cargo.toml:", error);
      return [];
    }
  }

  /**
   * 解析go.mod文件
   */
  parseGoMod(content: string): TechStackItem[] {
    try {
      const items: TechStackItem[] = [];
      const lines = content.split("\n");

      for (const line of lines) {
        const trimmedLine = line.trim();
        if (trimmedLine.startsWith("require ")) {
          const match = trimmedLine.match(/require\s+([^\s]+)\s+([^\s]+)/);
          if (match) {
            const [, name, version] = match;
            items.push({
              name,
              category: this.categorizeTechStack(name, "go"),
              importance: "primary",
              version,
              confidence: 0.9,
            });
          }
        }
      }

      return items;
    } catch (error) {
      console.error("Failed to parse go.mod:", error);
      return [];
    }
  }

  /**
   * 解析composer.json文件
   */
  parseComposerJson(content: string): TechStackItem[] {
    try {
      const composerJson = JSON.parse(content);
      const items: TechStackItem[] = [];

      // 解析依赖项
      if (composerJson.require) {
        Object.entries(composerJson.require).forEach(([name, version]) => {
          items.push({
            name,
            category: this.categorizeTechStack(name, "php"),
            importance: "primary",
            version: version as string,
            confidence: 0.9,
          });
        });
      }

      // 解析开发依赖项
      if (composerJson["require-dev"]) {
        Object.entries(composerJson["require-dev"]).forEach(
          ([name, version]) => {
            items.push({
              name,
              category: this.categorizeTechStack(name, "php"),
              importance: "supporting",
              version: version as string,
              confidence: 0.9,
            });
          }
        );
      }

      return items;
    } catch (error) {
      console.error("Failed to parse composer.json:", error);
      return [];
    }
  }

  /**
   * 解析pom.xml文件
   */
  parsePomXml(content: string): TechStackItem[] {
    try {
      const items: TechStackItem[] = [];

      // 简单的XML解析（简化版本）
      const dependencyMatches = content.match(
        /<dependency>[\s\S]*?<\/dependency>/g
      );

      if (dependencyMatches) {
        for (const dependency of dependencyMatches) {
          const groupIdMatch = dependency.match(/<groupId>([^<]+)<\/groupId>/);
          const artifactIdMatch = dependency.match(
            /<artifactId>([^<]+)<\/artifactId>/
          );
          const versionMatch = dependency.match(/<version>([^<]+)<\/version>/);

          if (groupIdMatch && artifactIdMatch) {
            const groupId = groupIdMatch[1];
            const artifactId = artifactIdMatch[1];
            const version = versionMatch ? versionMatch[1] : undefined;

            items.push({
              name: `${groupId}:${artifactId}`,
              category: this.categorizeTechStack(artifactId, "java"),
              importance: "primary",
              version,
              confidence: 0.9,
            });
          }
        }
      }

      return items;
    } catch (error) {
      console.error("Failed to parse pom.xml:", error);
      return [];
    }
  }

  /**
   * 解析build.gradle文件
   */
  parseBuildGradle(content: string): TechStackItem[] {
    try {
      const items: TechStackItem[] = [];

      // 简单的Gradle解析（简化版本）
      const dependencyMatches = content.match(
        /implementation\s+['"]([^'"]+)['"]/g
      );

      if (dependencyMatches) {
        for (const dependency of dependencyMatches) {
          const match = dependency.match(/implementation\s+['"]([^'"]+)['"]/);
          if (match) {
            const dependencyString = match[1];
            const parts = dependencyString.split(":");
            if (parts.length >= 2) {
              const groupId = parts[0];
              const artifactId = parts[1];
              const version = parts.length > 2 ? parts[2] : undefined;

              items.push({
                name: `${groupId}:${artifactId}`,
                category: this.categorizeTechStack(artifactId, "java"),
                importance: "primary",
                version,
                confidence: 0.9,
              });
            }
          }
        }
      }

      return items;
    } catch (error) {
      console.error("Failed to parse build.gradle:", error);
      return [];
    }
  }

  /**
   * 解析Gemfile文件
   */
  parseGemfile(content: string): TechStackItem[] {
    try {
      const items: TechStackItem[] = [];
      const lines = content.split("\n");

      for (const line of lines) {
        const trimmedLine = line.trim();
        if (trimmedLine.startsWith("gem ")) {
          const match = trimmedLine.match(
            /gem\s+['"]([^'"]+)['"](?:\s*,\s*['"]([^'"]+)['"])?/
          );
          if (match) {
            const [, name, version] = match;
            items.push({
              name,
              category: this.categorizeTechStack(name, "ruby"),
              importance: "primary",
              version: version || undefined,
              confidence: 0.9,
            });
          }
        }
      }

      return items;
    } catch (error) {
      console.error("Failed to parse Gemfile:", error);
      return [];
    }
  }

  /**
   * 解析pubspec.yaml文件
   */
  parsePubspecYaml(content: string): TechStackItem[] {
    try {
      const items: TechStackItem[] = [];

      // 简单的YAML解析（简化版本）
      const lines = content.split("\n");
      let inDependencies = false;
      let inDevDependencies = false;

      for (const line of lines) {
        const trimmedLine = line.trim();

        if (trimmedLine === "dependencies:") {
          inDependencies = true;
          inDevDependencies = false;
        } else if (trimmedLine === "dev_dependencies:") {
          inDependencies = false;
          inDevDependencies = true;
        } else if (
          trimmedLine &&
          !trimmedLine.startsWith(" ") &&
          !trimmedLine.startsWith("\t")
        ) {
          inDependencies = false;
          inDevDependencies = false;
        } else if (
          (inDependencies || inDevDependencies) &&
          trimmedLine.includes(":")
        ) {
          const match = trimmedLine.match(/^\s*([a-zA-Z0-9_-]+):\s*(.+)$/);
          if (match) {
            const [, name, version] = match;
            items.push({
              name,
              category: this.categorizeTechStack(name, "dart"),
              importance: inDependencies ? "primary" : "supporting",
              version: version.trim(),
              confidence: 0.9,
            });
          }
        }
      }

      return items;
    } catch (error) {
      console.error("Failed to parse pubspec.yaml:", error);
      return [];
    }
  }

  /**
   * 解析mix.exs文件
   */
  parseMixExs(content: string): TechStackItem[] {
    try {
      const items: TechStackItem[] = [];

      // 简单的Elixir解析（简化版本）
      const dependencyMatches = content.match(/defp deps do[\s\S]*?end/g);

      if (dependencyMatches) {
        const depsContent = dependencyMatches[0];
        const depMatches = depsContent.match(/{:([^,]+)(?:,\s*"([^"]+)")?}/g);

        if (depMatches) {
          for (const dep of depMatches) {
            const match = dep.match(/{:([^,]+)(?:,\s*"([^"]+)")?}/);
            if (match) {
              const [, name, version] = match;
              items.push({
                name,
                category: this.categorizeTechStack(name, "elixir"),
                importance: "primary",
                version: version || undefined,
                confidence: 0.9,
              });
            }
          }
        }
      }

      return items;
    } catch (error) {
      console.error("Failed to parse mix.exs:", error);
      return [];
    }
  }

  /**
   * 解析project.clj文件
   */
  parseProjectClj(content: string): TechStackItem[] {
    try {
      const items: TechStackItem[] = [];

      // 简单的Clojure解析（简化版本）
      const dependencyMatches = content.match(/\[([^\]]+)\s+"([^"]+)"\]/g);

      if (dependencyMatches) {
        for (const dependency of dependencyMatches) {
          const match = dependency.match(/\[([^\]]+)\s+"([^"]+)"\]/);
          if (match) {
            const [, name, version] = match;
            items.push({
              name,
              category: this.categorizeTechStack(name, "clojure"),
              importance: "primary",
              version,
              confidence: 0.9,
            });
          }
        }
      }

      return items;
    } catch (error) {
      console.error("Failed to parse project.clj:", error);
      return [];
    }
  }

  /**
   * 解析stack.yaml文件
   */
  parseStackYaml(content: string): TechStackItem[] {
    try {
      const items: TechStackItem[] = [];

      // 简单的YAML解析（简化版本）
      const lines = content.split("\n");
      let inDependencies = false;

      for (const line of lines) {
        const trimmedLine = line.trim();

        if (trimmedLine === "dependencies:") {
          inDependencies = true;
        } else if (
          trimmedLine &&
          !trimmedLine.startsWith(" ") &&
          !trimmedLine.startsWith("\t")
        ) {
          inDependencies = false;
        } else if (inDependencies && trimmedLine.includes(":")) {
          const match = trimmedLine.match(/^\s*([a-zA-Z0-9_-]+):\s*(.+)$/);
          if (match) {
            const [, name, version] = match;
            items.push({
              name,
              category: this.categorizeTechStack(name, "haskell"),
              importance: "primary",
              version: version.trim(),
              confidence: 0.9,
            });
          }
        }
      }

      return items;
    } catch (error) {
      console.error("Failed to parse stack.yaml:", error);
      return [];
    }
  }

  /**
   * 解析deno.json文件
   */
  parseDenoJson(content: string): TechStackItem[] {
    try {
      const denoJson = JSON.parse(content);
      const items: TechStackItem[] = [];

      // 解析导入映射
      if (denoJson.imports) {
        Object.entries(denoJson.imports).forEach(([name, url]) => {
          items.push({
            name,
            category: this.categorizeTechStack(name, "typescript"),
            importance: "primary",
            version: url as string,
            confidence: 0.9,
          });
        });
      }

      return items;
    } catch (error) {
      console.error("Failed to parse deno.json:", error);
      return [];
    }
  }

  /**
   * 解析bun.lockb文件（简化版本）
   */
  parseBunLockb(content: string): TechStackItem[] {
    try {
      const items: TechStackItem[] = [];

      // 由于bun.lockb是二进制格式，这里提供一个简化的解析
      // 实际项目中可能需要使用专门的解析库

      // 尝试从内容中提取包名（简化版本）
      const packageMatches = content.match(/[a-zA-Z0-9_-]+@[0-9.]+/g);

      if (packageMatches) {
        for (const packageMatch of packageMatches) {
          const match = packageMatch.match(/([a-zA-Z0-9_-]+)@([0-9.]+)/);
          if (match) {
            const [, name, version] = match;
            items.push({
              name,
              category: this.categorizeTechStack(name, "typescript"),
              importance: "primary",
              version,
              confidence: 0.9,
            });
          }
        }
      }

      return items;
    } catch (error) {
      console.error("Failed to parse bun.lockb:", error);
      return [];
    }
  }

  // ==================== 辅助方法 ====================

  private createTechStackItem(
    name: string,
    version: string,
    source: string
  ): TechStackItem | null {
    const ignoredPackages = [
      "@types/",
      "eslint",
      "prettier",
      "jest",
      "webpack",
    ];
    if (ignoredPackages.some((ignored) => name.includes(ignored))) {
      return null;
    }

    const language = this.detectLanguageFromSource(source);

    return {
      name,
      category: this.categorizeTechStack(name, language),
      importance: this.assessImportance(name, language),
      confidence: 0.8,
      version: version?.replace(/[^0-9.]/g, ""),
    };
  }

  private extractFrameworkFromScripts(scripts: string): TechStackItem[] {
    const items: TechStackItem[] = [];

    const frameworkPatterns = [
      {
        pattern: /react/i,
        name: "React",
        category: "web_framework" as TechStackCategory,
      },
      {
        pattern: /vue/i,
        name: "Vue.js",
        category: "web_framework" as TechStackCategory,
      },
      {
        pattern: /angular/i,
        name: "Angular",
        category: "web_framework" as TechStackCategory,
      },
      {
        pattern: /next/i,
        name: "Next.js",
        category: "web_framework" as TechStackCategory,
      },
      {
        pattern: /nuxt/i,
        name: "Nuxt.js",
        category: "web_framework" as TechStackCategory,
      },
      {
        pattern: /svelte/i,
        name: "Svelte",
        category: "web_framework" as TechStackCategory,
      },
    ];

    frameworkPatterns.forEach(({ pattern, name, category }) => {
      if (pattern.test(scripts)) {
        items.push({
          name,
          category,
          importance: "primary",
          confidence: 0.7,
        });
      }
    });

    return items;
  }

  private detectLanguageFromSource(source: string): string {
    const languageMap: Record<string, string> = {
      "package.json": "javascript",
      "Cargo.toml": "rust",
      "requirements.txt": "python",
      "pyproject.toml": "python",
      Pipfile: "python",
      "go.mod": "go",
      "composer.json": "php",
      "pom.xml": "java",
      "build.gradle": "java",
      Gemfile: "ruby",
      "pubspec.yaml": "dart",
      "mix.exs": "elixir",
      "project.clj": "clojure",
      "stack.yaml": "haskell",
      "deno.json": "typescript",
    };

    return languageMap[source] || "unknown";
  }

  private categorizeTechStack(
    name: string,
    language: string
  ): TechStackCategory {
    const webFrameworks = [
      "react",
      "vue",
      "angular",
      "svelte",
      "next",
      "nuxt",
      "express",
      "fastapi",
      "django",
      "flask",
      "rails",
      "laravel",
    ];
    if (webFrameworks.some((fw) => name.toLowerCase().includes(fw))) {
      return "web_framework";
    }

    const mobileFrameworks = ["flutter", "react-native", "ionic", "cordova"];
    if (mobileFrameworks.some((fw) => name.toLowerCase().includes(fw))) {
      return "mobile_framework";
    }

    const databases = [
      "mysql",
      "postgres",
      "mongodb",
      "redis",
      "sqlite",
      "prisma",
      "sequelize",
      "mongoose",
    ];
    if (databases.some((db) => name.toLowerCase().includes(db))) {
      return "database";
    }

    const testFrameworks = [
      "jest",
      "mocha",
      "chai",
      "cypress",
      "selenium",
      "pytest",
      "junit",
    ];
    if (testFrameworks.some((test) => name.toLowerCase().includes(test))) {
      return "testing_framework";
    }

    const uiLibraries = ["bootstrap", "tailwind", "material", "antd", "chakra"];
    if (uiLibraries.some((ui) => name.toLowerCase().includes(ui))) {
      return "ui_library";
    }

    const buildTools = [
      "webpack",
      "vite",
      "rollup",
      "parcel",
      "babel",
      "typescript",
    ];
    if (buildTools.some((tool) => name.toLowerCase().includes(tool))) {
      return "build_tool";
    }

    return "api_framework";
  }

  private assessImportance(
    name: string,
    language: string
  ): "primary" | "secondary" | "supporting" {
    const primaryTech = [
      "react",
      "vue",
      "angular",
      "django",
      "flask",
      "express",
      "rails",
      "laravel",
      "spring",
    ];
    if (primaryTech.some((tech) => name.toLowerCase().includes(tech))) {
      return "primary";
    }

    const secondaryTech = ["axios", "lodash", "moment", "jquery", "bootstrap"];
    if (secondaryTech.some((tech) => name.toLowerCase().includes(tech))) {
      return "secondary";
    }

    return "supporting";
  }
}
