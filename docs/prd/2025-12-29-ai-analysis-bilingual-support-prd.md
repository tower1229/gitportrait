# PRD: AI 分析双语支持

| 属性     | 值         |
| -------- | ---------- |
| 版本     | 1.1        |
| 状态     | 待开发     |
| 创建日期 | 2025-12-29 |
| 更新日期 | 2025-12-29 |
| 作者     | [待补充]   |
| 需求类型 | 全栈       |
| 复杂度   | 中等       |

---

## 1. 概述

### 1.1 背景

GitPortrait V2 已支持中英文界面切换（通过 `react-i18next`），但 AI 分析生成的内容（Personality Analysis 和 AI Slogan）目前仅支持中文，无法根据用户语言偏好生成对应语言的内容。这导致：

- 使用英文界面的用户看到中文分析结果，体验不一致
- 无法满足国际化用户需求
- 影响产品的国际化推广

### 1.2 问题描述

**当前状态：**

1. **Personality Analysis（人格分析）**

   - 标题已支持双语：`t("portrait.analyzer.personalityAnalysis")`
   - 内容未支持双语：
     - `analyzePersonality` 函数未接收 `locale` 参数
     - Prompt 硬编码为中文
     - 错误信息硬编码为中文（"数据不足,无法分析"、"分析失败"）

2. **AI Slogan (finalText)**
   - 在 `writer.ts` 中硬编码 `locale: "zh"`（第 89 行）
   - `AnalysisPipelineInput` 已定义 `locale?: "en" | "zh"`，但未正确传递到 Writer 模块
   - Prompt 硬编码为中文

**技术现状：**

- API 路由 `/api/ai/analysis/trigger` 已支持接收 `locale` 参数（默认值 "en"）
- Locale 传递链路：API → AnalysisService → PortraitPipelineInput → 各模块
- 但实际使用中，各模块未使用传入的 `locale` 参数

### 1.3 解决方案概述

采用**方案一：后端生成时根据 locale 生成对应语言**：

- 后端在生成 AI 内容时，根据用户语言偏好生成对应语言版本
- 数据存储保持简洁（单语言版本，无需数据库字段变更）
- 前端直接显示后端返回的内容，无需额外处理
- 符合"约定优于配置"原则，代码量少，维护成本低

**核心改动：**

1. 修改 `analyzePersonality` 函数支持 `locale` 参数
2. 创建双语 prompt 函数（personality 和 writer）
3. 修改 Writer 模块使用 `input.locale` 而非硬编码
4. 修改 Analyzer 模块传递 `locale` 到 `analyzePersonality`
5. 确保 API 默认 locale 从用户设置获取（而非硬编码 "en"）
6. 前端确保传递当前语言偏好到 API

---

## 2. 目标与指标

### 2.1 目标

| 编号 | 目标                                    | 优先级   |
| ---- | --------------------------------------- | -------- |
| G1   | Personality Analysis 内容支持中英文生成 | 必须实现 |
| G2   | AI Slogan (finalText) 支持中英文生成    | 必须实现 |
| G3   | 错误信息支持双语显示                    | 必须实现 |
| G4   | 确保 locale 参数正确传递到所有生成模块  | 必须实现 |
| G5   | 保持向后兼容（旧数据降级处理）          | 应该实现 |

### 2.2 非目标

- 不在数据库中存储双语版本（采用单语言存储）
- 不在前端进行机器翻译（由后端生成对应语言）
- 不修改其他分析项的双语支持（本次仅关注 Personality Analysis 和 AI Slogan）

### 2.3 成功标准

| 标准              | 描述                                                   | 验证方式                                       |
| ----------------- | ------------------------------------------------------ | ---------------------------------------------- |
| 双语生成正确性    | 选择中文界面时生成中文内容，选择英文界面时生成英文内容 | 手动测试：切换语言后重新生成分析，验证内容语言 |
| Locale 传递完整性 | Locale 参数从 API 正确传递到所有生成模块               | 代码审查：检查传递链路                         |
| 向后兼容性        | 旧数据（仅中文）仍能正常显示                           | 测试：使用旧数据验证显示逻辑                   |
| 错误信息双语      | 所有错误提示支持双语                                   | 测试：触发各种错误场景，验证提示语言           |

---

## 3. 用户分析

### 3.1 目标用户

| 用户类型     | 特征                             | 核心需求                                     |
| ------------ | -------------------------------- | -------------------------------------------- |
| 英文界面用户 | 使用英文界面，期望所有内容为英文 | 看到英文的 Personality Analysis 和 AI Slogan |
| 中文界面用户 | 使用中文界面，期望所有内容为中文 | 看到中文的 Personality Analysis 和 AI Slogan |
| 双语切换用户 | 可能在不同时间使用不同语言       | 切换语言后重新生成分析，获得对应语言内容     |

