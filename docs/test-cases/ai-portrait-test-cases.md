# AI ProTrait 四阶段流水线测试用例

| 字段    | 值                   |
| ------- | -------------------- |
| Version | 1.0                  |
| Date    | 2025-12-16           |
| PRD     | ai-portrait-pipeline |
| Status  | Draft                |

---

## 1. 测试概述

### 1.1 测试范围

本测试覆盖 AI ProTrait 四阶段流水线功能的所有实现，包括：

- **类型系统**：ProTrait 专用类型定义的完整性和兼容性
- **后端模块**：4 个 Pipeline 模块（Analyzer、DeepAnalysis、Writer、Critic）
- **后端 API**：3 个端点的功能验证（trigger、status、detail）
- **前端组件**：ProTraitSection 及子组件 UI
- **业务逻辑**：配额管理、去重逻辑、数据存储
- **集成测试**：四阶段流水线完整执行

### 1.2 测试环境

- 开发环境：本地开发服务器
- 数据库：D1（开发实例）
- 存储：R2（开发实例）
- KV：Workers KV（开发实例）

### 1.3 依赖服务

- LLM 服务：OpenRouter / AI Gateway（GPT-4o）
- GitHub 数据：ExtendedData 服务

---

## 2. 类型系统测试用例

### 2.1 核心类型定义验证

| ID     | 用例名称                        | 测试步骤                                             | 预期结果                                    |
| ------ | ------------------------------- | ---------------------------------------------------- | ------------------------------------------- |
| TYP-01 | AnalysisItem 类型完整性         | 检查 AnalysisItem 接口包含 name/value/source/usedLLM | 类型定义完整，与 analyzer-map.json 结构匹配 |
| TYP-02 | ProTraitAnalyzerOutput 类型     | 检查继承自 ModuleOutput，content 为 AnalysisItem[]   | 类型正确继承，content 类型为数组            |
| TYP-03 | ProTraitDeepAnalysisOutput 类型 | 检查 content 包含 insight 和 portrait 字段           | 双步骤输出结构正确                          |
| TYP-04 | ProTraitWriterOutput 类型       | 检查 content 包含 generatedText 字段                 | Writer 输出结构正确                         |
| TYP-05 | ProTraitCriticOutput 类型       | 检查 content 包含 optimizedText 字段                 | Critic 输出结构正确                         |
| TYP-06 | ProTraitPipelineInput 类型      | 检查包含 userData/extendedData/locale 字段           | Pipeline 输入类型完整                       |
| TYP-07 | ProTraitPipelineOutput 类型     | 检查包含所有阶段输出和 status/processingTime         | Pipeline 输出类型完整                       |

### 2.2 类型兼容性验证

| ID     | 用例名称                 | 测试步骤                                | 预期结果                 |
| ------ | ------------------------ | --------------------------------------- | ------------------------ |
| TYP-08 | 与 ModuleOutput 兼容     | 所有 Output 类型继承 ModuleOutput       | TypeScript 编译无错误    |
| TYP-09 | 与现有 AI Brief 类型兼容 | ProTrait 类型不与 ai-brief 类型冲突     | 导入无命名冲突           |
| TYP-10 | 类型导出验证             | 从 @/shared/types/ai 导入 ProTrait 类型 | 所有类型可正确导出和导入 |

---

## 3. Analyzer 模块测试用例

### 3.1 算法分析器测试（10 项）

| ID     | 用例名称                  | 输入数据                         | 预期结果                                                            |
| ------ | ------------------------- | -------------------------------- | ------------------------------------------------------------------- |
| ANA-01 | commit_density 分析       | extendedData.commits (500 条)    | 输出格式 `{number} PerDay/PerWeek/PerMonth`                         |
| ANA-02 | commit_consistency 分析   | events.timestamp                 | 输出 `random/streak: x days/seasonal`                               |
| ANA-03 | commit_activity_type 分析 | extendedData.commits             | 输出 `steady_output/burst_active/early_productive/sporadic_updates` |
| ANA-04 | active_hours 分析         | events.timestamp                 | 输出 `peak: HH:MM-HH:MM, active: Xhrs`                              |
| ANA-05 | weekend_dev 分析          | events.date                      | 输出 `yes/no/only_weekends`                                         |
| ANA-06 | long_pause_gaps 分析      | events.timestamp                 | 输出 `no_gap/occasional/huge_gap`                                   |
| ANA-07 | language_diversity 分析   | repos.language                   | 输出 `mono/multi:3/multi:5/chaotic`                                 |
| ANA-08 | experimental_ratio 分析   | repo name/description/tags       | 输出 `low/moderate/high`                                            |
| ANA-09 | star_to_follower_ratio    | user.followers + total stars     | 输出 `stealthy/popular/asymmetrical`                                |
| ANA-10 | project_type 分析         | extendedData.projectTypeAnalysis | 输出项目类型枚举值                                                  |
| ANA-11 | open_source_contribution  | userData + extendedData.commits  | 输出 `{stars}★ {repos}repos {prs}PRs`                               |

