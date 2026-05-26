# 测试文件组织方案

## 概述

本文档定义 GitPortrait V2 项目的测试文件组织规范，基于项目架构（Hono API + React SPA + Services）和技术栈（Vitest）制定。

## 测试目录结构

### 推荐结构（当前采用）

```
src/
├── __tests__/                    # 统一测试目录
│   ├── setup.ts                  # 全局测试配置和工具函数
│   │
│   ├── api/                      # API 层测试
│   │   ├── routes/               # 路由端点测试
│   │   │   ├── portrait-timeout.test.ts
│   │   │   └── *.test.ts
│   │   ├── middleware/           # 中间件测试
│   │   │   └── *.test.ts
│   │   └── utils/                # API 工具函数测试
│   │       └── response.test.ts
│   │
│   ├── services/                 # 服务层测试（业务逻辑）
│   │   ├── github/               # GitHub 服务测试
│   │   │   └── score.test.ts
│   │   ├── ai/                   # AI 服务测试
│   │   │   └── *.test.ts
│   │   ├── portrait/             # 画像服务测试
│   │   │   └── image-service-timeout.test.ts
│   │   ├── llm-clients/          # LLM 客户端测试
│   │   │   └── clients/
│   │   │       ├── factory.test.ts
│   │   │       └── image-factory.test.ts
│   │   └── cloudflare/           # Cloudflare 服务测试
│   │       └── *.test.ts
│   │
│   ├── client/                   # 前端测试（可选）
│   │   ├── hooks/                # React Hooks 测试
│   │   │   └── use-*.test.ts
│   │   ├── components/           # 组件测试（如需要）
│   │   │   └── *.test.tsx
│   │   └── lib/                  # 客户端工具函数测试
│   │       └── *.test.ts
│   │
│   └── shared/                   # 共享代码测试（可选）
│       ├── utils/                # 共享工具函数测试
│       └── constants/            # 常量验证测试
│
└── [源码目录]
    ├── api/
    ├── client/
    ├── services/
    └── shared/
```

## 组织原则

### 1. 镜像源码结构

**原则**：测试目录结构应镜像对应的源码目录结构。

```
源码：src/api/routes/portrait.ts
测试：src/__tests__/api/routes/portrait.test.ts

源码：src/services/github/score.ts
测试：src/__tests__/services/github/score.test.ts
```

**优势**：
- 易于定位对应的测试文件
- 保持项目结构一致性
- 便于维护和理解

### 2. 统一测试目录

**原则**：所有测试文件放在 `src/__tests__/` 目录下，不采用与源码同目录的 `*.test.ts` 方式。

**原因**：
- 避免测试文件混入源码目录
- 便于配置测试文件排除规则
- 清晰的源码/测试分离

### 3. 测试文件命名

**规范**：
- 单元测试：`*.test.ts` 或 `*.test.tsx`（React 组件）
- 集成测试：`*.integration.test.ts`（如需要）
- E2E 测试：`*.e2e.test.ts`（如需要）

**示例**：
```
✅ src/__tests__/api/routes/portrait-timeout.test.ts
✅ src/__tests__/services/github/score.test.ts
✅ src/__tests__/client/hooks/use-portrait.test.tsx
❌ src/__tests__/api/routes/portrait-timeout.spec.ts
❌ src/__tests__/api/routes/portraitTimeout.test.ts
```

## 测试类型与放置位置

### 单元测试（Unit Tests）

**位置**：`src/__tests__/` 下对应源码目录

**覆盖范围**：
- ✅ 纯函数（无副作用）
- ✅ 业务逻辑函数
- ✅ 工具函数
- ✅ 状态管理逻辑（Zustand stores）
- ✅ React Hooks（使用 `@testing-library/react-hooks`）

**示例**：
```typescript
// src/services/github/score.ts
export function calculateScore(data: GitHubData): number { ... }

// src/__tests__/services/github/score.test.ts
describe("calculateScore", () => { ... })
```

### API 路由测试

**位置**：`src/__tests__/api/routes/`

**测试内容**：
- 请求/响应格式
- 参数验证
- 权限检查
- 错误处理

**Mock 策略**：
- Mock Cloudflare 环境（D1, KV, R2）
- Mock 服务层依赖
- 使用 Hono 测试工具

**示例**：
```typescript
// src/__tests__/api/routes/portrait-timeout.test.ts
import { describe, it, expect } from "vitest";
import { createMockContext } from "../setup";

describe("POST /api/portrait/timeout", () => {
  it("should detect timeout correctly", async () => {
    const ctx = createMockContext();
    // ... 测试逻辑
  });
});
```

### 服务层测试

**位置**：`src/__tests__/services/`

**测试内容**：
- 业务逻辑正确性
- 数据转换
- 算法实现
- 边界条件

**Mock 策略**：
- Mock 外部 API（GitHub API, LLM API）
- Mock 数据库操作（Drizzle ORM）
- Mock Cloudflare 服务（KV, R2）

**示例**：
```typescript
// src/__tests__/services/github/score.test.ts
describe("calculateScore", () => {
  it("should calculate score correctly", () => {
    const data = { commits: 100, stars: 50 };
    expect(calculateScore(data)).toBe(150);
  });
});
```

