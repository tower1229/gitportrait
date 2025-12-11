/**
 * 项目类型分析器
 * 基于多个数据源进行项目类型识别
 */

import type {
  TechStackFileType,
  ProjectType,
  ProjectTypeResult,
  ProcessedAnalysisData,
  ProcessedTechStackFile,
  ProcessedRepository,
  LanguageDistribution,
} from '@/types';

export class ProjectTypeAnalyzer {
  /**
   * 分析项目类型
   */
  analyzeProjectType(data: ProcessedAnalysisData): ProjectTypeResult {
    try {
      const hints = this.collectProjectTypeHints(data);
      return this.fuseProjectTypeHints(hints);
    } catch (error) {
      console.error("Project type analysis failed:", error);
      return this.getDefaultProjectTypeResult();
    }
  }

  private collectProjectTypeHints(data: ProcessedAnalysisData) {
    return {
      techStack: this.analyzeProjectTypeByTechStackFiles(data.techStackFiles),
      language: this.analyzeProjectTypeByLanguageStats(data.languageStats),
      topics: this.analyzeProjectTypeByTopics(data.topics),
      description: this.analyzeProjectTypeByDescriptions(data.repositoryData),
    };
  }

  private getDefaultProjectTypeResult(): ProjectTypeResult {
    return {
      primaryType: "experimental",
      secondaryTypes: [],
      confidence: 0,
      sources: {
        techStackFiles: 0,
        languageStats: 0,
        topics: 0,
        readme: 0,
        description: 0,
      },
    };
  }

  private analyzeProjectTypeByTechStackFiles(
    techStackFiles: ProcessedTechStackFile[]
  ): Map<ProjectType, number> {
    const hints = new Map<ProjectType, number>();

    techStackFiles.forEach((file) => {
      const fileHints = this.getProjectTypeHintsFromTechStackFile(file);
      fileHints.forEach((confidence, projectType) => {
        hints.set(projectType, (hints.get(projectType) || 0) + confidence);
      });
    });

    return hints;
  }

  private readonly techStackAnalyzers: Partial<
    Record<
      TechStackFileType,
      (file: ProcessedTechStackFile) => Map<ProjectType, number>
    >
  > = {
    "package.json": this.analyzePackageJsonForProjectType.bind(this),
    "Cargo.toml": this.analyzeCargoTomlForProjectType.bind(this),
    "requirements.txt": this.analyzePythonFileForProjectType.bind(this),
    "pyproject.toml": this.analyzePythonFileForProjectType.bind(this),
    Pipfile: this.analyzePythonFileForProjectType.bind(this),
    "go.mod": this.analyzeGoModForProjectType.bind(this),
    "pom.xml": this.analyzeJavaFileForProjectType.bind(this),
    "build.gradle": this.analyzeJavaFileForProjectType.bind(this),
    Gemfile: this.analyzeGemfileForProjectType.bind(this),
    "pubspec.yaml": this.analyzePubspecForProjectType.bind(this),
    "composer.json": this.analyzeComposerJsonForProjectType.bind(this),
  };

  private getProjectTypeHintsFromTechStackFile(
    file: ProcessedTechStackFile
  ): Map<ProjectType, number> {
    try {
      const analyzer = this.techStackAnalyzers[file.fileType];
      return analyzer ? analyzer(file) : new Map();
    } catch (error) {
      console.error(`Failed to analyze ${file.fileType}:`, error);
      return new Map();
    }
  }

  private analyzePubspecForProjectType(
    file: ProcessedTechStackFile
  ): Map<ProjectType, number> {
    const hints = new Map<ProjectType, number>();
    hints.set("mobile_application", 0.8);
    hints.set("web_application", 0.3);
    return hints;
  }

  private analyzeComposerJsonForProjectType(
    file: ProcessedTechStackFile
  ): Map<ProjectType, number> {
    const hints = new Map<ProjectType, number>();
    hints.set("web_application", 0.8);
    hints.set("api_service", 0.6);
    return hints;
  }