### 3.2 用户旅程

1. **入口** → 用户在设置中选择语言偏好（中文/英文）
2. **操作** → 用户触发 AI 分析生成
3. **结果** → 系统根据用户语言偏好生成对应语言的 Personality Analysis 和 AI Slogan
4. **切换** → 用户切换语言后，需要重新生成分析才能看到新语言版本

---

## 4. 用户故事

### US-1: 英文界面用户查看英文分析结果

**作为** 使用英文界面的用户
**我想要** 看到英文的 Personality Analysis 和 AI Slogan
**以便** 获得一致的语言体验

**验收标准：**

- [ ] 选择英文界面后，生成的 Personality Analysis 内容为英文
- [ ] 选择英文界面后，生成的 AI Slogan 为英文
- [ ] 错误提示信息为英文

**优先级：** 必须

---

### US-2: 中文界面用户查看中文分析结果

**作为** 使用中文界面的用户
**我想要** 看到中文的 Personality Analysis 和 AI Slogan
**以便** 获得一致的语言体验

**验收标准：**

- [ ] 选择中文界面后，生成的 Personality Analysis 内容为中文
- [ ] 选择中文界面后，生成的 AI Slogan 为中文
- [ ] 错误提示信息为中文

**优先级：** 必须

---

### US-3: 旧数据分析结果正常显示

**作为** 已有分析记录的用户
**我想要** 查看旧的分析结果
**以便** 不因系统升级而丢失历史数据

**验收标准：**

- [ ] 旧数据（仅中文版本）仍能正常显示
- [ ] 不出现显示错误或空白

**优先级：** 应该

---

## 5. 功能需求

| 编号 | 需求描述                                       | 优先级   | 备注                 |
| ---- | ---------------------------------------------- | -------- | -------------------- |
| F1   | `analyzePersonality` 函数支持 locale 参数      | 必须实现 | 后端修改             |
| F2   | Personality Analysis prompt 支持双语           | 必须实现 | 创建双语 prompt 函数 |
| F3   | Writer 模块使用 input.locale 而非硬编码        | 必须实现 | 后端修改             |
| F4   | Writer prompt 支持双语                         | 必须实现 | 创建双语 prompt 函数 |
| F5   | Analyzer 模块传递 locale 到 analyzePersonality | 必须实现 | 后端修改             |
| F6   | API 默认 locale 从用户设置获取                 | 必须实现 | 后端修改             |
| F7   | 前端传递当前语言偏好到 API                     | 必须实现 | 前端修改             |
| F8   | 错误信息支持双语                               | 必须实现 | 后端修改             |
| F9   | 旧数据降级处理                                 | 应该实现 | 前端显示逻辑         |

### F1: analyzePersonality 函数支持 locale 参数

- **描述：** 修改 `analyzePersonality` 函数签名，添加 `locale: "en" | "zh" = "zh"` 参数
- **输入：** `userData`, `extendedData`, `client`, `locale`
- **输出：** PersonalityAnalysisResult（根据 locale 生成对应语言）
- **异常处理：** 错误信息根据 locale 返回对应语言
- **状态：** ✅ 已完成（函数签名已更新，支持 locale 参数）

**实现位置：** `src/services/ai-analysis/analyzers/llm-analyzers.ts`

**当前实现：**

```typescript
export async function analyzePersonality(
  userData: UserData,
  extendedData: GitHubExtendedData,
  client: ILLMClient,
  locale: "en" | "zh" = "zh"  // ✅ 已支持
): Promise<{ result: PersonalityAnalysisResult; metadata: {...} }>
```

---

### F2: Personality Analysis prompt 支持双语

- **描述：** 创建双语版本的 prompt 函数
  - `buildPersonalityAnalysisPrompt(readmeContent, locale)`
  - `buildPersonalityConvergencePrompt(clues, locale)`
- **输入：** 原有参数 + `locale: "en" | "zh"`
- **输出：** 对应语言的 prompt 字符串
- **异常处理：** 默认使用中文（向后兼容）
- **状态：** ✅ 已完成（prompt 函数已支持 locale 参数，并在末尾添加语言提示）

**实现位置：** `src/services/ai-analysis/analyzers/llm-analyzers.ts`

**当前实现：**

- `buildPersonalityAnalysisPrompt` 已接收 `locale` 参数，并在 prompt 末尾添加 `输出${locale === "zh" ? "中文" : "英文"}名称`
- `buildPersonalityConvergencePrompt` 已接收 `locale` 参数，并在 prompt 末尾添加 `输出${locale === "zh" ? "中文" : "英文"}名称`

**注意：** 当前实现通过在 prompt 末尾添加语言提示来实现双语，而非完整翻译 prompt。这种方式依赖于 LLM 的语言理解能力。