### 前端测试（可选）

**位置**：`src/__tests__/client/`

**测试内容**：
- React Hooks 逻辑
- 工具函数
- 状态管理（Zustand stores）
- 组件渲染（如需要，使用 `@testing-library/react`）

**注意**：
- 优先测试业务逻辑，而非 UI 细节
- 使用 `vitest` + `@testing-library/react` 进行组件测试
- 避免过度测试样式和布局

**示例**：
```typescript
// src/__tests__/client/hooks/use-portrait.test.ts
import { renderHook } from "@testing-library/react";
import { usePortrait } from "@/hooks/use-portrait";

describe("usePortrait", () => {
  it("should fetch portrait data", async () => {
    const { result } = renderHook(() => usePortrait("user-1"));
    // ... 测试逻辑
  });
});
```

## Vitest 配置

当前配置（`vitest.config.ts`）：

```typescript
export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    include: ["src/__tests__/**/*.test.ts"],  // 匹配所有测试文件
    exclude: ["node_modules", "dist"],
    setupFiles: ["src/__tests__/setup.ts"],   // 全局设置
  },
});
```

## 测试工具和辅助函数

### 全局设置文件

**位置**：`src/__tests__/setup.ts`

**内容**：
- 全局 Mock 配置
- 测试工具函数
- 测试环境初始化

**示例**：
```typescript
// src/__tests__/setup.ts
export const createMockContext = () => ({
  env: {
    DB: {} as D1Database,
    KV: {} as KVNamespace,
    // ...
  },
});
```

### 测试辅助函数

**建议**：在 `src/__tests__/` 下创建 `helpers/` 或 `utils/` 目录存放测试辅助函数。

```
src/__tests__/
├── helpers/
│   ├── mock-db.ts          # 数据库 Mock 工具
│   ├── mock-kv.ts          # KV Mock 工具
│   └── mock-api.ts         # API Mock 工具
└── fixtures/
    └── test-data.ts        # 测试数据
```

## 覆盖率配置

当前覆盖率配置（`vitest.config.ts`）：

```typescript
coverage: {
  include: [
    "src/services/github/score.ts",
    "src/api/utils/response.ts",
    "src/services/ai-analysis/**/*.ts",
    "src/services/portrait/**/*.ts",
  ],
}
```

Coverage thresholds are not enforced in CI; use the report to track high-value modules over time.

### Test scripts

| Command | Description |
| ------- | ----------- |
| `yarn test` | Run all tests once (CI-friendly) |
| `yarn test:watch` | Run tests in watch mode during development |
| `yarn test:ci` | Run all tests with coverage report |
| `yarn test:gaze-timing` | Opt-in Gaze stage timing integration test |

**原则**：
- 优先覆盖核心业务逻辑
- 工具函数和类型定义可降低覆盖率要求
- 前端组件测试覆盖率可选

## 最佳实践

### 1. 测试文件组织

✅ **推荐**：
```
src/__tests__/api/routes/portrait.test.ts
src/__tests__/services/github/score.test.ts
```

❌ **不推荐**：
```
src/api/routes/portrait.test.ts  # 测试文件混入源码
src/__tests__/portrait.test.ts  # 扁平结构，难以定位
```

### 2. 测试命名

✅ **推荐**：
```typescript
describe("calculateScore", () => {
  it("should return correct score for valid input", () => { ... });
  it("should handle empty data", () => { ... });
});
```

❌ **不推荐**：
```typescript
describe("test", () => {
  it("test1", () => { ... });
});
```

### 3. Mock 策略

✅ **推荐**：在测试文件顶部集中 Mock
```typescript
vi.mock("@/services/github/api");
vi.mock("drizzle-orm/d1");
```

❌ **不推荐**：在测试用例中分散 Mock

### 4. 测试数据

✅ **推荐**：使用 Fixtures
```typescript
// src/__tests__/fixtures/github-data.ts
export const mockGitHubData = { commits: 100, stars: 50 };
```

❌ **不推荐**：在测试用例中硬编码数据

## 总结

### 核心原则

1. **统一目录**：所有测试放在 `src/__tests__/`
2. **镜像结构**：测试目录结构镜像源码结构
3. **命名规范**：使用 `*.test.ts` 后缀
4. **类型分离**：单元测试、集成测试、E2E 测试明确区分

### 目录映射表

| 源码位置 | 测试位置 |
|---------|---------|
| `src/api/routes/*.ts` | `src/__tests__/api/routes/*.test.ts` |
| `src/services/*/*.ts` | `src/__tests__/services/*/*.test.ts` |
| `src/client/hooks/use-*.ts` | `src/__tests__/client/hooks/use-*.test.ts` |
| `src/client/lib/*.ts` | `src/__tests__/client/lib/*.test.ts` |

### 当前状态

✅ 已采用统一测试目录 `src/__tests__/`
✅ 已按源码结构组织测试文件
✅ 已配置 Vitest 和覆盖率
✅ 已有测试设置文件 `setup.ts`

### 后续建议

1. 补充前端测试（Hooks、工具函数）
2. 添加测试辅助函数目录（`helpers/`、`fixtures/`）
3. 考虑集成测试目录（如需要）
4. 完善测试文档和示例