### 3.2 LLM 分析器测试（2 项）

| ID     | 用例名称              | 输入数据                       | 预期结果                               |
| ------ | --------------------- | ------------------------------ | -------------------------------------- |
| ANA-12 | commit_sentiment 分析 | commits.message (样本)         | 输出情感风格描述（neutral/joking/...） |
| ANA-13 | tech_stack_list 分析  | extendedData.techStackAnalysis | 输出核心技术栈数组 `["React", ...]`    |

### 3.3 Analyzer 模块集成测试

| ID     | 用例名称           | 前置条件                       | 测试步骤                | 预期结果                            |
| ------ | ------------------ | ------------------------------ | ----------------------- | ----------------------------------- |
| ANA-14 | 完整 Analyzer 执行 | 有效的 userData + extendedData | 执行 Analyzer.execute() | 返回 12 项 AnalysisItem 数组        |
| ANA-15 | 空数据处理         | userData 部分字段缺失          | 执行 Analyzer.execute() | 优雅降级，返回可用分析项            |
| ANA-16 | LLM 调用失败回退   | 模拟 LLM API 失败              | 执行 Analyzer.execute() | LLM 分析项标记失败，算法分析项正常  |
| ANA-17 | 分析项过滤配置     | config.excludeItems=['xxx']    | 执行 Analyzer.execute() | 排除指定分析项                      |
| ANA-18 | 处理时间记录       | 正常执行                       | 检查 metadata           | processingTime 和 llmCallCount 正确 |

---

## 4. DeepAnalysis 模块测试用例

### 4.1 洞见分析（Insight）测试

| ID     | 用例名称         | 输入数据               | 预期结果                       |
| ------ | ---------------- | ---------------------- | ------------------------------ |
| DEP-01 | 洞见 Prompt 加载 | 无                     | 正确加载洞见.md Prompt 模板    |
| DEP-02 | 洞见分析执行     | AnalyzerOutput (12 项) | 返回结构化洞见文本             |
| DEP-03 | 洞见输出长度验证 | 正常输入               | 输出长度在 500-2000 字符范围内 |
| DEP-04 | 洞见输出风格验证 | 正常输入               | 输出符合"发现模式"的诗意风格   |

### 4.2 凝视分析（Gaze）测试

| ID     | 用例名称         | 输入数据 | 预期结果                       |
| ------ | ---------------- | -------- | ------------------------------ |
| DEP-05 | 凝视 Prompt 加载 | 无       | 正确加载凝视.md Prompt 模板    |
| DEP-06 | 凝视分析执行     | 洞见文本 | 返回人物画像文本               |
| DEP-07 | 凝视输出长度验证 | 正常输入 | 输出长度在 500-2000 字符范围内 |
| DEP-08 | 凝视输出风格验证 | 正常输入 | 输出符合"深度解读"的凝视风格   |

### 4.3 DeepAnalysis 模块集成测试

| ID     | 用例名称               | 前置条件            | 测试步骤                    | 预期结果                                       |
| ------ | ---------------------- | ------------------- | --------------------------- | ---------------------------------------------- |
| DEP-09 | 完整 DeepAnalysis 执行 | 有效 AnalyzerOutput | 执行 DeepAnalysis.execute() | 返回 insight + portrait                        |
| DEP-10 | 双步骤顺序执行         | 正常输入            | 观察执行顺序                | 先洞见后凝视，串行执行                         |
| DEP-11 | 洞见失败不影响流程     | 模拟洞见 LLM 失败   | 执行 DeepAnalysis           | 返回错误，不执行凝视                           |
| DEP-12 | 处理时间记录           | 正常执行            | 检查 metadata               | insightProcessingTime + portraitProcessingTime |