---

### F3: Writer 模块使用 input.locale

- **描述：** 修改 Writer 模块，从 `input.pipelineInput.locale` 获取 locale，而非硬编码 "zh"
- **输入：** `WriterInput`（包含 `pipelineInput.locale`）
- **输出：** `PortraitWriterOutput`（locale 字段使用实际值）
- **异常处理：** 默认使用 "zh"（向后兼容）
- **状态：** ⚠️ 待实现

**实现位置：** `src/services/ai-analysis/pipeline/writer.ts`

**类型定义确认：**

- ✅ `WriterInput` 已包含 `pipelineInput: PortraitPipelineInput`
- ✅ `PortraitPipelineInput` 已包含 `locale?: "en" | "zh"`
- ✅ 类型定义完整，无需修改

**需要修改的代码：**

```typescript
// 当前代码（第 89 行）：
locale: "zh",  // ❌ 硬编码

// 修改为：
locale: input.pipelineInput.locale || "zh",  // ✅ 从 input 获取
```

---

### F4: Writer prompt 支持双语

- **描述：** 创建双语版本的 prompt
  - `WRITER_SYSTEM_PROMPT` → `getWriterSystemPrompt(locale)`
  - `buildWriterUserPrompt(portraitText)` → `buildWriterUserPrompt(portraitText, locale)`
- **输入：** 原有参数 + `locale: "en" | "zh"`
- **输出：** 对应语言的 prompt 字符串
- **异常处理：** 默认使用中文（向后兼容）
- **状态：** ⚠️ 待实现

**实现位置：** `src/services/ai-analysis/prompts/writer.ts`

**需要修改的函数：**

1. **`getWriterSystemPrompt(locale: "en" | "zh" = "zh")`**

   ```typescript
   // 英文版本
   export const WRITER_SYSTEM_PROMPT_EN = `You are a calm, seasoned editor.
   Your task is not to explain, but to make judgments.
   You excel at compressing complex personalities into a single powerful, opinionated phrase.
   You detest repetition, padding, and explanations.
   `;

   // 中文版本（现有）
   export const WRITER_SYSTEM_PROMPT_ZH = `你是一个冷静、老练的编辑。
   你的任务不是解释，而是下判断。
   你擅长把复杂人格，压缩成一句有张力、有立场的短句。
   你厌恶复述、铺垫和解释。
   `;

   export function getWriterSystemPrompt(locale: "en" | "zh" = "zh"): string {
     return locale === "en" ? WRITER_SYSTEM_PROMPT_EN : WRITER_SYSTEM_PROMPT_ZH;
   }
   ```

2. **`buildWriterUserPrompt(portraitText: string, locale: "en" | "zh" = "zh")`**

   ```typescript
   // 英文版本
   export function buildWriterUserPrompt(
     portraitText: string,
     locale: "en" | "zh" = "zh"
   ): string {
     if (locale === "en") {
       return `Based on the following gaze analysis, do only one thing:
   
   Compress all information into [one] attractive developer slogan.
   
   Requirements:
   - Keep only one core personality judgment
   - May contain implicit opposition or reverse tension
   - Do not repeat the original text, do not explain, do not pad
   - Do not use subject pronouns like "you", "he", "this person"
   
   Gaze analysis:
   ${portraitText}`;
     }

     // 中文版本（现有）
     return `根据下面的凝视分析，只做一件事：
   ...`;
   }
   ```

**在 `writer.ts` 中的使用：**

```typescript
// 当前代码（第 47, 52 行）：
const userPrompt = buildWriterUserPrompt(portraitText);  // ❌ 未传 locale
{ role: "system", content: WRITER_SYSTEM_PROMPT },  // ❌ 使用常量

// 修改为：
const locale = input.pipelineInput.locale || "zh";  // ✅ 获取 locale
const userPrompt = buildWriterUserPrompt(portraitText, locale);  // ✅ 传递 locale
{ role: "system", content: getWriterSystemPrompt(locale) },  // ✅ 使用函数
```

---

### F5: Analyzer 模块传递 locale

- **描述：** 在 Analyzer 模块调用 `analyzePersonality` 时，传递 `input.locale`
- **输入：** `PortraitPipelineInput`（包含 `locale`）
- **输出：** 无（内部调用）
- **异常处理：** 默认使用 "zh"（向后兼容）
- **状态：** ⚠️ 待实现

**实现位置：** `src/services/ai-analysis/pipeline/analyzer.ts`

**需要修改的代码：**

