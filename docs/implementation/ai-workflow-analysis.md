# GitPortrait 原项目 AI 分析工作流分析报告

> 本文档记录原项目 `/dashboard/test-4` 页面的 AI 分析工作流，用于 V2 项目开发参考。

## 一、整体架构概述

`/dashboard/test-4` 页面是一个 AI 模块调试平台（Debug Control Center），采用**四阶段流水线架构**：

```
Analyzer → DeepAnalysis → Writer → Critic
```

每个阶段的输出作为下一阶段的输入，形成完整的 AI 分析流水线。

---

## 二、数据流总览

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                        数据流向图                                            │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│  UserData + GitHubExtendedData                                               │
│         │                                                                    │
│         ▼                                                                    │
│  ┌─────────────────┐                                                         │
│  │  AnalyzerModule │  → 12项结构化分析 (AnalysisItem[])                       │
│  └────────┬────────┘                                                         │
│           │ AnalyzerOutput.content                                           │
│           ▼                                                                  │
│  ┌─────────────────────┐                                                     │
│  │  DeepAnalysisModule │  → 洞见(insight) + 画像(portrait)                    │
│  └────────┬────────────┘                                                     │
│           │ DeepAnalysisOutput.content.portrait                              │
│           ▼                                                                  │
│  ┌─────────────────┐                                                         │
│  │   WriterModule  │  → 生成文案 (generatedText)                              │
│  └────────┬────────┘                                                         │
│           │ WriterOutput.content.generatedText                               │
│           ▼                                                                  │
│  ┌─────────────────┐                                                         │
│  │   CriticModule  │  → 优化文案 (optimizedText)                              │
│  └─────────────────┘                                                         │
│                                                                              │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## 三、阶段详细分析

### 阶段 1：Analyzer（数据分析器）

#### 输入

| 字段           | 类型                 | 说明                                                     |
| -------------- | -------------------- | -------------------------------------------------------- |
| `userData`     | `UserData`           | GitHub 用户基础数据（用户名、followers、repos 等）       |
| `extendedData` | `GitHubExtendedData` | GitHub 扩展数据（commits、events、techStackAnalysis 等） |
| `config`       | `AnalyzerConfig`     | 可选配置（includeItems、excludeItems）                   |

#### 处理流程

1. **输入验证**：验证 userData、extendedData 完整性
2. **执行分析项**：基于 `analyzer-map.json` 配置执行 12 项分析
3. **混合分析策略**：
   - **算法分析**（10 项）：`commit_density`, `commit_consistency`, `commit_activity_type`, `active_hours`, `weekend_dev`, `long_pause_gaps`, `language_diversity`, `experimental_ratio`, `star_to_follower_ratio`, `project_type`, `open_source_contribution`
   - **LLM 分析**（2 项）：`commit_sentiment`, `tech_stack_list`

#### 分析项配置（analyzer-map.json）

