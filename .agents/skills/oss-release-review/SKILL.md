---
name: oss-release-review
description: >-
  Conduct a benchmark open-source release-readiness review across architecture,
  code robustness & cleanliness, security, concurrency, frontend/performance,
  testing, supply chain, self-hosting, and repository packaging. Use when a
  feature, refactor, or bug-fix task finishes (before reporting done,
  committing, or releasing), or when the user asks to review a codebase, PR,
  or release readiness. Do NOT use for pure Q&A, brainstorming, read-only
  exploration, or mid-task WIP changes not ready for verification.
---

# Open-Source Release Review (`oss-release-review`)

以顶级开源项目（9+ / 10）为标准执行可证伪、基于证据的发布级审查。本 Skill 本身**技术栈无关**；若当前仓库存在 [profile.json](./profile.json) 或根目录 `AGENTS.md`，自动叠加其项目专属约束。

---

## 1. 运行模式与审查深度（先定模式，再动手）

### 运行模式（二选一，严禁越界）
- **`audit-only`（只读评审）**：当用户要求“review / 评估 / 审计仓库或 PR”时使用。**严禁修改业务源码**，仅运行只读巡检、审阅代码与 diff，输出分级报告与可执行修复建议。
- **`gate-and-fix`（收尾门禁闭环）**：当功能开发、重构、依赖调整或缺陷修复完成，准备汇报交付、提交或发布时使用。发现 **P0 阻塞项** 必须就地修复、补齐回归测试并重跑门禁归零后方可交付。

### 自适应审查深度（避免一刀切与审查疲劳）
| 深度 | 适用范围 | 自动化命令 | 人工审阅范围 |
| :--- | :--- | :--- | :--- |
| **L1 · Quick Gate** | 单文件小修、纯单测修复、纯文案、局部样式微调 | `node .agents/skills/oss-release-review/scripts/audit.mjs --quick` | 仅加载命中的 1 份参考清单 |
| **L2 · Standard Gate** | 常规 Feature、重构、多文件 Bugfix、依赖调整 | `node .agents/skills/oss-release-review/scripts/audit.mjs` | 按 diff 路由加载命中的参考清单 |
| **L3 · Full Audit** | 公开开源发布、大版本 Milestone、全仓体检、涉库迁移 | `node .agents/skills/oss-release-review/scripts/audit.mjs --with-custom --all-files` | 全 5 份参考清单 + 多维 10 分制评分卡 + 若已部署则线上冒烟 |

---

## 2. 防橡皮图章协议与异常优先输出（Signal-Only）

1. **内部证据闭环，对外只报异常**：
   - **执行期（严格基于证据）**：必须真实运行巡检脚本、真实阅读 `git diff` 与上下文代码，不得跳步或凭感觉判断通过；未核查到的风险不得当作没问题。
   - **输出期（静默通过，零噪音）**：**只向用户反馈发现的问题、修改建议与必须处理的运维/风险提醒**。所有通过的检查项（如 0 hits、0 broken、某项 PASS、P0: 0 项、N/A 维度）**一律不需要展开输出**——用户不需要阅读一长串“某某没问题”的流水账（仅当用户明确追问或 L3 全仓体检需要评分卡时才展示量化明细）。
2. **核实底层真实行为**：涉及鉴权框架、ORM、运行时存储（SQL/KV/对象存储/边缘运行时）的关键语义时，必须查阅实际源码或本地实测，绝不凭训练记忆假设。
3. **禁止 4 大审查反模式**：
   - 为让测试变绿而弱化断言或过度 mock 核心逻辑；
   - 只看测试通过而不读实际 `git diff` 与上下文副作用；
   - 把“记录待办”伪装成 P0 已解决；
   - 越界修改与当前任务无关的工作区未提交文件。
4. **遇阻塞先停下澄清**：发现需求冲突、破坏性兼容风险或缺失环境工具时，标记 `[BLOCKED / NEED CONFIRMATION]` 说明事实依据与备选方案，不盲目强改。

---

## 3. 标准执行流程（5 步）

### 第 1 步：确定模式、深度与变更边界
- 运行 `git status --short` 与 `git diff --stat`（PR/分支审查使用 `git diff <base>...HEAD --stat`）。
- 识别本次变更的精确文件集合，区分无关的未提交工作。
- 若存在 `AGENTS.md` 或 [profile.json](./profile.json)，读取其中声明的项目专属红线。