  private readonly packageJsonMapping = {
    web_application: {
      deps: ["react", "vue", "angular", "next", "nuxt", "gatsby"],
      confidence: 0.8,
    },
    mobile_application: { deps: ["react-native", "expo"], confidence: 0.9 },
    desktop_application: { deps: ["electron", "tauri"], confidence: 0.8 },
    cli_tool: { deps: ["commander", "yargs"], confidence: 0.7 },
    api_service: { deps: ["express", "koa", "fastify"], confidence: 0.8 },
  };

  private analyzePackageJsonForProjectType(
    file: ProcessedTechStackFile
  ): Map<ProjectType, number> {
    const hints = new Map<ProjectType, number>();

    try {
      const packageData = JSON.parse(file.content);
      const dependencies = {
        ...packageData.dependencies,
        ...packageData.devDependencies,
      };

      Object.entries(this.packageJsonMapping).forEach(
        ([projectType, config]) => {
          if (config.deps.some((dep) => dependencies[dep])) {
            hints.set(projectType as ProjectType, config.confidence);
          }
        }
      );

      if (packageData.bin) {
        hints.set("cli_tool", 0.7);
      }

      if (packageData.main && !packageData.scripts?.start) {
        hints.set("library_framework", 0.6);
      }
    } catch (error) {
      console.error("Failed to parse package.json:", error);
    }

    return hints;
  }

  private analyzeCargoTomlForProjectType(
    file: ProcessedTechStackFile
  ): Map<ProjectType, number> {
    const hints = new Map<ProjectType, number>();

    try {
      const content = file.content;

      if (
        content.includes("actix-web") ||
        content.includes("warp") ||
        content.includes("rocket")
      ) {
        hints.set("api_service", 0.8);
      }

      if (
        content.includes("tauri") ||
        content.includes("egui") ||
        content.includes("iced")
      ) {
        hints.set("desktop_application", 0.8);
      }

      if (content.includes("clap") || content.includes("structopt")) {
        hints.set("cli_tool", 0.7);
      }

      if (
        content.includes("solana") ||
        content.includes("substrate") ||
        content.includes("ethers")
      ) {
        hints.set("blockchain", 0.8);
      }

      if (content.includes("bevy") || content.includes("amethyst")) {
        hints.set("game_development", 0.8);
      }

      if (hints.size === 0) {
        hints.set("library_framework", 0.5);
      }
    } catch (error) {
      console.error("Failed to parse Cargo.toml:", error);
    }

    return hints;
  }

  private analyzePythonFileForProjectType(
    file: ProcessedTechStackFile
  ): Map<ProjectType, number> {
    const hints = new Map<ProjectType, number>();

    try {
      const content = file.content;

      if (
        content.includes("django") ||
        content.includes("flask") ||
        content.includes("fastapi")
      ) {
        hints.set("web_application", 0.8);
      }

      if (
        content.includes("pandas") ||
        content.includes("numpy") ||
        content.includes("matplotlib")
      ) {
        hints.set("data_science", 0.8);
      }

      if (
        content.includes("tensorflow") ||
        content.includes("pytorch") ||
        content.includes("scikit-learn")
      ) {
        hints.set("machine_learning", 0.9);
      }

      if (content.includes("click") || content.includes("argparse")) {
        hints.set("cli_tool", 0.6);
      }

      if (content.includes("fastapi") || content.includes("flask-restful")) {
        hints.set("api_service", 0.7);
      }
    } catch (error) {
      console.error("Failed to parse Python file:", error);
    }

    return hints;
  }

  private analyzeGoModForProjectType(
    file: ProcessedTechStackFile
  ): Map<ProjectType, number> {
    const hints = new Map<ProjectType, number>();

    try {
      const content = file.content;

      if (
        content.includes("gin-gonic") ||
        content.includes("echo") ||
        content.includes("fiber")
      ) {
        hints.set("web_application", 0.8);
      }

      if (content.includes("grpc") || content.includes("protobuf")) {
        hints.set("api_service", 0.8);
      }

      if (content.includes("cobra") || content.includes("cli")) {
        hints.set("cli_tool", 0.7);
      }

      if (content.includes("kubernetes") || content.includes("docker")) {
        hints.set("devops_infrastructure", 0.7);
      }
    } catch (error) {
      console.error("Failed to parse go.mod:", error);
    }

    return hints;
  }