```typescript
// 当前代码（第 278 行）：
const { result, metadata: analysisMetadata } = await analyzePersonality(
  userData,
  extendedData,
  this.client
); // ❌ 未传 locale

// 修改为：
const locale = input.locale || "zh"; // ✅ 获取 locale（带默认值）
const { result, metadata: analysisMetadata } = await analyzePersonality(
  userData,
  extendedData,
  this.client,
  locale
); // ✅ 传递 locale
```

---

### F6: API 默认 locale 从用户设置获取

- **描述：** 修改 API 路由，当请求未提供 `locale` 时，从 `user_settings` 表获取用户语言偏好
- **输入：** 请求 body（可能包含 `locale`）
- **输出：** `AnalysisPipelineInput`（包含正确的 locale）
- **异常处理：** 如果用户设置不存在，默认使用 "en"
- **状态：** ⚠️ 待实现

**实现位置：** `src/api/routes/analysis.ts`

**参考实现：** `src/services/portrait/image-service.ts` 的 `getUserLocale` 方法（第 1394-1426 行）

**需要修改的代码：**

```typescript
// 当前代码（第 109 行）：
const input: AnalysisPipelineInput = {
  userData: body.userData,
  extendedData: body.extendedData,
  locale: body.locale || "en", // ❌ 硬编码默认值
};

// 修改为：
// 创建 getUserLocale 辅助函数（参考 image-service.ts）
async function getUserLocale(
  db: D1Database,
  userId: string
): Promise<"en" | "zh"> {
  try {
    const result = await db
      .select({ locale: userSettings.locale })
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1);

    if (result.length > 0 && result[0].locale) {
      const locale = result[0].locale;
      if (locale === "en" || locale === "zh") {
        return locale;
      }
    }
  } catch (error) {
    console.error("[Analysis Route] Failed to get user locale:", error);
  }
  return "en"; // 默认值
}

// 在路由中使用
const locale = body.locale || (await getUserLocale(c.env.DB, user.id));
const input: AnalysisPipelineInput = {
  userData: body.userData,
  extendedData: body.extendedData,
  locale,
};
```

**导入依赖：**

```typescript
import { userSettings } from "@/services/db/schema";
import { eq } from "drizzle-orm";
```

---

### F7: 前端传递当前语言偏好

- **描述：** 确保前端在调用 `/api/ai/analysis/trigger` 时，传递当前 `i18n.language`
- **输入：** 前端 i18n 语言设置
- **输出：** API 请求 body 包含 `locale` 字段
- **异常处理：** 如果 i18n 未初始化，默认传递 "en"
- **状态：** ⚠️ 待实现

**实现位置：** `src/client/pages/GitInsights.tsx`

**调研结果：**

- ✅ 前端只有一个调用点：`src/client/pages/GitInsights.tsx:76`
- ✅ 已导入 `useTranslation` hook
- ✅ `useAIAnalysis` hook 的 `trigger` 函数已支持 `locale` 参数
- ⚠️ 当前调用未传递 `locale` 参数

**需要修改的代码：**

```typescript
// 当前代码（第 18, 76 行）：
const { t } = useTranslation();  // ❌ 未获取 i18n
...
await aiAnalysis.trigger(userData, extendedData.data, "manual");  // ❌ 未传 locale

// 修改为：
const { t, i18n } = useTranslation();  // ✅ 获取 i18n

// 创建 locale 映射函数
const getLocaleFromI18n = (language: string): "en" | "zh" => {
  // i18n.language 可能是 "zh-CN", "en-US" 等，需要映射到 "en" | "zh"
  return language.startsWith("zh") ? "zh" : "en";
};

// 在 handleRegenerateAnalysis 中使用
const locale = getLocaleFromI18n(i18n.language);  // ✅ 获取当前语言
await aiAnalysis.trigger(userData, extendedData.data, "manual", locale);  // ✅ 传递 locale
```

**i18n 语言映射逻辑：**

- `i18n.language` 可能的格式：`"zh-CN"`, `"en-US"`, `"zh"`, `"en"` 等
- 映射规则：如果以 `"zh"` 开头则返回 `"zh"`，否则返回 `"en"`
- 处理边界情况：如果 `i18n.language` 未初始化或为空，默认返回 `"en"`

---

### F8: 错误信息支持双语

- **描述：** 所有硬编码的中文错误信息改为根据 locale 返回对应语言
- **输入：** `locale: "en" | "zh"`
- **输出：** 对应语言的错误信息
- **异常处理：** 默认使用中文（向后兼容）
- **状态：** ⚠️ 待实现

**需要修改的错误信息：**

| 中文错误信息        | 英文错误信息                           | 代码位置                    |
| ------------------- | -------------------------------------- | --------------------------- |
| "数据不足,无法分析" | "Insufficient data, unable to analyze" | `llm-analyzers.ts:305, 346` |
| "分析失败"          | "Analysis failed"                      | `llm-analyzers.ts:218, 381` |