### 第 2 步：运行自动化巡检引擎
按第 1 节确定的深度执行只读巡检脚本（支持 `--base <ref>`、`--quick`、`--with-custom`、`--all-files`、`--verbose`、`--json`；若改动已提交至本地 commit，务必传 `--base HEAD~1` 或 `--base main` 以启用变更同步检测）：

```bash
node .agents/skills/oss-release-review/scripts/audit.mjs
```

记录退出码、质量门禁结果、硬编码密钥/规则扫描、README 死链校验及构建产物快照。

### 第 3 步：按需路由加载参考清单并深审 Diff
**严格按需读取**——仅加载与本次改动命中的 `references/*.md`（L3 全仓体检加载全部 5 份）；同时**必须做实现 ↔ 文档 / 测试双同步核查**（避免改了一堆功能却遗漏关联文档或关联测试）：

| 变更命中区域 | 必读参考清单 |
| :--- | :--- |
| 任何核心业务源码新增、重构、模块调整或缺陷修复 | [references/architecture-and-code-quality.md](./references/architecture-and-code-quality.md) |
| 服务端路由、鉴权/OAuth、限流、加密、缓存/队列、数据库 Schema 与迁移 | [references/security-and-data.md](./references/security-and-data.md) |
| 前端页面/组件、样式、渲染/Canvas/Worker、字体/图片/构建配置 | [references/frontend-and-perf.md](./references/frontend-and-perf.md) |
| 测试文件、依赖/lockfile、CI/CD Workflow、日志/监控、线上部署、或源码变动未同步测试 | [references/testing-and-ops.md](./references/testing-and-ops.md) |
| `README*`、`docs/`、开源治理文件、配置模板、CLI/脚本、仓库元数据、或契约变动未同步文档 | [references/oss-packaging.md](./references/oss-packaging.md) |

### 第 4 步：分级判定（P0 / P1 / P2）与闭环处理
- **P0（发布阻断）**：安全漏洞、越权/过度索权、并发击穿、真实逻辑 Bug、生产兼容破坏、泄露凭据、门禁失败。
  - `gate-and-fix` 模式：必须修复 + 补回归测试 + 重跑巡检归零；
  - `audit-only` 模式：置顶标红，给出精确根因与修复方案。
- **P1（高优先）**：自托管耦合、文档严重漂移、核心测试盲区、显著性能退化、供应链/运维隐患。
- **P2（精进优化）**：防御性细节、代码整洁度、次要可观测性提升。

### 第 5 步：异常优先输出审查结果（只报问题与建议）

**原则：没问题的项目一律不输出。** 按实际结果二选一：

- **情况 A：无未解决的问题且无运维提醒**
  - 仅输出 **1 行极简结论**，禁止罗列各项 PASS 明细、扫描计数或 `P0/P1: 0 项`：
    ```markdown
    发布审查通过（`L1/L2`）：无阻断或需关注问题。
    ```
  - （注：若在 `gate-and-fix` 中当场修掉了真实发现的 P0/P1 问题，可额外用 1–2 行简述已修复项；其余正常通过的门禁不展开。）

- **情况 B：存在未解决的问题、改进建议或运维提醒**
  - 只列出**问题 + 精确位置 + 修改建议**（以及必须人工介入的运维项），不列任何通过项：
    ```markdown
    ## 发布审查发现（[PASS WITH NOTES | BLOCKED] · `audit-only | gate-and-fix` · `L1 | L2 | L3`）

    - **[P0/P1/P2] 问题标题**（`path/to/file:line`）
      - **问题**：简述触发机制与实际风险
      - **建议**：具体可落地的修改方案（若已在 `gate-and-fix` 修复，注明已修复）

    ### 上线与运维提醒（仅在确实存在时输出）
    - 需同步配置的 CI Variables / Secrets、破坏性变更或部署后需关注的异常
    ```

- **仅 L3 全仓体检（或用户主动追问）例外**：可附 1 张精简多维评分表，但文字正文依然只聚焦扣分项与改进建议，不堆砌表扬与无问题清单。