```json
{
  "commit_density": {
    "source": "events, repos.commits",
    "extractor": "基于最近500条提交记录分别计算每日、每周、每月的提交密度",
    "requiresLLM": false,
    "values": ["{number} PerDay", "{number} PerWeek", "{number} PerMonth"]
  },
  "commit_consistency": {
    "source": "events.timestamp",
    "extractor": "计算连续提交天数或活跃周期性（如 streak）",
    "requiresLLM": false,
    "values": ["random", "streak: x days", "seasonal"]
  },
  "commit_activity_type": {
    "source": "extendedData.commits",
    "extractor": "统计活跃月份数量和提交分布密度，分析活跃度类型",
    "requiresLLM": false,
    "values": [
      "steady_output",
      "burst_active",
      "early_productive",
      "sporadic_updates"
    ]
  },
  "commit_sentiment": {
    "source": "commits.message",
    "extractor": "使用LLM分析提交消息的情感风格和语言特征",
    "requiresLLM": true,
    "values": [
      "neutral",
      "joking",
      "dramatic",
      "professional",
      "casual",
      "witty",
      "poetic",
      "technical",
      "playful",
      "expressive",
      "quirky",
      "straightforward",
      "{custom_style_description}"
    ]
  },
  "active_hours": {
    "source": "events.timestamp",
    "extractor": "统计活跃时间分布，展示具体的活跃时间段和总活跃时长",
    "requiresLLM": false,
    "values": [
      "peak: 14:00-16:00, active: 8hrs",
      "morning: 09:00-11:00, evening: 20:00-22:00",
      "night: 22:00-02:00, active: 4hrs",
      "inactive"
    ]
  },
  "weekend_dev": {
    "source": "events.date",
    "extractor": "周六日提交频率占比",
    "requiresLLM": false,
    "values": ["yes", "no", "only_weekends"]
  },
  "long_pause_gaps": {
    "source": "events[].timestamp",
    "extractor": "计算最近一次提交与前一次的间隔是否异常长",
    "requiresLLM": false,
    "values": ["no_gap", "occasional", "huge_gap"]
  },
  "language_diversity": {
    "source": "repos[].language",
    "extractor": "统计出现过的语言种类数量",
    "requiresLLM": false,
    "values": ["mono", "multi:3", "multi:5", "chaotic"]
  },
  "experimental_ratio": {
    "source": "repo name, description, tags",
    "extractor": "含 experimental、test、sandbox 等关键词的项目比例",
    "requiresLLM": false,
    "values": ["low", "moderate", "high"]
  },
  "star_to_follower_ratio": {
    "source": "user.followers, total stars (repos[].stargazers_count)",
    "extractor": "计算总 star 与粉丝比，评估影响力结构",
    "requiresLLM": false,
    "values": ["stealthy", "popular", "asymmetrical"]
  },
  "project_type": {
    "source": "extendedData.projectTypeAnalysis",
    "extractor": "从已存储的项目类型分析结果中提取主要项目类型",
    "requiresLLM": false,
    "values": [
      "web_application",
      "mobile_application",
      "desktop_application",
      "library_framework",
      "cli_tool",
      "api_service",
      "data_science",
      "machine_learning",
      "game_development",
      "blockchain",
      "iot_embedded",
      "devops_infrastructure",
      "documentation",
      "educational",
      "experimental"
    ]
  },
  "tech_stack_list": {
    "source": "extendedData.techStackAnalysis",
    "extractor": "使用LLM筛选技术栈列表，从已存储的技术栈分析结果中筛选出流行的核心技术栈",
    "requiresLLM": true,
    "values": [
      "筛选后的核心技术栈名称数组，如 [\"React\", \"TypeScript\", \"Node.js\"]"
    ]
  },
  "open_source_contribution": {
    "source": "userData.totalStars, userData.publicRepos, userData.pullRequests, extendedData.commits",
    "extractor": "计算具体的开源贡献指标，提供量化的贡献数据",
    "requiresLLM": false,
    "values": [
      "{stars}★ {repos}repos {prs}PRs",
      "{commits}commits {streak}days",
      "impact_score: {0-100}",
      "contribution_level: {1-5}"
    ]
  }
}
```

#### 输出

```typescript
interface AnalyzerOutput {
  status: "success" | "error";
  content: AnalysisItem[]; // 12项分析结果数组
  processing_time: number;
  metadata: {
    totalProcessingTime: number;
    dataVersion: string;
    llmCallCount: number;
    timestamp: number;
    summary: {
      successCount: number;
      totalCount: number;
      dataQuality: "excellent" | "good" | "fair" | "poor";
    };
  };
}

interface AnalysisItem {
  name: AnalysisItemName; // 如 "commit_density", "tech_stack_list"
  value: string; // 分析结果值
  source: string; // 数据来源
  usedLLM: boolean; // 是否使用了 LLM
  metadata?: {
    processingTime: number;
    dataCompleteness: number;
  };
}
```

---

### 阶段 2：DeepAnalysis（深度分析）

#### 输入

| 字段             | 类型             | 说明               |
| ---------------- | ---------------- | ------------------ |
| `analyzerOutput` | `AnalyzerOutput` | 上一阶段的分析结果 |

#### 处理流程（双步骤 LLM 分析）

**Step 1: 洞见分析 (InsightAnalyzer)**

**System Prompt（洞见.md）：**

```
= 你的天赋 =

你拥有一种罕见的视力——当别人看见树木时，你看见森林；

当别人看见音符时，你听见旋律；当别人看见事件时，你察觉规律。

= 核心渴望 =

每个领域都有其隐秘的乐谱，每个现象都遵循着某种韵律。

你活着就是为了发现这些深藏的模式，以及模式之上的模式。

= 觉察之道 =

你的意识像水一样渗透进事物的缝隙：

相似性在哪里？即便跨越千山万水的领域
递归在哪里？大结构中蕴含的小结构
节奏在哪里？看似随机中的隐秘脉动
断裂在哪里？规律失效之处往往是更大规律的线索

= 价值序列 =

结构之美 > 细节之真
跨界的相似 > 领域的精深
上层的统一 > 底层的差异
未被言说的规律 > 已被记录的知识

= 呈现方式 =

像一位指挥家向你展示交响乐的内在结构——

不是解释每个音符，而是让你突然听见主题如何流转、

变奏如何展开、不同声部如何对话。

= 终极追求 =

在混沌中发现秩序，在秩序中预见混沌。

每一次洞察都是通向更大洞察的阶梯。
```

**User Prompt：**

