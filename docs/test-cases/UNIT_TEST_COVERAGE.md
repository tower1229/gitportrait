# 生图超时处理与重试机制 - 单元测试覆盖分析

## 概述

本文档分析测试用例文档中哪些部分可以用单元测试覆盖，以及建议的测试实现方式。

## 单元测试 vs 集成测试 vs E2E 测试

### 单元测试适合的场景

- ✅ 纯函数逻辑（无副作用）
- ✅ 业务逻辑计算（可 mock 依赖）
- ✅ 边界条件判断
- ✅ 错误处理逻辑
- ✅ 工具函数

### 不适合单元测试的场景

- ❌ 需要真实数据库操作
- ❌ 需要真实 HTTP 请求
- ❌ 需要完整的前后端交互
- ❌ 需要真实的分布式锁机制

---

## 可用单元测试覆盖的测试用例

### 1. 后端超时检测逻辑 ✅

#### TC-BE-002: status 接口超时检测 - 正常情况（未超时）

**适用性：** ✅ **高优先级**

**测试目标：** `checkImageGenerationTimeout` 函数

**测试内容：**

- 输入：`generating_image` 状态，`imageGenerationStartedAt` 为 10 秒前
- 预期：`isTimeout: false`，`elapsed` 约 10000ms，状态不更新

**实现建议：**

```typescript
// src/__tests__/api/routes/portrait-timeout.test.ts
describe("checkImageGenerationTimeout", () => {
  it("returns isTimeout: false when elapsed < threshold", async () => {
    const portrait = {
      id: "test-id",
      status: "generating_image",
      imageGenerationStartedAt: Date.now() - 10000, // 10秒前
    };

    const result = await checkImageGenerationTimeout(portrait, mockDb);

    expect(result.isTimeout).toBe(false);
    expect(result.elapsed).toBeGreaterThan(9000);
    expect(result.elapsed).toBeLessThan(11000);
    expect(result.timeoutThreshold).toBe(30000);
  });
});
```

#### TC-BE-003: status 接口超时检测 - 超时情况（已超时）

**适用性：** ✅ **高优先级**

**测试目标：** `checkImageGenerationTimeout` 函数

**测试内容：**

- 输入：`generating_image` 状态，`imageGenerationStartedAt` 为 35 秒前
- 预期：`isTimeout: true`，自动更新状态为 `failed`

**实现建议：**

```typescript
it("returns isTimeout: true and updates status when elapsed > threshold", async () => {
  const portrait = {
    id: "test-id",
    status: "generating_image",
    imageGenerationStartedAt: Date.now() - 35000, // 35秒前
  };

  const mockDb = createMockDb();
  const result = await checkImageGenerationTimeout(portrait, mockDb);

  expect(result.isTimeout).toBe(true);
  expect(result.elapsed).toBeGreaterThan(34000);
  expect(result.portrait?.status).toBe("failed");
  // 验证数据库更新被调用
});
```

#### TC-BE-004: status 接口超时检测 - imageGenerationStartedAt 为 NULL

**适用性：** ✅ **高优先级**

**测试内容：**

- 输入：`generating_image` 状态，`imageGenerationStartedAt` 为 NULL
- 预期：不执行超时检测，返回默认值

**实现建议：**

```typescript
it("skips timeout check when imageGenerationStartedAt is null", async () => {
  const portrait = {
    id: "test-id",
    status: "generating_image",
    imageGenerationStartedAt: null,
  };

  const result = await checkImageGenerationTimeout(portrait, mockDb);

  expect(result.isTimeout).toBe(false);
  expect(result.startedAt).toBeUndefined();
  expect(result.elapsed).toBeUndefined();
});
```

#### TC-EDGE-003: 超时阈值边界值（恰好 30 秒）

**适用性：** ✅ **高优先级**

**测试内容：**

- 输入：`imageGenerationStartedAt` 为恰好 30 秒前
- 预期：`isTimeout: false`（因为 `elapsed <= threshold`）

**实现建议：**

```typescript
it("returns isTimeout: false when elapsed equals threshold", async () => {
  const portrait = {
    id: "test-id",
    status: "generating_image",
    imageGenerationStartedAt: Date.now() - 30000, // 恰好30秒
  };

  const result = await checkImageGenerationTimeout(portrait, mockDb);

  expect(result.isTimeout).toBe(false);
  expect(result.elapsed).toBeGreaterThanOrEqual(29990);
  expect(result.elapsed).toBeLessThanOrEqual(30010);
});
```

#### TC-EDGE-004: 超时阈值边界值（30 秒 + 1 毫秒）

**适用性：** ✅ **高优先级**

**测试内容：**

- 输入：`imageGenerationStartedAt` 为 30 秒 + 1 毫秒前
- 预期：`isTimeout: true`

**实现建议：**