**实现位置：** `src/services/ai-analysis/analyzers/llm-analyzers.ts`

**实现方案：**

```typescript
// 创建错误信息映射函数
function getErrorMessages(locale: "en" | "zh" = "zh") {
  return {
    insufficientData: locale === "en"
      ? "Insufficient data, unable to analyze"
      : "数据不足,无法分析",
    analysisFailed: locale === "en"
      ? "Analysis failed"
      : "分析失败",
  };
}

// 在 analyzePersonality 函数中使用
const errorMessages = getErrorMessages(locale);

// 修改第 305 行：
overall: errorMessages.insufficientData,  // ✅ 替换硬编码

// 修改第 346 行：
overall: errorMessages.insufficientData,  // ✅ 替换硬编码

// 修改第 218, 381 行（在 parsePersonalityConvergenceResponse 中）：
// 注意：parsePersonalityConvergenceResponse 需要接收 locale 参数
export function parsePersonalityConvergenceResponse(
  llmResponse: string,
  locale: "en" | "zh" = "zh"  // ✅ 添加 locale 参数
): PersonalityAnalysisResult {
  // ...
  const errorMessages = getErrorMessages(locale);
  return {
    traits: [],
    overall: errorMessages.analysisFailed,  // ✅ 替换硬编码
  };
}

// 在 analyzePersonality 中调用时传递 locale：
const result = parsePersonalityConvergenceResponse(
  convergenceResponse.choices[0]?.message?.content || "",
  locale  // ✅ 传递 locale
);
```

---

### F9: 旧数据降级处理

- **描述：** 前端显示旧数据时，如果检测到内容为中文但当前语言为英文，显示提示或直接显示（不强制翻译）
- **输入：** 旧数据（可能仅包含中文）
- **输出：** 正常显示旧数据
- **异常处理：** 不进行机器翻译，直接显示原内容

**实现位置：** 前端显示组件（`AnalyzerResults.tsx`, `PortraitSummary.tsx`）

**策略：** 直接显示原内容，不进行翻译（避免质量损失）

---

## 6. UI 交互规范

> **注意：** 本次需求主要涉及后端生成逻辑，前端 UI 无需修改。但需要确保前端正确传递语言偏好。

### 6.1 前端状态矩阵

| 元素名称                  | 可见条件     | 可用条件         | 文案/样式变化规则                            |
| ------------------------- | ------------ | ---------------- | -------------------------------------------- |
| 生成分析按钮              | 所有用户可见 | 配额未耗尽时可用 | 按钮文案根据当前语言显示（已通过 i18n 实现） |
| Personality Analysis 内容 | 有数据时可见 | 始终可用         | 显示后端生成的内容（根据生成时的语言）       |
| AI Slogan 内容            | 有数据时可见 | 始终可用         | 显示后端生成的内容（根据生成时的语言）       |

### 6.2 状态流转图

```
[用户选择语言] → [触发分析生成] → [后端根据语言生成内容] → [前端显示对应语言内容]
↓
[用户切换语言] → [需要重新生成] → [后端根据新语言生成内容] → [前端显示新语言内容]
```

### 6.3 加载与反馈

| 操作     | 加载态表现               | 成功反馈               | 失败反馈                   |
| -------- | ------------------------ | ---------------------- | -------------------------- |
| 生成分析 | 显示进度指示器（已实现） | 显示生成结果（已实现） | 显示错误提示（需支持双语） |

---

## 7. API 规范

### 7.1 接口定义

#### `POST /api/ai/analysis/trigger`

- **认证：** Required
- **权限：** 所有已登录用户

**Request Body:**

```typescript
{
  userData: UserData;
  extendedData: GitHubExtendedData;
  reason?: "data_refresh" | "manual";
  locale?: "en" | "zh";  // 新增：用户语言偏好（可选，默认从 user_settings 获取）
}
```

**变更说明：**

- `locale` 参数已存在，但需要修改默认值逻辑：
  - **当前：** 默认值为 `"en"`（硬编码）
  - **修改后：** 如果未提供，从 `user_settings.locale` 获取，如果不存在则默认 `"en"`

**Response:**

```typescript
{
  success: boolean;
  status: AnalysisStatus;
  analysisId: string;
}
```

**错误码：**

| HTTP Status | 错误场景 | Response                                        |
| ----------- | -------- | ----------------------------------------------- |
| 400         | 参数错误 | `{ error: "Missing userData or extendedData" }` |
| 401         | 未登录   | `{ error: "Unauthorized" }`                     |
| 429         | 配额耗尽 | `{ error: "AI analysis quota exhausted" }`      |

### 7.2 前端所需字段清单

> **关键：** 本次需求不涉及新增字段，但需要确保 locale 正确传递。