---

## 5. Writer 模块测试用例

### 5.1 机灵鬼角色测试

| ID     | 用例名称           | 输入数据                    | 预期结果                        |
| ------ | ------------------ | --------------------------- | ------------------------------- |
| WRT-01 | Writer Prompt 加载 | 无                          | 正确加载机灵鬼 Lisp 风格 Prompt |
| WRT-02 | 文案生成执行       | DeepAnalysisOutput.portrait | 返回中文文案                    |
| WRT-03 | 输出格式验证       | 正常输入                    | 输出为单段落复杂长句            |
| WRT-04 | 无主语风格验证     | 正常输入                    | 输出不以"他/她/该开发者"开头    |
| WRT-05 | 输出长度验证       | 正常输入                    | 输出在 100-500 字符范围内       |

### 5.2 Writer 模块集成测试

| ID     | 用例名称         | 前置条件                | 测试步骤              | 预期结果                |
| ------ | ---------------- | ----------------------- | --------------------- | ----------------------- |
| WRT-06 | 完整 Writer 执行 | 有效 DeepAnalysisOutput | 执行 Writer.execute() | 返回 generatedText      |
| WRT-07 | 空 portrait 处理 | portrait 为空字符串     | 执行 Writer           | 返回错误或降级输出      |
| WRT-08 | 模板标识记录     | 正常执行                | 检查 usedTemplate     | 返回 "lisp_perspective" |

---

## 6. Critic 模块测试用例

### 6.1 文案优化测试

| ID     | 用例名称           | 输入数据                   | 预期结果                 |
| ------ | ------------------ | -------------------------- | ------------------------ |
| CRT-01 | Critic Prompt 加载 | 无                         | 正确加载优化 Prompt      |
| CRT-02 | 文案优化执行       | WriterOutput.generatedText | 返回优化后文案           |
| CRT-03 | 保留原意验证       | 正常输入                   | 优化后文案与原文主旨一致 |
| CRT-04 | 流畅性提升验证     | 略显僵硬的原文             | 优化后语句更自然流畅     |

### 6.2 Critic 模块集成测试

| ID     | 用例名称         | 前置条件           | 测试步骤              | 预期结果                |
| ------ | ---------------- | ------------------ | --------------------- | ----------------------- |
| CRT-05 | 完整 Critic 执行 | 有效 WriterOutput  | 执行 Critic.execute() | 返回 optimizedText      |
| CRT-06 | 空文案处理       | generatedText 为空 | 执行 Critic           | 返回错误                |
| CRT-07 | 处理时间记录     | 正常执行           | 检查 metadata         | processingTime 正确记录 |

---

## 7. Pipeline 集成测试用例

### 7.1 四阶段流水线完整执行

| ID     | 用例名称           | 前置条件                     | 测试步骤                    | 预期结果                               |
| ------ | ------------------ | ---------------------------- | --------------------------- | -------------------------------------- |
| PIP-01 | 完整 Pipeline 执行 | 有效 userData + extendedData | 执行 Orchestrator.execute() | 四阶段顺序完成，返回完整输出           |
| PIP-02 | Pipeline 阶段传递  | 正常输入                     | 观察阶段间数据传递          | Analyzer→DeepAnalysis→Writer→Critic    |
| PIP-03 | 阶段 1 失败终止    | 模拟 Analyzer 失败           | 执行 Pipeline               | 返回 failed 状态，不执行后续阶段       |
| PIP-04 | 阶段 2 失败终止    | 模拟 DeepAnalysis 失败       | 执行 Pipeline               | 返回 failed 状态，不执行 Writer/Critic |
| PIP-05 | 阶段 3 失败终止    | 模拟 Writer 失败             | 执行 Pipeline               | 返回 failed 状态，不执行 Critic        |
| PIP-06 | 阶段 4 失败        | 模拟 Critic 失败             | 执行 Pipeline               | 返回 failed 状态                       |

### 7.2 进度回调测试