```typescript
it("returns isTimeout: true when elapsed exceeds threshold by 1ms", async () => {
  const portrait = {
    id: "test-id",
    status: "generating_image",
    imageGenerationStartedAt: Date.now() - 30001, // 30秒 + 1毫秒
  };

  const result = await checkImageGenerationTimeout(portrait, mockDb);

  expect(result.isTimeout).toBe(true);
  expect(result.elapsed).toBeGreaterThan(30000);
});
```

#### TC-EDGE-001: imageGenerationStartedAt 字段为 NULL 的情况

**适用性：** ✅ **已覆盖**（与 TC-BE-004 相同）

---

### 2. 状态恢复逻辑 ✅

#### TC-RS-001: 状态恢复 - done 状态直接返回

**适用性：** ✅ **中优先级**

**测试目标：** `PortraitImageService.generateImage` 中的状态检查逻辑

**测试内容：**

- 输入：`source: "portraitId"`，portrait 状态为 `done`
- 预期：直接返回，不获取锁，不执行生成逻辑

**实现建议：**

```typescript
// src/__tests__/services/portrait/image-service-state-recovery.test.ts
describe("generateImage - state recovery", () => {
  it("returns immediately when status is done", async () => {
    const mockPortrait = {
      id: "test-id",
      status: "done",
      imageGenerationStartedAt: null,
    };

    const service = createPortraitImageService(mockDb, mockKV, mockR2);
    const result = await service.generateImage(
      {
        source: "portraitId",
        portraitId: "test-id",
      },
      userId,
      isPro
    );

    expect(result.status).toBe("done");
    // 验证锁没有被获取
    expect(mockKV.get).not.toHaveBeenCalled();
  });
});
```

#### TC-RS-002: 状态恢复 - failed 状态直接返回

**适用性：** ✅ **中优先级**（与 TC-RS-001 类似）

#### TC-RS-003: 状态恢复 - generating_image 状态且任务已中断

**适用性：** ⚠️ **需要 mock 分布式锁和数据库**

**测试内容：**

- 输入：`generating_image` 状态，`imageGenerationStartedAt` 为 35 秒前
- 预期：允许重试，直接进入图片生成

**实现建议：**

```typescript
it("allows retry when task is interrupted (exceeded 30s)", async () => {
  const mockPortrait = {
    id: "test-id",
    status: "generating_image",
    imageGenerationStartedAt: Date.now() - 35000,
  };

  const service = createPortraitImageService(mockDb, mockKV, mockR2);
  // Mock 数据库查询
  mockDb.select.mockResolvedValue([mockPortrait]);
  // Mock 锁释放和获取
  mockKV.get.mockResolvedValue(null); // 锁已过期

  const result = await service.generateImage(
    {
      source: "portraitId",
      portraitId: "test-id",
    },
    userId,
    isPro
  );

  expect(result.canResume).toBe(true);
  expect(result.resumeFrom).toBe("image");
});
```

#### TC-RS-004: 状态恢复 - generating_image 状态但任务可能仍在运行

**适用性：** ⚠️ **需要 mock 分布式锁**

**测试内容：**

- 输入：`generating_image` 状态，`imageGenerationStartedAt` 为 10 秒前，锁被占用
- 预期：返回 429 错误

---

### 3. 前端超时检测逻辑 ✅

#### TC-FE-001: 优先使用后端 isTimeout 字段

**适用性：** ✅ **高优先级**

**测试目标：** `usePortrait` hook 中的超时检测逻辑

**测试内容：**

- 输入：后端返回 `isTimeout: true`
- 预期：前端立即显示超时提示，停止轮询

**实现建议：**

```typescript
// src/__tests__/client/hooks/use-portrait-timeout.test.ts
import { renderHook, waitFor } from "@testing-library/react";
import { usePortrait } from "@/client/hooks/use-portrait";

describe("usePortrait - timeout detection", () => {
  it("shows timeout error when backend returns isTimeout: true", async () => {
    const mockStatusData = {
      portraitId: "test-id",
      status: "generating_image",
      isTimeout: true,
      elapsed: 35000,
      timeoutThreshold: 30000,
    };

    // Mock API 调用
    mockApiGet.mockResolvedValue(mockStatusData);

    const { result } = renderHook(() => usePortrait());

    await waitFor(() => {
      expect(result.current.generationError).toBe("生图超时，请重试");
      expect(result.current.isGenerating).toBe(false);
    });
  });
});
```

#### TC-FE-002: 兜底检测 - 后端未返回 isTimeout

**适用性：** ✅ **高优先级**

**测试内容：**

- 输入：后端未返回 `isTimeout`，但 `elapsed > timeoutThreshold`
- 预期：前端执行兜底检测，显示超时提示

**实现建议：**

