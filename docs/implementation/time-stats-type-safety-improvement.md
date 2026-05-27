# TimeStats 类型安全改进

## 概述

完善了 `TimeStatsData` 相关的类型定义，添加了类型守卫和规范化函数，确保数据结构准确反映实际数据格式，避免类型不匹配导致的运行时错误。

## 问题背景

在排查增强指标分析项未显示的问题时，发现：

1. **GitHub API 可能返回非数组格式**：当 API 返回 202 Accepted（数据计算中）时，`commitActivity` 和 `codeFrequency` 可能是对象 `{}` 而不是数组（legacy `contributors` 同理）
2. **类型定义不准确**：原类型定义假设这些字段始终是数组，但实际数据可能不符合
3. **缺少运行时验证**：没有类型守卫函数来验证数据格式

## 2026-05 更新：code_frequency

- Fetch 流程第三步改为 `GET /stats/code_frequency`，存储为 `TimeStatsData.codeFrequency`（`[unixWeek, additions, deletions][]`）。
- 行数类 analyzer 优先读 `codeFrequency`；legacy `contributors.weeks` 仍作 fallback。
- `isTimeStatsData` 校验 `codeFrequency` 数组；`normalizeTimeStatsData` 缺省补 `[]`。
- Legacy fetch job endpoint `contributors` 在加载时映射为 `code_frequency`。

### 1. 新增类型定义

在 `src/shared/types/core/github.ts` 中新增：

#### 子类型定义

```typescript
export interface CommitActivityWeek {
  week: number;
  days: number[];
  total: number;
}

export interface ContributorWeek {
  w: number;
  a: number;
  d: number;
  c: number;
}

export interface ContributorStats {
  author: { login: string; id: number; avatarUrl: string };
  total: number;
  weeks: ContributorWeek[];
}
```

#### 原始数据类型

```typescript
export interface RawTimeStatsData {
  repository: string;
  punchCard?: Array<[number, number, number]> | null;
  commitActivity?: CommitActivityWeek[] | Record<string, unknown> | null;
  contributors?: ContributorStats[] | Record<string, unknown> | null;
}
```

`RawTimeStatsData` 用于表示从 API 获取的原始数据，允许 `contributors` 和 `commitActivity` 可能是对象。

### 2. 类型守卫函数

添加了完整的类型守卫函数：

- `isCommitActivityWeek(value: unknown): value is CommitActivityWeek`
- `isContributorWeek(value: unknown): value is ContributorWeek`
- `isContributorStats(value: unknown): value is ContributorStats`
- `isTimeStatsData(value: unknown): value is TimeStatsData`

### 3. 规范化函数

#### `normalizeTimeStatsData(rawData: RawTimeStatsData): TimeStatsData`

将原始数据（可能包含对象格式）转换为标准的 `TimeStatsData` 格式：

- 确保 `contributors` 和 `commitActivity` 始终是数组
- 过滤无效数据
- 处理 null/undefined 值

#### `normalizeTimeStatsDataArray(rawDataArray: RawTimeStatsData[]): TimeStatsData[]`

批量规范化数据数组。

### 4. 代码更新

#### 数据获取层 (`extended-fetch.ts`)

- 使用 `RawTimeStatsData` 类型接收 API 响应
- 使用 `normalizeTimeStatsData` 规范化数据
- 检查响应状态码，跳过 202 Accepted

#### 数据存储层 (`extended-service.ts`)

- 在 `deserializeExtendedData` 中使用规范化函数
- 在增量更新时规范化现有数据

#### 分析器层 (`algorithm-analyzers.ts`)

- 添加向后兼容处理
- 当字段是对象时，使用空数组而不是崩溃

## 类型系统优势

### 1. 类型安全

- **编译时检查**：TypeScript 编译器可以检测类型不匹配
- **运行时验证**：类型守卫函数确保数据格式正确
- **明确的类型边界**：区分原始数据和规范化数据

### 2. 开发体验

- **IDE 自动补全**：准确的类型定义提供更好的代码提示
- **错误预防**：类型系统帮助开发者避免常见错误
- **文档作用**：类型定义本身就是最好的文档

### 3. 维护性

- **单一数据源**：类型定义集中管理，易于维护
- **向后兼容**：规范化函数处理旧数据格式
- **可扩展性**：新增字段时只需更新类型定义

## 使用示例

### 数据获取

```typescript
// 从 API 获取原始数据
const rawData: RawTimeStatsData = await fetchFromAPI();

// 规范化数据
const normalizedData = normalizeTimeStatsData(rawData);

// 现在可以安全使用
normalizedData.contributors.forEach(contributor => {
  // TypeScript 知道 contributor 是 ContributorStats 类型
  contributor.weeks.forEach(week => {
    // TypeScript 知道 week 是 ContributorWeek 类型
    console.log(week.a, week.d);
  });
});
```

### 类型守卫

```typescript
function processTimeStats(data: unknown) {
  if (isTimeStatsData(data)) {
    // TypeScript 知道 data 是 TimeStatsData 类型
    data.contributors.forEach(/* ... */);
  } else {
    // 处理无效数据
    console.error("Invalid time stats data");
  }
}
```

## 迁移指南

### 现有代码更新

1. **数据获取**：使用 `RawTimeStatsData` 接收 API 响应，然后规范化
2. **数据存储**：在反序列化时使用规范化函数
3. **数据分析**：使用类型守卫验证数据格式

### 向后兼容

- 规范化函数自动处理旧数据格式（对象 → 数组）
- 分析器代码添加了兼容性检查
- 不会破坏现有功能

## 测试建议

1. **单元测试**：测试类型守卫函数
2. **集成测试**：测试数据规范化流程
3. **边界测试**：测试空数据、对象格式数据等边界情况

## 相关文件

- `src/shared/types/core/github.ts` - 类型定义
- `src/services/github/extended-fetch.ts` - 数据获取
- `src/services/github/extended-service.ts` - 数据存储
- `src/services/ai-analysis/analyzers/algorithm-analyzers.ts` - 数据分析

## 总结

通过完善类型定义、添加类型守卫和规范化函数，我们建立了一个类型安全的数据处理流程，能够：

1. **准确反映数据结构**：类型定义与实际数据格式一致
2. **预防运行时错误**：类型守卫和规范化函数确保数据格式正确
3. **提升开发效率**：IDE 自动补全和类型检查帮助开发者编写正确代码
4. **保持向后兼容**：规范化函数处理旧数据格式

这些改进确保了类型系统能够正确指导业务开发，避免类似的数据格式问题。