| ID     | 用例名称       | 前置条件              | 测试步骤         | 预期结果                            |
| ------ | -------------- | --------------------- | ---------------- | ----------------------------------- |
| PIP-07 | 进度回调触发   | 设置 progressCallback | 执行 Pipeline    | 各阶段触发进度回调                  |
| PIP-08 | 进度百分比正确 | 正常执行              | 检查 progress 值 | 0→25→50→75→100 递增                 |
| PIP-09 | 阶段名称正确   | 正常执行              | 检查 stage 值    | analyzer→deepAnalysis→writer→critic |

### 7.3 性能测试

| ID     | 用例名称     | 前置条件 | 测试步骤            | 预期结果           |
| ------ | ------------ | -------- | ------------------- | ------------------ |
| PIP-10 | 总处理时间   | 正常执行 | 记录 processingTime | 在 30-90 秒范围内  |
| PIP-11 | LLM 调用次数 | 正常执行 | 统计 LLM API 调用   | 共 5 次（2+1+1+1） |
| PIP-12 | 内存占用     | 正常执行 | 监控内存使用        | 无内存泄漏         |

---

## 8. 数据库存储测试用例

### 8.1 Schema 扩展验证

| ID    | 用例名称             | 测试步骤             | 预期结果               |
| ----- | -------------------- | -------------------- | ---------------------- |
| DB-01 | analyzerOutput 字段  | 插入 JSON 数据       | 正确存储 12 项分析结果 |
| DB-02 | insightText 字段     | 插入洞见文本         | TEXT 类型正确存储      |
| DB-03 | portraitText 字段    | 插入画像文本         | TEXT 类型正确存储      |
| DB-04 | writerText 字段      | 插入 Writer 原始文案 | TEXT 类型正确存储      |
| DB-05 | finalText 字段       | 插入 Critic 优化文案 | TEXT 类型正确存储      |
| DB-06 | pipelineVersion 字段 | 插入版本号           | 正确存储 "portrait_v1" |
| DB-07 | processingTime 字段  | 插入处理时间         | INTEGER 类型正确存储   |

### 8.2 数据完整性测试

| ID    | 用例名称          | 前置条件             | 测试步骤            | 预期结果                      |
| ----- | ----------------- | -------------------- | ------------------- | ----------------------------- |
| DB-08 | Pipeline 结果存储 | Pipeline 执行成功    | 查询数据库记录      | 所有字段正确存储              |
| DB-09 | 失败状态存储      | Pipeline 执行失败    | 查询数据库记录      | status='failed', errorMessage |
| DB-10 | 更新已有记录      | 已有 generating 记录 | 执行 Pipeline 完成  | 记录正确更新而非新增          |
| DB-11 | JSON 字段解析     | 存储后查询           | 解析 analyzerOutput | JSON 正确反序列化             |

---

## 9. API 端点测试用例

### 9.1 POST /api/ai/portrait/trigger

| ID     | 用例名称                 | 前置条件                            | 测试步骤     | 预期结果                                  |
| ------ | ------------------------ | ----------------------------------- | ------------ | ----------------------------------------- |
| API-01 | 未登录触发               | 用户未登录                          | POST trigger | 返回 401 Unauthorized                     |
| API-02 | 无 extendedData 触发     | 用户无 GitHub 扩展数据              | POST trigger | 返回 400 "Extended data required"         |
| API-03 | 正常触发                 | 已登录 + 有 extendedData            | POST trigger | 返回 `{status: "generating", portraitId}` |
| API-04 | 重复触发（generating）   | 已有 generating 状态记录            | POST trigger | 返回已有记录的 portraitId（去重）         |
| API-05 | 已完成状态触发（auto）   | 已有 done 状态，reason=data_refresh | POST trigger | 跳过生成，返回已有记录                    |
| API-06 | 已完成状态触发（manual） | 已有 done 状态，reason=manual       | POST trigger | Pro 用户允许重新生成                      |
| API-07 | 超时状态恢复             | generating 状态超过 5 分钟          | POST trigger | 自动标记为 failed，允许新生成             |

### 9.2 GET /api/ai/portrait/status