| 字段名           | 类型           | 用途                           | 来源 API                    |
| ---------------- | -------------- | ------------------------------ | --------------------------- |
| `locale`         | "en" \| "zh"   | 传递给后端用于生成对应语言内容 | 前端 i18n.language          |
| `finalText`      | string         | 显示 AI Slogan                 | GET /api/ai/analysis/detail |
| `analyzerOutput` | AnalysisItem[] | 包含 Personality Analysis      | GET /api/ai/analysis/detail |

---

## 8. 依赖与集成

### 8.1 PRD 依赖关系

> **重要：** 本次需求为独立功能，不依赖其他 PRD，但需要确保与现有系统的兼容性。

| 依赖 PRD | 交互点 | 本 PRD 职责 | 依赖方职责 |
| -------- | ------ | ----------- | ---------- |
| 无       | 无     | 无          | 无         |

### 8.2 现有系统分析

- **相关现有模块：**

  - `src/services/ai-analysis/analyzers/llm-analyzers.ts` - Personality Analysis 生成逻辑
  - `src/services/ai-analysis/pipeline/writer.ts` - AI Slogan 生成逻辑
  - `src/services/ai-analysis/pipeline/analyzer.ts` - Analyzer 模块
  - `src/api/routes/analysis.ts` - API 路由
  - `src/services/portrait/image-service.ts` - 参考 `getUserLocale` 实现

- **可复用组件：**

  - `getUserLocale` 方法（在 `image-service.ts` 中）可参考实现逻辑
  - 现有的 i18n 系统（前端）

- **需要修改的部分：**
  - Personality Analysis 生成逻辑
  - Writer 模块
  - API 路由默认 locale 获取逻辑
  - 前端 API 调用（确保传递 locale）

### 8.3 技术依赖

| 依赖项           | 类型 | 说明             |
| ---------------- | ---- | ---------------- |
| react-i18next    | 现有 | 前端语言切换     |
| user_settings 表 | 现有 | 存储用户语言偏好 |
| LLM 客户端       | 现有 | 生成 AI 内容     |

---

## 9. 技术可行性

### 9.1 技术方案概述

**实现思路：**

1. **Locale 传递链路：**

   ```
   前端 i18n.language
   → API 请求 body.locale
   → AnalysisService.trigger()
   → PortraitPipelineInput.locale
   → 各模块使用
   ```

2. **Prompt 双语实现：**

   - 创建 prompt 映射对象，根据 locale 选择对应语言的 prompt
   - 保持 prompt 语义和风格一致

3. **错误信息双语：**

   - 创建错误信息映射对象
   - 根据 locale 返回对应语言

4. **向后兼容：**
   - 所有 locale 参数设置默认值（"zh" 或 "en"）
   - 前端显示旧数据时直接显示，不进行翻译

**技术确认：**

- ✅ Locale 参数类型已定义：`"en" | "zh"`
- ✅ API 路由已支持接收 locale 参数
- ✅ 有参考实现：`image-service.ts` 的 `getUserLocale` 方法
- ✅ 前端 i18n 系统已就绪

### 9.2 数据模型

> **注意：** 本次需求不涉及数据库字段变更，采用单语言存储策略。

**现有表结构：**

- `ai_analyses` 表：
  - `final_text` (TEXT) - 存储 AI Slogan（单语言）
  - `analyzer_output` (TEXT) - 存储 Personality Analysis（JSON 格式，单语言）

**存储策略：**

- 根据生成时的 locale 存储对应语言版本
- 不存储双语版本（减少存储成本）
- 用户切换语言后需要重新生成才能看到新语言版本

---

## 10. 验收检查清单

> **重要：** 开发完成后必须逐项检查，避免实现遗漏。

### 10.1 后端检查项

- [ ] `analyzePersonality` 函数已接收 `locale` 参数
- [ ] Personality Analysis prompt 函数支持双语
- [ ] Writer 模块使用 `input.pipelineInput.locale` 而非硬编码
- [ ] Writer prompt 函数支持双语
- [ ] Analyzer 模块传递 locale 到 `analyzePersonality`
- [ ] API 路由默认 locale 从 `user_settings` 获取
- [ ] 错误信息支持双语
- [ ] 所有 locale 参数有默认值（向后兼容）

### 10.2 前端检查项

- [ ] 前端调用 API 时传递当前 `i18n.language`
- [ ] 旧数据（仅中文）仍能正常显示
- [ ] 切换语言后，新生成的分析显示对应语言内容
- [ ] 错误提示信息语言正确

### 10.3 集成检查项

- [ ] Locale 传递链路完整（API → Service → Pipeline → Modules）
- [ ] 中英文生成内容质量符合预期
- [ ] 向后兼容性测试通过（旧数据正常显示）

### 10.4 测试场景