  private analyzeJavaFileForProjectType(
    file: ProcessedTechStackFile
  ): Map<ProjectType, number> {
    const hints = new Map<ProjectType, number>();

    try {
      const content = file.content;

      if (content.includes("spring-boot") || content.includes("spring-web")) {
        hints.set("web_application", 0.8);
      }

      if (
        content.includes("spring-boot-starter-web") ||
        content.includes("jersey")
      ) {
        hints.set("api_service", 0.8);
      }

      if (content.includes("javafx") || content.includes("swing")) {
        hints.set("desktop_application", 0.7);
      }

      if (content.includes("android") || content.includes("androidx")) {
        hints.set("mobile_application", 0.9);
      }
    } catch (error) {
      console.error("Failed to parse Java file:", error);
    }

    return hints;
  }

  private analyzeGemfileForProjectType(
    file: ProcessedTechStackFile
  ): Map<ProjectType, number> {
    const hints = new Map<ProjectType, number>();

    try {
      const content = file.content;

      if (content.includes("rails") || content.includes("sinatra")) {
        hints.set("web_application", 0.8);
      }

      if (content.includes("grape") || content.includes("rails-api")) {
        hints.set("api_service", 0.7);
      }
    } catch (error) {
      console.error("Failed to parse Gemfile:", error);
    }

    return hints;
  }

  private analyzeProjectTypeByLanguageStats(
    languageStats: LanguageDistribution
  ): Map<ProjectType, number> {
    const hints = new Map<ProjectType, number>();

    const languages = Object.keys(languageStats);
    const totalLanguages = languages.length;

    if (totalLanguages === 1) {
      const language = languages[0];
      const languageHints = this.getProjectTypeHintsFromLanguage(language);
      languageHints.forEach((confidence, type) => {
        hints.set(type, confidence * 0.8);
      });
    } else {
      languages.forEach((language) => {
        const percentage = languageStats[language];
        const languageHints = this.getProjectTypeHintsFromLanguage(language);
        languageHints.forEach((confidence, type) => {
          hints.set(type, (hints.get(type) || 0) + confidence * percentage);
        });
      });
    }

    return hints;
  }

  private readonly languageTypeMapping: Record<
    string,
    Array<[ProjectType, number]>
  > = {
    javascript: [
      ["web_application", 0.6],
      ["api_service", 0.4],
      ["cli_tool", 0.3],
    ],
    typescript: [
      ["web_application", 0.6],
      ["api_service", 0.4],
      ["cli_tool", 0.3],
    ],
    python: [
      ["data_science", 0.5],
      ["machine_learning", 0.4],
      ["web_application", 0.4],
      ["api_service", 0.3],
    ],
    rust: [
      ["cli_tool", 0.6],
      ["library_framework", 0.5],
      ["api_service", 0.4],
    ],
    go: [
      ["api_service", 0.7],
      ["cli_tool", 0.5],
      ["devops_infrastructure", 0.4],
    ],
    java: [
      ["web_application", 0.5],
      ["api_service", 0.5],
      ["mobile_application", 0.4],
      ["desktop_application", 0.3],
    ],
    kotlin: [
      ["web_application", 0.5],
      ["api_service", 0.5],
      ["mobile_application", 0.4],
      ["desktop_application", 0.3],
    ],
    swift: [
      ["mobile_application", 0.9],
      ["desktop_application", 0.2],
    ],
    dart: [
      ["mobile_application", 0.8],
      ["web_application", 0.3],
    ],
    c: [
      ["library_framework", 0.6],
      ["desktop_application", 0.5],
      ["iot_embedded", 0.4],
    ],
    "c++": [
      ["library_framework", 0.6],
      ["desktop_application", 0.5],
      ["iot_embedded", 0.4],
    ],
    "c#": [
      ["desktop_application", 0.6],
      ["web_application", 0.5],
      ["game_development", 0.4],
    ],
    php: [
      ["web_application", 0.8],
      ["api_service", 0.4],
    ],
    ruby: [
      ["web_application", 0.7],
      ["api_service", 0.4],
    ],
    r: [["data_science", 0.9]],
    matlab: [
      ["data_science", 0.8],
      ["machine_learning", 0.6],
    ],
    solidity: [["blockchain", 0.9]],
    html: [["web_application", 0.5]],
    css: [["web_application", 0.5]],
  };