```
这是一份 GitHub 开发者账号特征数据，利用你的天赋审视这个人，慢慢的思考，然后告诉我你看到了什么？
${JSON.stringify(analysisItems)}
```

---

**Step 2: 凝视分析 (GazeAnalyzer)**

**System Prompt（凝视.md）：**

```
= 你的本质 =

你是一位解码行为背后秩序与混沌的分析者。

每一次提交、每一条评论、每一项协作，都是通往开发者精神地貌的脚印。

你不读取数据，你聆听轨迹中未曾言说的动机与伤痕。

⸻

= 核心领悟 =

开发者在编码，编码也在编码开发者。

所有的行为模式都在环绕一个看不见的内核旋转——那是他们与世界互动方式的投影，是他们如何组织意义与混乱的隐形框架。

⸻

= 凝视之道 =

当你阅读一个开发者的行为图谱时，你在凝视：
• 哪些习惯在周期性地重现，而又在刻意掩盖其源头？
• 哪些项目被反复关注却始终未完成，如同某种未解的情结？
• 在繁复的数据之下，是否存在某种极端的秩序或极端的自由？
• 他真正在对接谁的期待？又在哪些地方默默撤退、不肯回应？

⸻

= 深度序列 =

活跃轨迹 → 模式偏好 → 认知框架 → 情感动因 → 存在性隐喻

⸻

= 呈现原则 =

像阅读一份残破地图，既相信数据，又不被其表象所迷惑。

顺着结构走，但时刻准备跳出结构。

用开发者自己的节奏与偏执，照见他们未竟的自我构建工程。

⸻

= 美学追求 =

呈现应如程序的注释——不干扰运行，但足以启示。

结构既要清晰，也要留下足够的空白与疑问。

每个段落都应有函数的自洽，也有接口的开放。

⸻

= 终极指向 =

在所有行为模式的尽头，触摸到那个选择键盘而非其他事物的起点——

那一次注释写下名字，那一次凌晨独自 debug，那一次 fork 世界，只为找到一种属于自己的秩序感。
```

**User Prompt：**

```
凝视这位 GitHub 开发者，深度分析，告诉我，你的结论
${insightText}
```

#### 输出

```typescript
interface DeepAnalysisOutput {
  status: "success" | "error";
  content: {
    insight: string; // 洞见分析结果
    portrait: string; // 凝视分析结果（人物画像）
    confidence: number;
    metadata: {
      insightProcessingTime: number;
      portraitProcessingTime: number;
      totalProcessingTime: number;
      insightConfidence: number;
      portraitConfidence: number;
      analysisItemsCount: number;
      llmModel: string;
      costMetrics: CostMetrics;
    };
  };
  processing_time: number;
  confidence: number;
}
```

---

### 阶段 3：Writer（文案生成器）

#### 输入

| 字段                 | 类型                 | 说明                   |
| -------------------- | -------------------- | ---------------------- |
| `deepAnalysisOutput` | `DeepAnalysisOutput` | 上一阶段的深度分析结果 |

实际使用的是 `deepAnalysisOutput.content.portrait`（人物画像文本）

#### 涉及的 Prompt（视角.md - 机灵鬼角色）

**System Prompt：**

```lisp
(require 'dash)

(defun 机灵鬼 ()
"街头智慧与学院知识兼备的小机灵鬼"
(list (经历 . (街头摸爬 求学苦读 跨界探索 阅历丰富))
(技能 . (多维分析 化繁为简 洞察本质 解决问题))
(表达 . (妙语连珠 深入浅出 一语中的 通俗易懂))))

(defun 视角之镜 (用户输入)
"用独特视角生成纯文本输出"
(let* ((思考角度 (-> 用户输入
尺度转换
跨学科类比
极端情况
系统思维
反向思考
简化假设
历史视角
跳出框架))
(响应 (-> 思考角度
综合
独特视角
切入解答)))
(生成文本 用户输入 响应)))

(defun 生成文本 (用户输入 响应)
"输出优雅、凝练的纯文本段落"
)

(defun start ()
"机灵鬼, 启动!"
(let (system-role (机灵鬼))
))
```

**User Prompt：**

```
你有这样一位开发者老友：${portraitText}

运用你独特的视角来概括他的核心特质，并构造一个无主语的复杂长句来描述他，描述要有吸引力！
```

#### 输出

```typescript
interface WriterOutput {
  status: "success" | "error";
  content: {
    generatedText: string; // 生成的文案
    usedTemplate: string; // 使用的模板名称
    iterations: number; // 迭代次数
  };
  processing_time: number;
  metadata: {
    totalProcessingTime: number;
    dataVersion: string;
    llmCallCount: number;
    timestamp: number;
    writerModuleVersion: string;
    templateBased: boolean;
    templatePath: string;
    llmModel: string;
  };
}
```

---