- [ ] **场景 1：** 中文界面用户生成分析 → 验证内容为中文
- [ ] **场景 2：** 英文界面用户生成分析 → 验证内容为英文
- [ ] **场景 3：** 用户切换语言后重新生成 → 验证新内容为新语言
- [ ] **场景 4：** 查看旧数据（仅中文） → 验证正常显示
- [ ] **场景 5：** 触发错误场景 → 验证错误信息语言正确

---

## 11. 风险评估

| 风险                       | 可能性 | 影响 | 应对措施                                               | 状态       |
| -------------------------- | ------ | ---- | ------------------------------------------------------ | ---------- |
| 英文 prompt 质量不佳       | 中     | 高   | 人工审核英文 prompt，确保语义和风格与中文一致          | 已缓解     |
| Locale 传递链路中断        | 低     | 高   | 代码审查时重点检查传递链路，添加日志验证               | 已缓解     |
| 旧数据兼容性问题           | 低     | 中   | 前端直接显示旧数据，不进行翻译，避免质量损失           | 已明确     |
| 用户切换语言后需要重新生成 | 中     | 低   | 在 UI 中提示用户需要重新生成才能看到新语言版本（可选） | 已明确     |
| 类型定义不完整             | 低     | 高   | ✅ 已确认类型定义完整，无需修改                        | **已解决** |
| 前端调用点遗漏             | 低     | 高   | ✅ 已确认唯一调用点，已补充实现细节                    | **已解决** |
| i18n 语言映射逻辑不明确    | 中     | 中   | ✅ 已补充映射逻辑（`language.startsWith("zh")`）       | **已解决** |

**风险缓解说明：**

- ✅ **类型定义风险已解决：** 已确认所有相关类型定义完整，`WriterInput`、`PortraitPipelineInput` 等均包含 `locale` 字段
- ✅ **前端调用点风险已解决：** 已确认唯一调用点在 `GitInsights.tsx:76`，并补充了完整的实现细节
- ✅ **Locale 传递链路风险已缓解：** 已补充完整的传递链路图，明确了每个节点的实现方式

---

## 12. 附录

### 12.1 外部参考与方案对比

#### 外部参考摘要

- **i18n 最佳实践：** 内容生成时根据用户语言偏好生成对应语言，而非存储后翻译（来源：i18next 官方文档）
- **AI 内容生成：** 使用对应语言的 prompt 生成内容，质量优于机器翻译（来源：OpenAI/Anthropic 最佳实践）
- **单语言存储策略：** 减少存储成本，用户切换语言时重新生成（来源：GitHub Copilot、ChatGPT 等产品）

#### 备选方案对比

| 方案                     | 适用场景         | 优点                                         | 缺点/风险                            | 实现成本 | 与现有系统适配度 | 备注         |
| ------------------------ | ---------------- | -------------------------------------------- | ------------------------------------ | -------- | ---------------- | ------------ |
| A: 后端生成时根据 locale | 用户语言偏好稳定 | 数据存储简洁、前端无需处理、符合约定优于配置 | 切换语言需重新生成                   | 低       | 高               | **推荐方案** |
| B: 数据库存储双语版本    | 需要快速切换语言 | 一次生成，支持快速切换                       | 数据库字段增加、需要迁移、存储成本高 | 高       | 中               | 不推荐       |
| C: 前端机器翻译          | 临时方案         | 实现简单                                     | 翻译质量无法保证、不适合 AI 生成内容 | 低       | 低               | 不推荐       |

#### 推荐方案与决策记录

- **推荐方案**：A - 后端生成时根据 locale
- **选择理由：**
  1. 符合"约定优于配置"原则，代码量少
  2. 数据存储简洁，无需数据库字段变更
  3. 前端实现简单，无需额外处理
  4. AI 生成内容质量优于机器翻译
- **不选原因：**
  - 方案 B：存储成本高，需要数据库迁移，复杂度高
  - 方案 C：翻译质量无法保证，不适合 AI 生成内容
- **后续演进：** 如果未来需要支持快速语言切换，可考虑方案 B，但需要评估存储成本和迁移成本

### 12.2 术语表

| 术语                 | 定义                                            |
| -------------------- | ----------------------------------------------- |
| Personality Analysis | 人格分析，基于 GitHub README 内容提取的人格特质 |
| AI Slogan            | AI 生成的开发者 slogan，即 finalText            |
| Locale               | 语言偏好，支持 "en"（英文）和 "zh"（中文）      |
| Prompt               | 发送给 LLM 的提示词，用于生成 AI 内容           |

### 12.3 变更记录

| 版本 | 日期       | 变更内容                                                                  |
| ---- | ---------- | ------------------------------------------------------------------------- |
| 1.0  | 2025-12-29 | 初稿                                                                      |
| 1.1  | 2025-12-29 | 补充实施细节：前端调用点、类型定义确认、locale 传递链路、英文 prompt 草案 |