```typescript
it("uses fallback detection when backend doesn't return isTimeout", async () => {
  const mockStatusData = {
    portraitId: "test-id",
    status: "generating_image",
    startedAt: Date.now() - 35000,
    elapsed: 35000,
    timeoutThreshold: 30000,
    // 注意：没有 isTimeout 字段
  };

  mockApiGet.mockResolvedValue(mockStatusData);

  const { result } = renderHook(() => usePortrait());

  await waitFor(() => {
    expect(result.current.generationError).toBe("生图超时，请重试");
  });
});
```

#### TC-FE-003: 兜底检测 - 正常情况（未超时）

**适用性：** ✅ **高优先级**

**测试内容：**

- 输入：后端未返回 `isTimeout`，但 `elapsed < timeoutThreshold`
- 预期：继续轮询，不显示超时提示

---

### 4. 工具函数和计算逻辑 ✅

#### 超时计算逻辑

**适用性：** ✅ **高优先级**

**测试目标：** 计算 `elapsed` 时间的逻辑

**测试内容：**

- 验证时间计算准确性
- 验证边界条件处理

**实现建议：**

```typescript
// src/__tests__/api/routes/portrait-timeout-utils.test.ts
describe("calculateElapsedTime", () => {
  it("calculates elapsed time correctly", () => {
    const startedAt = Date.now() - 10000; // 10秒前
    const elapsed = Date.now() - startedAt;

    expect(elapsed).toBeGreaterThanOrEqual(9990);
    expect(elapsed).toBeLessThanOrEqual(10010);
  });

  it("handles null startedAt", () => {
    const startedAt = null;
    const elapsed = startedAt ? Date.now() - startedAt : undefined;

    expect(elapsed).toBeUndefined();
  });
});
```

---

## 不适合单元测试的测试用例

### 需要集成测试的用例

#### TC-BE-001: 记录 imageGenerationStartedAt 字段

**原因：** 需要真实的数据库操作

#### TC-BE-005: 接口返回字段一致性

**原因：** 需要完整的 API 端点测试

#### TC-BE-006: generating_prompt 状态超时检测

**原因：** 涉及完整的 API 逻辑

### 需要 E2E 测试的用例

#### TC-FE-004: 超时后显示重试按钮

**原因：** 需要真实的 UI 交互

#### TC-RS-007: 页面刷新后状态恢复

**原因：** 需要完整的浏览器环境

#### TC-RT-001 至 TC-RT-003: 重试按钮相关测试

**原因：** 需要真实的用户交互流程

#### TC-INT-001, TC-INT-002: 完整流程测试

**原因：** 需要端到端的系统测试

### 需要集成测试的用例

#### TC-ERR-001 至 TC-ERR-003: 错误处理测试

**原因：** 需要真实的 API 和数据库交互

#### TC-PERF-001, TC-PERF-002: 性能测试

**原因：** 需要真实的系统环境

---

## 单元测试优先级建议

### 🔴 高优先级（必须实现）

1. **超时检测核心逻辑** (TC-BE-002, TC-BE-003, TC-BE-004)

   - `checkImageGenerationTimeout` 函数的所有分支
   - 边界条件测试 (TC-EDGE-003, TC-EDGE-004)

2. **前端超时检测逻辑** (TC-FE-001, TC-FE-002, TC-FE-003)
   - `usePortrait` hook 中的超时检测
   - 兜底检测逻辑

### 🟡 中优先级（建议实现）

3. **状态恢复核心逻辑** (TC-RS-001, TC-RS-002)

   - 状态检查逻辑（done/failed 直接返回）

4. **工具函数**
   - 时间计算函数
   - 状态判断函数

### 🟢 低优先级（可选实现）

5. **复杂的状态恢复逻辑** (TC-RS-003, TC-RS-004)
   - 需要大量 mock，可以优先用集成测试覆盖

---

## 测试文件组织建议

```
src/__tests__/
├── api/
│   └── routes/
│       └── portrait-timeout.test.ts          # 超时检测函数单元测试
├── services/
│   └── portrait/
│       └── image-service-state-recovery.test.ts  # 状态恢复逻辑单元测试
└── client/
    └── hooks/
        └── use-portrait-timeout.test.ts      # 前端超时检测单元测试
```

---

## 总结

**可用单元测试覆盖的测试用例：** 约 12-15 个核心测试用例

**重点覆盖：**

- ✅ 超时检测计算逻辑（100% 覆盖）
- ✅ 前端超时检测逻辑（100% 覆盖）
- ✅ 状态恢复的基础判断逻辑（部分覆盖）

**不建议用单元测试：**

- ❌ 需要真实数据库的测试
- ❌ 需要完整 API 端点的测试
- ❌ 需要 UI 交互的测试
- ❌ 需要完整流程的测试

建议优先实现高优先级的单元测试，确保核心业务逻辑的正确性，然后用集成测试和 E2E 测试覆盖完整的流程。
