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
| **L1 · Quick Gate** | 单文件小修、纯文案、样式微调 | `node .agents/skills/oss-release-review/scripts/audit.mjs --quick` | 仅加载命中的 1 份参考清单 |
| **L2 · Standard Gate** | 常规 Feature、重构、Bugfix、依赖调整 | `node .agents/skills/oss-release-review/scripts/audit.mjs` | 按 diff 路由加载命中的参考清单 |
| **L3 · Full Audit** | 公开开源发布、大版本 Milestone、全仓体检、涉库迁移 | `node .agents/skills/oss-release-review/scripts/audit.mjs --with-custom` | 全 5 份参考清单 + 多维 10 分制评分卡 + 若已部署则线上冒烟 |

---

## 2. 防橡皮图章协议（Anti-Rubber-Stamp）

1. **证据绑定**：任何关键项标 `PASS` 必须给出可复核句柄（命令退出码、测试数、精确 `file:line` 或扫描 `0 hits`）。未检查的维度必须标 `N/A（原因）`，绝不混入 `PASS`。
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
按第 1 节确定的深度执行只读巡检脚本（支持 `--base <ref>`、`--quick`、`--with-custom`、`--json`）：

```bash
node .agents/skills/oss-release-review/scripts/audit.mjs
```

记录退出码、质量门禁结果、硬编码密钥/规则扫描、README 死链校验及构建产物快照。

### 第 3 步：按需路由加载参考清单并深审 Diff
**严格按需读取**——仅加载与本次改动命中的 `references/*.md`（L3 全仓体检加载全部 5 份）：

| 变更命中区域 | 必读参考清单 |
| :--- | :--- |
| 任何核心业务源码新增、重构、模块调整或缺陷修复 | [references/architecture-and-code-quality.md](./references/architecture-and-code-quality.md) |
| 服务端路由、鉴权/OAuth、限流、加密、缓存/队列、数据库 Schema 与迁移 | [references/security-and-data.md](./references/security-and-data.md) |
| 前端页面/组件、样式、渲染/Canvas/Worker、字体/图片/构建配置 | [references/frontend-and-perf.md](./references/frontend-and-perf.md) |
| 测试文件、依赖/lockfile、CI/CD Workflow、日志/监控、线上部署 | [references/testing-and-ops.md](./references/testing-and-ops.md) |
| `README*`、`docs/`、开源治理文件、配置模板、CLI/脚本、仓库元数据 | [references/oss-packaging.md](./references/oss-packaging.md) |

### 第 4 步：分级判定（P0 / P1 / P2）与闭环处理
- **P0（发布阻断）**：安全漏洞、越权/过度索权、并发击穿、真实逻辑 Bug、生产兼容破坏、泄露凭据、门禁失败。
  - `gate-and-fix` 模式：必须修复 + 补回归测试 + 重跑巡检归零；
  - `audit-only` 模式：置顶标红，给出精确根因与修复方案。
- **P1（高优先）**：自托管耦合、文档严重漂移、核心测试盲区、显著性能退化、供应链/运维隐患。
- **P2（精进优化）**：防御性细节、代码整洁度、次要可观测性提升。

### 第 5 步：输出结构化审查报告

```markdown
## 发布审查结论：[PASS | PASS WITH NOTES | BLOCKED]
- 模式与深度：`audit-only | gate-and-fix` · `L1 | L2 | L3`

### 1. 门禁与量化证据
- 自动化巡检：退出码、类型/Lint/测试（文件数、用例数、耗时、噪音状态）、构建与关键产物快照
- 静态合规：密钥扫描、保护路径、自托管硬编码、README 死链校验结果
- （仅 L3 输出）多维 10 分制评分卡

### 2. 审查发现与处理状态
- 按 P0 / P1 / P2 列出：`file:line` + 触发机制 + 修复结果或修复建议（无阻断则明确写“P0：0 项”）
- 显式列出本次跳过检查的维度：`N/A（原因）`

### 3. 上线与运维提醒（如有）
- 需同步配置的 CI Variables / Secrets、破坏性变更说明、或部署后线上冒烟结果
```