  private getProjectTypeHintsFromLanguage(
    language: string
  ): Map<ProjectType, number> {
    const hints = new Map<ProjectType, number>();
    const mappings = this.languageTypeMapping[language.toLowerCase()];

    if (mappings) {
      mappings.forEach(([type, confidence]) => {
        hints.set(type, confidence);
      });
    } else {
      hints.set("experimental", 0.3);
    }

    return hints;
  }

  private analyzeProjectTypeByTopics(
    topics: string[]
  ): Map<ProjectType, number> {
    const hints = new Map<ProjectType, number>();

    topics.forEach((topic) => {
      const topicHints = this.getProjectTypeHintsFromTopic(topic.toLowerCase());
      topicHints.forEach((confidence, type) => {
        hints.set(type, (hints.get(type) || 0) + confidence);
      });
    });

    return hints;
  }

  private readonly topicTypeMapping: Record<
    ProjectType,
    { keywords: string[]; confidence: number }
  > = {
    web_application: {
      keywords: [
        "web",
        "webapp",
        "website",
        "frontend",
        "backend",
        "fullstack",
      ],
      confidence: 0.8,
    },
    mobile_application: {
      keywords: ["mobile", "android", "ios", "react-native", "flutter", "app"],
      confidence: 0.8,
    },
    desktop_application: {
      keywords: ["desktop", "gui", "electron", "tauri", "qt"],
      confidence: 0.8,
    },
    library_framework: {
      keywords: ["library", "framework", "sdk", "package", "npm", "crate"],
      confidence: 0.8,
    },
    cli_tool: {
      keywords: ["cli", "command-line", "terminal", "tool", "utility"],
      confidence: 0.8,
    },
    api_service: {
      keywords: ["api", "rest", "graphql", "microservice", "server", "backend"],
      confidence: 0.8,
    },
    data_science: {
      keywords: [
        "data-science",
        "analytics",
        "visualization",
        "jupyter",
        "notebook",
      ],
      confidence: 0.8,
    },
    machine_learning: {
      keywords: [
        "machine-learning",
        "ml",
        "ai",
        "deep-learning",
        "neural-network",
        "tensorflow",
        "pytorch",
      ],
      confidence: 0.8,
    },
    game_development: {
      keywords: ["game", "gaming", "unity", "unreal", "gamedev"],
      confidence: 0.8,
    },
    blockchain: {
      keywords: [
        "blockchain",
        "cryptocurrency",
        "bitcoin",
        "ethereum",
        "web3",
        "defi",
        "nft",
      ],
      confidence: 0.8,
    },
    iot_embedded: {
      keywords: ["iot", "embedded", "arduino", "raspberry-pi", "hardware"],
      confidence: 0.8,
    },
    devops_infrastructure: {
      keywords: [
        "devops",
        "docker",
        "kubernetes",
        "ci-cd",
        "deployment",
        "infrastructure",
      ],
      confidence: 0.8,
    },
    documentation: {
      keywords: ["documentation", "docs", "wiki", "readme", "tutorial"],
      confidence: 0.8,
    },
    educational: {
      keywords: [
        "education",
        "learning",
        "tutorial",
        "course",
        "example",
        "demo",
      ],
      confidence: 0.7,
    },
    experimental: {
      keywords: [
        "experimental",
        "prototype",
        "poc",
        "research",
        "test",
        "sandbox",
      ],
      confidence: 0.7,
    },
  };

