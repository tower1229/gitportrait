# AI 分析与画像功能模块拆分 - 文档分析与更新

| 字段     | 值                                |
| -------- | --------------------------------- |
| Version  | 1.0                               |
| Date     | 2025-01-15                        |
| Status   | 文档分析与更新                    |
| 关联 PRD | ai-analysis-portrait-split-prd.md |

---

## 1. 现有文档分析

### 1.1 关键文档清单

| 文档路径                                          | 文档类型 | 当前状态     | 需要更新    |
| ------------------------------------------------- | -------- | ------------ | ----------- |
| `docs/architecture/ai-system-design.md`           | 架构设计 | 描述混合架构 | ✅ 需要更新 |
| `docs/implementation/ai-portrait-system.md`       | 实现文档 | 描述混合系统 | ✅ 需要更新 |
| `docs/prd/v2-growth-split/05-ai-brief.md`         | PRD      | 早期设计     | ⚠️ 参考即可 |
| `docs/prd/v2-growth-split/06-ai-portrait-draw.md` | PRD      | 已实现       | ✅ 需要更新 |
| `docs/prd/ai-analysis-quota-optimization-prd.md`  | PRD      | 已实现       | ✅ 需要更新 |

### 1.2 文档内容对比分析

#### 正向分析：对开发计划的启发

**1. 架构设计启发（来自 `ai-system-design.md`）**

- ✅ **Pipeline 设计可复用**：文档中描述的三支柱架构（Multi-Provider、Pipeline、Streaming）中的 Pipeline 部分可以完全复用
- ✅ **模块化设计原则**：BaseModule 模式、清晰的阶段契约、进度报告机制都可以直接应用到拆分后的 `AnalysisService`
- ⚠️ **注意点**：文档中描述的是早期 AI Brief 设计，实际实现已演化为四阶段流水线（Analyzer → Insight → Gaze → Writer）

**2. 实现细节启发（来自 `ai-portrait-system.md`）**

- ✅ **状态机设计**：文档中描述的状态分离（`analysisStatus` 和 `imageStatus`）已经在代码中部分实现，可以作为拆分的基础
- ✅ **轮询机制**：文档中描述的轮询间隔（分析 5s，画像 2s）可以作为拆分后独立轮询的参考
- ✅ **错误处理策略**：文档中描述的容错策略（阶段失败记录、生图失败隔离）需要在拆分后保持

**3. PRD 需求启发**

- ✅ **配额系统**：`ai-analysis-quota-optimization-prd.md` 中描述的配额优化需求已经在代码中实现，拆分时需要确保配额服务独立
- ✅ **数据版本提示**：PRD 中描述的数据版本提示功能已经在代码中实现，拆分时需要确保版本信息正确传递

#### 反向分析：需要更新的文档

**1. 架构设计文档需要更新**

- ❌ **当前问题**：`ai-system-design.md` 描述的是混合架构，没有区分分析和画像
- ✅ **需要更新**：描述拆分后的独立架构，包括：
  - `AnalysisService` 的独立架构
  - `PortraitService` 的独立架构
  - 两个服务之间的依赖关系（PortraitService 可依赖 AnalysisService）

**2. 实现文档需要更新**

- ❌ **当前问题**：`ai-portrait-system.md` 混合描述了分析和画像的实现
- ✅ **需要更新**：拆分为两个独立文档：
  - `ai-analysis-system.md` - AI 分析系统实现
  - `ai-portrait-system.md` - AI 画像系统实现（重构）

**3. PRD 文档需要更新**

- ⚠️ **`06-ai-portrait-draw.md`**：需要更新以反映画像功能不再包含分析逻辑
- ⚠️ **`05-ai-brief.md`**：需要标注为历史文档，实际已演化为 AI 分析功能

---

## 2. 文档更新计划

### 2.1 立即更新（开发前）

1. **更新架构设计文档** - `docs/architecture/ai-system-design.md`

   - 描述拆分后的独立架构
   - 更新目录结构
   - 更新数据流图

2. **拆分实现文档** - `docs/implementation/ai-portrait-system.md`

   - 创建 `docs/implementation/ai-analysis-system.md`
   - 重构 `docs/implementation/ai-portrait-system.md`

3. **更新 PRD 文档** - 标注历史状态

### 2.2 开发中更新

- 根据实际实现情况，补充技术细节
- 更新 API 接口文档
- 更新数据模型文档

### 2.3 开发后更新

- 更新验收检查清单
- 更新故障排查文档
- 更新性能指标

---

## 3. 关键发现与建议

### 3.1 架构设计建议

**Pipeline 复用策略**：

- ✅ 现有 `ai-portrait/pipeline/` 代码可以直接提取到 `ai-analysis/pipeline/`
- ✅ 保持四阶段流水线设计不变（Analyzer → Insight → Gaze → Writer）
- ✅ 复用所有 prompts、analyzers 代码

**服务依赖关系**：

- ✅ `PortraitService` 可以依赖 `AnalysisService` 读取分析结果
- ✅ 通过 `analysis_id` 外键关联，实现松耦合
- ✅ `AnalysisService` 不依赖 `PortraitService`，保持单向依赖

### 3.2 类型系统建议

**公共类型提取**：

- ✅ 从 `portrait.ts` 中提取 `ModuleOutput`、`AnalysisItem`、`AnalyzerInput` 到 `core.ts`
- ✅ 保持 `PortraitPipelineStage` 等类型在分析模块中
- ✅ 画像模块只保留画像相关类型

### 3.3 前端组件建议

**组件复用**：

- ✅ `AnalyzerResults.tsx`、`InsightDisplay.tsx`、`PortraitDisplay.tsx` 可以直接复用
- ✅ 步骤指示器需要提取为公共组件，支持自定义步骤数量
- ✅ Tabs 展示样式保持不变，但拆分为两个独立的 Tabs 区域

**状态管理**：

- ✅ 分析和画像的状态完全独立，无共享状态
- ✅ 轮询机制独立，互不影响
- ✅ 配额显示独立，分别展示

---

## 4. 文档更新清单

### 4.1 必须更新（开发前）

- [ ] `docs/architecture/ai-system-design.md` - 更新为拆分后的架构
- [ ] `docs/implementation/ai-portrait-system.md` - 重构为画像系统文档
- [ ] `docs/implementation/ai-analysis-system.md` - 新建分析系统文档

### 4.2 建议更新（开发中）

- [ ] `docs/prd/v2-growth-split/06-ai-portrait-draw.md` - 更新以反映拆分
- [ ] `docs/prd/v2-growth-split/05-ai-brief.md` - 标注为历史文档
- [ ] `docs/api/api-reference.md` - 更新 API 接口文档

### 4.3 可选更新（开发后）

- [ ] `docs/architecture/overview.md` - 更新系统概览
- [ ] `docs/guides/development.md` - 更新开发指南
- [ ] `docs/maintenance/troubleshooting.md` - 更新故障排查

---

## 5. 文档更新原则

1. **保持历史记录**：不删除旧文档，标注为历史版本
2. **清晰标注状态**：明确标注文档的适用版本和状态
3. **保持一致性**：确保所有文档描述的一致性
4. **及时更新**：开发过程中及时更新文档，避免滞后

---

## 6. 下一步行动

1. ✅ 创建本文档分析报告
2. ⏳ 更新 `ai-system-design.md`（拆分后的架构）
3. ⏳ 创建 `ai-analysis-system.md`（分析系统文档）
4. ⏳ 重构 `ai-portrait-system.md`（画像系统文档）
5. ⏳ 更新相关 PRD 文档状态