| ID     | 用例名称            | 前置条件             | 测试步骤   | 预期结果                                |
| ------ | ------------------- | -------------------- | ---------- | --------------------------------------- |
| API-08 | 未登录查询状态      | 用户未登录           | GET status | 返回 401 Unauthorized                   |
| API-09 | 无记录查询          | 用户无 ProTrait 记录 | GET status | 返回 `{status: null}`                   |
| API-10 | generating 状态查询 | 有 generating 记录   | GET status | 返回 `{status: "generating"}`           |
| API-11 | done 状态查询       | 有 done 记录         | GET status | 返回 `{status: "done", finalText, ...}` |
| API-12 | failed 状态查询     | 有 failed 记录       | GET status | 返回 `{status: "failed", error}`        |
| API-13 | canRegenerate 检查  | Pro 用户             | GET status | 返回 `{canRegenerate: true/false}`      |

### 9.3 GET /api/ai/portrait/detail

| ID     | 用例名称       | 前置条件             | 测试步骤   | 预期结果                                                |
| ------ | -------------- | -------------------- | ---------- | ------------------------------------------------------- |
| API-14 | 未登录查询详情 | 用户未登录           | GET detail | 返回 401 Unauthorized                                   |
| API-15 | 无记录查询详情 | 用户无 ProTrait 记录 | GET detail | 返回 404                                                |
| API-16 | 完整详情查询   | 有 done 记录         | GET detail | 返回所有字段（analyzer/insight/portrait/writer/critic） |
| API-17 | 生成中查询详情 | 有 generating 记录   | GET detail | 返回已完成的阶段数据                                    |

---

## 10. 前端 UI 测试用例

### 10.1 ProTraitSection 状态测试

| ID    | 用例名称        | 前置条件                     | 测试步骤         | 预期结果                        |
| ----- | --------------- | ---------------------------- | ---------------- | ------------------------------- |
| UI-01 | NotReady 状态   | 无 extendedData              | 访问 GitInsights | 显示 "Complete data sync first" |
| UI-02 | Ready 状态      | 有 extendedData，status=null | 访问 GitInsights | 显示 "Generate ProTrait" 按钮   |
| UI-03 | Generating 状态 | status=generating            | 访问 GitInsights | 显示进度条 + 阶段提示           |
| UI-04 | Done 状态       | status=done                  | 访问 GitInsights | 显示最终文案 + 展开详情按钮     |
| UI-05 | Failed 状态     | status=failed                | 访问 GitInsights | 显示错误信息 + Retry 按钮       |

### 10.2 详情展示测试

| ID    | 用例名称          | 前置条件     | 测试步骤             | 预期结果                |
| ----- | ----------------- | ------------ | -------------------- | ----------------------- |
| UI-06 | 摘要卡片展示      | status=done  | 查看 ProTraitSummary | 显示最终文案 + 关键指标 |
| UI-07 | Analyzer 结果展示 | 点击展开详情 | 查看 AnalyzerResults | 显示 12 项分析结果列表  |
| UI-08 | 洞见文本展示      | 点击展开详情 | 查看 InsightDisplay  | 显示洞见分析文本        |
| UI-09 | 画像文本展示      | 点击展开详情 | 查看 PortraitDisplay | 显示凝视画像文本        |
| UI-10 | 折叠/展开交互     | 详情已展开   | 点击收起按钮         | 详情区域收起            |

### 10.3 用户交互测试

| ID    | 用例名称      | 前置条件    | 测试步骤        | 预期结果                      |
| ----- | ------------- | ----------- | --------------- | ----------------------------- |
| UI-11 | 点击 Generate | Ready 状态  | 点击按钮        | 状态变为 Generating，触发 API |
| UI-12 | 点击 Retry    | Failed 状态 | 点击按钮        | 重新触发生成流程              |
| UI-13 | 复制最终文案  | Done 状态   | 点击 Copy 按钮  | 文案复制到剪贴板，toast 提示  |
| UI-14 | 分享功能      | Done 状态   | 点击 Share 按钮 | 打开分享选项                  |

---

## 11. 边界与异常测试用例

### 11.1 网络异常

| ID     | 用例名称       | 测试步骤          | 预期结果                   |
| ------ | -------------- | ----------------- | -------------------------- |
| ERR-01 | LLM API 超时   | 模拟 LLM 响应超时 | 返回失败状态，可重试       |
| ERR-02 | LLM API 错误   | 模拟 LLM 返回 500 | 返回失败状态，记录错误信息 |
| ERR-03 | 数据库写入失败 | 模拟 D1 不可用    | 返回 500，不丢失数据       |