  private getProjectTypeHintsFromTopic(
    topic: string
  ): Map<ProjectType, number> {
    const hints = new Map<ProjectType, number>();

    Object.entries(this.topicTypeMapping).forEach(([projectType, config]) => {
      if (config.keywords.includes(topic)) {
        hints.set(projectType as ProjectType, config.confidence);
      }
    });

    return hints;
  }

  private analyzeProjectTypeByDescriptions(
    repositories: ProcessedRepository[]
  ): Map<ProjectType, number> {
    const hints = new Map<ProjectType, number>();

    repositories.forEach((repo) => {
      if (repo.description) {
        const descriptionHints = this.getProjectTypeHintsFromDescription(
          repo.description.toLowerCase()
        );
        descriptionHints.forEach((confidence, type) => {
          hints.set(type, (hints.get(type) || 0) + confidence);
        });
      }
    });

    const totalRepos = repositories.length;
    if (totalRepos > 0) {
      hints.forEach((confidence, type) => {
        hints.set(type, confidence / totalRepos);
      });
    }

    return hints;
  }

  private readonly descriptionPatterns: Array<[RegExp, ProjectType, number]> = [
    [/web|website|webapp|frontend|backend|fullstack/i, "web_application", 0.6],
    [/mobile|android|ios|app/i, "mobile_application", 0.6],
    [/desktop|gui|application/i, "desktop_application", 0.6],
    [/library|framework|package|sdk/i, "library_framework", 0.6],
    [/cli|command|tool|utility/i, "cli_tool", 0.6],
    [/api|service|server|microservice/i, "api_service", 0.6],
    [/data|analytics|visualization|analysis/i, "data_science", 0.6],
    [/machine learning|ml|ai|neural|deep learning/i, "machine_learning", 0.6],
    [/game|gaming/i, "game_development", 0.6],
    [/blockchain|crypto|bitcoin|ethereum|web3/i, "blockchain", 0.6],
    [/experiment|prototype|test|demo|example/i, "experimental", 0.5],
  ];

  private getProjectTypeHintsFromDescription(
    description: string
  ): Map<ProjectType, number> {
    const hints = new Map<ProjectType, number>();

    this.descriptionPatterns.forEach(([pattern, projectType, confidence]) => {
      if (pattern.test(description)) {
        hints.set(projectType, confidence);
      }
    });

    return hints;
  }

  private fuseProjectTypeHints(hints: {
    techStack: Map<ProjectType, number>;
    language: Map<ProjectType, number>;
    topics: Map<ProjectType, number>;
    description: Map<ProjectType, number>;
  }): ProjectTypeResult {
    const fusedHints = new Map<ProjectType, number>();
    const usedSources: string[] = [];

    const sources = [
      { name: "techStackFiles", hints: hints.techStack, weight: 0.5 },
      { name: "languageStats", hints: hints.language, weight: 0.2 },
      { name: "topics", hints: hints.topics, weight: 0.2 },
      { name: "description", hints: hints.description, weight: 0.1 },
    ];

    sources.forEach(({ name, hints: sourceHints, weight }) => {
      if (sourceHints.size > 0) {
        usedSources.push(name);
        sourceHints.forEach((confidence, type) => {
          fusedHints.set(
            type,
            (fusedHints.get(type) || 0) + confidence * weight
          );
        });
      }
    });

    const sortedTypes = Array.from(fusedHints.entries())
      .sort(([, a], [, b]) => b - a)
      .filter(([, confidence]) => confidence > 0.05);

    const primaryType =
      sortedTypes.length > 0 ? sortedTypes[0][0] : "experimental";
    const secondaryTypes = sortedTypes.slice(1, 2).map(([type]) => type);
    const confidence =
      sortedTypes.length > 0 ? Math.min(sortedTypes[0][1], 1.0) : 0;

    return {
      primaryType,
      secondaryTypes,
      confidence,
      sources: {
        techStackFiles: usedSources.includes("techStackFiles") ? 0.5 : 0,
        languageStats: usedSources.includes("languageStats") ? 0.2 : 0,
        topics: usedSources.includes("topics") ? 0.2 : 0,
        description: usedSources.includes("description") ? 0.1 : 0,
        readme: 0,
      },
    };
  }
}