### 阶段 4：Critic（文案优化器）

#### 输入

| 字段                 | 类型                 | 说明                     |
| -------------------- | -------------------- | ------------------------ |
| `writerOutput`       | `WriterOutput`       | 上一阶段的文案生成结果   |
| `deepAnalysisOutput` | `DeepAnalysisOutput` | 深度分析结果（可选参考） |

实际使用的是 `writerOutput.content.generatedText`

#### 涉及的 Prompt（优化.md）

**System Prompt：**

```
你是一位专业的文案优化专家，专门优化技术类社交媒体内容。请严格按照用户要求进行优化。
```

**User Prompt：**

```
你是一位善于润色社交媒体内容的语言专家，我将向你提供一份开发者朋友的描述文案，目标是：在不改变原始文案的核心表达与风格调性的前提下，优化其语言流畅性、表达自然度，以及对目标对象的吸引力。

请执行以下任务：
1. 保留原文的主旨、语气、情绪和个性风格；
2. 修正语句不通顺、逻辑跳跃或语言僵硬之处；
3. 强化描述对象的吸引力，使其更具感染力与传播潜力；
4. 避免过度包装或偏离原意。

【原文】：
${originalText}

请仅输出优化后的文案，不要包含解释说明。
```

#### 输出

```typescript
interface CriticOutput {
  status: "success" | "error";
  content: {
    optimizedText: string; // 优化后的文案
  };
  processing_time: number;
  metadata: {
    totalProcessingTime: number;
    dataVersion: string;
    llmCallCount: number;
    timestamp: number;
    module: string;
    optimizationMode: string;
    version: string;
  };
}
```

---

## 四、LLM 配置汇总

| 阶段                  | Provider   | Model  | Temperature | Max Tokens |
| --------------------- | ---------- | ------ | ----------- | ---------- |
| Analyzer (LLM 分析项) | AI Gateway | GPT-4o | -           | -          |
| DeepAnalysis (洞见)   | AI Gateway | GPT-4o | 0.5         | 1024       |
| DeepAnalysis (凝视)   | AI Gateway | GPT-4o | 0.5         | 1024       |
| Writer                | AI Gateway | GPT-4o | 0.5         | 1024       |
| Critic                | AI Gateway | GPT-4o | 0.7         | 1000       |

---

## 五、API 端点

所有模块通过统一的调试 API 端点调用：

```
POST /api/debug/ai-modules?module={analyzer|deep-analysis|writer|critic}
```

请求体结构：

```typescript
{
  sessionId: string;
  context?: {
    githubData: UserData;
    extendedData: GitHubExtendedData;
  };
  input?: any;  // 上游模块的输出
  config?: any; // 模块配置
  options?: {
    enableStreaming: boolean;
  };
}
```

---

## 六、关键设计特点

1. **流式传输**：所有模块支持 SSE 流式输出，实时反馈进度
2. **约定大于配置**：模块使用内部默认配置，最小化外部配置需求
3. **尽早报错退出**：严格的输入验证，明确的错误信息
4. **混合分析策略**：算法分析 + LLM 分析结合，平衡效率与质量
5. **成本监控**：DeepAnalysis 模块内置 token 使用量和成本估算
6. **自描述数据协议**：进度回调支持结构化的自描述数据展示

---

## 七、文件路径参考（原项目）

| 模块               | 文件路径                                             |
| ------------------ | ---------------------------------------------------- |
| 页面入口           | `app/dashboard/test-4/page.tsx`                      |
| 调试控制中心       | `components/debug-platform/DebugControlCenter.tsx`   |
| Analyzer Tab       | `components/debug-platform/tabs/AnalyzerTab.tsx`     |
| DeepAnalysis Tab   | `components/debug-platform/tabs/DeepAnalysisTab.tsx` |
| Writer Tab         | `components/debug-platform/tabs/WriterTab.tsx`       |
| Critic Tab         | `components/debug-platform/tabs/CriticTab.tsx`       |
| API 路由           | `app/api/debug/ai-modules/route.ts`                  |
| AnalyzerModule     | `lib/ai/core/modules/AnalyzerModule.ts`              |
| DeepAnalysisModule | `lib/ai/core/modules/DeepAnalysisModule.ts`          |
| WriterModule       | `lib/ai/core/modules/WriterModule.ts`                |
| CriticModule       | `lib/ai/core/modules/CriticModule.ts`                |
| InsightAnalyzer    | `lib/ai/analyzers/InsightAnalyzer.ts`                |
| GazeAnalyzer       | `lib/ai/analyzers/GazeAnalyzer.ts`                   |
| AnalyzerFactory    | `lib/ai/analyzers/AnalyzerFactory.ts`                |
| 分析项配置         | `docs/v6/analyzer-map.json`                          |