### 11.2 数据边界

| ID     | 用例名称        | 测试步骤                 | 预期结果           |
| ------ | --------------- | ------------------------ | ------------------ |
| ERR-04 | 空 commits 数据 | userData.commits = []    | 相关分析项降级处理 |
| ERR-05 | 超长文本输出    | LLM 返回超长文本         | 截断或正确存储     |
| ERR-06 | 特殊字符处理    | LLM 输出含 JSON 特殊字符 | 正确转义和存储     |

### 11.3 并发控制

| ID     | 用例名称     | 测试步骤               | 预期结果                       |
| ------ | ------------ | ---------------------- | ------------------------------ |
| ERR-07 | 并发触发     | 快速双击 Generate 按钮 | 只有一个请求执行，另一个被去重 |
| ERR-08 | 并发状态查询 | 高频查询 status API    | 正确返回最新状态，无数据竞争   |

---

## 12. 测试执行记录

### 12.1 执行信息

| 字段     | 值                                             |
| -------- | ---------------------------------------------- |
| 执行日期 | TBD                                            |
| 测试人员 | TBD                                            |
| 环境     | 本地开发环境 (localhost:5173 + localhost:8787) |

### 12.2 测试结果汇总

| 类别          | 总数    | 通过  | 失败  | 跳过  | 通过率 |
| ------------- | ------- | ----- | ----- | ----- | ------ |
| 类型系统测试  | 10      | -     | -     | -     | -      |
| Analyzer 测试 | 18      | -     | -     | -     | -      |
| DeepAnalysis  | 12      | -     | -     | -     | -      |
| Writer 测试   | 8       | -     | -     | -     | -      |
| Critic 测试   | 7       | -     | -     | -     | -      |
| Pipeline 测试 | 12      | -     | -     | -     | -      |
| 数据库测试    | 11      | -     | -     | -     | -      |
| API 测试      | 17      | -     | -     | -     | -      |
| UI 测试       | 14      | -     | -     | -     | -      |
| 边界测试      | 8       | -     | -     | -     | -      |
| **总计**      | **117** | **-** | **-** | **-** | **-**  |

---

## 13. 验收标准

### 13.1 功能验收

1. 四阶段流水线完整执行，输出质量与原项目一致
2. 12 项分析结果正确生成和存储
3. 洞见 + 凝视双步骤输出符合预期风格
4. Writer 机灵鬼角色文案风格正确
5. Critic 优化后文案流畅自然

### 13.2 非功能验收

1. 类型系统与现有 `src/shared/types/ai/` 体系兼容
2. Pipeline 执行时间在 30-90 秒范围内
3. API 响应符合项目 Response Format 规范
4. 前端 UI 状态切换流畅

### 13.3 文档验收

1. `ai-portrait-system.md` 文档完整记录系统设计
2. 原项目 `ai-workflow-analysis.md` 已删除

---

## 14. 附录

### 14.1 analyzer-map.json 分析项配置

```json
{
  "commit_density": { "requiresLLM": false },
  "commit_consistency": { "requiresLLM": false },
  "commit_activity_type": { "requiresLLM": false },
  "commit_sentiment": { "requiresLLM": true },
  "active_hours": { "requiresLLM": false },
  "weekend_dev": { "requiresLLM": false },
  "long_pause_gaps": { "requiresLLM": false },
  "language_diversity": { "requiresLLM": false },
  "experimental_ratio": { "requiresLLM": false },
  "star_to_follower_ratio": { "requiresLLM": false },
  "project_type": { "requiresLLM": false },
  "tech_stack_list": { "requiresLLM": true },
  "open_source_contribution": { "requiresLLM": false }
}
```

### 14.2 LLM 模型配置

| 阶段                  | Model  | Temperature | Max Tokens |
| --------------------- | ------ | ----------- | ---------- |
| Analyzer (LLM 分析项) | GPT-4o | 0.3         | 512        |
| DeepAnalysis (洞见)   | GPT-4o | 0.5         | 1024       |
| DeepAnalysis (凝视)   | GPT-4o | 0.5         | 1024       |
| Writer                | GPT-4o | 0.5         | 1024       |
| Critic                | GPT-4o | 0.7         | 1000       |