---

## 13. 实施优先级

### 高优先级（必须实现）

1. **F1-F5：** 后端核心修改（Personality Analysis 和 Writer 模块支持 locale）
2. **F6：** API 默认 locale 从用户设置获取
3. **F7：** 前端传递当前语言偏好
4. **F8：** 错误信息支持双语

### 中优先级（应该实现）

5. **F9：** 旧数据降级处理

### 实施顺序建议

1. **第一阶段：** 后端核心修改（F1-F5, F8）
2. **第二阶段：** API 和前端修改（F6, F7）
3. **第三阶段：** 向后兼容处理（F9）
4. **第四阶段：** 测试和优化

---

## 14. 实施细节补充

### 14.1 类型定义确认

✅ **类型定义完整，无需修改：**

- `WriterInput` 已包含 `pipelineInput: PortraitPipelineInput`
- `PortraitPipelineInput` 已包含 `locale?: "en" | "zh"`
- `AnalysisPipelineInput` 已包含 `locale?: "en" | "zh"`
- `useAIAnalysis.trigger` 函数签名已支持 `locale` 参数

### 14.2 前端调用点确认

✅ **已确认前端调用点：**

- **唯一调用位置：** `src/client/pages/GitInsights.tsx:76`
- **函数：** `handleRegenerateAnalysis`
- **当前状态：** 未传递 `locale` 参数
- **修改方式：** 获取 `i18n.language`，映射为 `"en" | "zh"`，传递给 `trigger`

### 14.3 Locale 传递链路

```
前端 i18n.language (如 "zh-CN")
  ↓ getLocaleFromI18n() 映射
前端 locale ("en" | "zh")
  ↓ aiAnalysis.trigger(userData, extendedData, "manual", locale)
API 请求 body.locale
  ↓ body.locale || getUserLocale(userId)
API AnalysisPipelineInput.locale
  ↓ AnalysisService.trigger()
PortraitPipelineInput.locale
  ↓ Analyzer.process()
analyzePersonality(userData, extendedData, client, locale)
  ↓ Writer.process()
input.pipelineInput.locale
  ↓ buildWriterUserPrompt(portraitText, locale)
LLM 生成对应语言内容
```

### 14.4 错误信息映射表

| 场景             | 中文                | 英文                                   | 使用位置                              |
| ---------------- | ------------------- | -------------------------------------- | ------------------------------------- |
| README 数据不足  | "数据不足,无法分析" | "Insufficient data, unable to analyze" | `analyzePersonality` 返回值           |
| 线索提取失败     | "数据不足,无法分析" | "Insufficient data, unable to analyze" | `analyzePersonality` 返回值           |
| 人格收敛解析失败 | "分析失败"          | "Analysis failed"                      | `parsePersonalityConvergenceResponse` |

### 14.5 英文 Prompt 内容（待审核）

**Writer System Prompt (英文版本)：**

```
You are a calm, seasoned editor.
Your task is not to explain, but to make judgments.
You excel at compressing complex personalities into a single powerful, opinionated phrase.
You detest repetition, padding, and explanations.
```

**Writer User Prompt (英文版本)：**

```
Based on the following gaze analysis, do only one thing:

Compress all information into [one] attractive developer slogan.

Requirements:
- Keep only one core personality judgment
- May contain implicit opposition or reverse tension
- Do not repeat the original text, do not explain, do not pad
- Do not use subject pronouns like "you", "he", "this person"

Gaze analysis:
{portraitText}
```

**注意：** 英文 prompt 需要在实现后进行人工审核，确保语义和风格与中文版本一致。

### 14.6 实施检查清单

#### 后端实施

- [ ] F1: `analyzePersonality` 已支持 locale（✅ 已完成）
- [ ] F2: Personality prompt 已支持 locale（✅ 已完成）
- [ ] F3: Writer 模块从 `input.pipelineInput.locale` 获取 locale
- [ ] F4: Writer prompt 支持双语（实现 `getWriterSystemPrompt` 和 `buildWriterUserPrompt` 双语版本）
- [ ] F5: Analyzer 传递 locale 到 `analyzePersonality`
- [ ] F6: API 路由实现 `getUserLocale` 辅助函数
- [ ] F8: 错误信息支持双语（修改 `analyzePersonality` 和 `parsePersonalityConvergenceResponse`）

#### 前端实施

- [ ] F7: `GitInsights.tsx` 中获取 `i18n`，映射 locale，传递给 `trigger`

#### 测试验证

- [ ] 中文界面生成中文内容
- [ ] 英文界面生成英文内容
- [ ] 旧数据正常显示
- [ ] 错误信息语言正确
