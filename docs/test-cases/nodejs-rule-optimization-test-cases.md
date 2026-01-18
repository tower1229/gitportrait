# Node.js 规则优化测试用例

| 属性     | 值                                         |
| -------- | ------------------------------------------ |
| 版本     | 1.0                                        |
| 状态     | 测试用例                                   |
| 创建日期 | 2025-01-15                                 |
| 关联 PRD | 2025-12-26-nodejs-rule-optimization-prd.md |

---

## 1. 测试目标

验证 Node.js 规则优化后的正确性，确保：

1. 纯前端项目不再被误判为 Node.js
2. 真正的 Node.js 服务项目仍能正确检测
3. `any_of` 规则模型正常工作
4. 缓存服务正确检查 `taxonomyVersion`

---

## 2. 前端项目不应检测到 Node.js

### TC-1: React SPA 项目

**描述：** 纯 React SPA 项目（只有 react、react-dom），不应检测到 Node.js

**输入：**

```json
{
  "dependencies": ["react", "react-dom"],
  "devDependencies": ["vite", "@vitejs/plugin-react"],
  "filePaths": ["package.json", "src/App.tsx", "vite.config.ts"]
}
```

**预期结果：**

- ❌ 不检测到 Node.js
- ✅ 检测到 React

**优先级：** 必须

---

### TC-2: Vue SPA 项目

**描述：** 纯 Vue SPA 项目（只有 vue），不应检测到 Node.js

**输入：**

```json
{
  "dependencies": ["vue"],
  "devDependencies": ["vite", "@vitejs/plugin-vue"],
  "filePaths": ["package.json", "src/App.vue", "vite.config.ts"]
}
```

**预期结果：**

- ❌ 不检测到 Node.js
- ✅ 检测到 Vue

**优先级：** 必须

---

### TC-3: Vite 前端项目

**描述：** 使用 Vite 的前端项目（无后端框架），不应检测到 Node.js

**输入：**

```json
{
  "dependencies": ["react", "react-dom"],
  "devDependencies": ["vite"],
  "filePaths": ["package.json", "vite.config.ts", "index.html"]
}
```

**预期结果：**

- ❌ 不检测到 Node.js
- ✅ 检测到 React

**优先级：** 必须

---

### TC-4: Next.js 前端项目（无 API）

**描述：** Next.js 项目但无 API 路由，不应检测到 Node.js

**输入：**

```json
{
  "dependencies": ["next", "react", "react-dom"],
  "devDependencies": ["typescript"],
  "filePaths": ["package.json", "next.config.js", "pages/index.tsx"]
}
```

**预期结果：**

- ❌ 不检测到 Node.js（因为 Next.js 前端项目通常不需要 Node.js 运行时证据）
- ✅ 检测到 Next.js

**优先级：** 应该

---

## 3. 后端项目应检测到 Node.js

### TC-5: Express 项目

**描述：** 使用 Express 框架的项目应检测到 Node.js

**输入：**

```json
{
  "dependencies": ["express"],
  "devDependencies": ["typescript"],
  "filePaths": ["package.json", "src/index.ts"]
}
```

**预期结果：**

- ✅ 检测到 Node.js
- ✅ 匹配条件：`dependencies_any: express`

**优先级：** 必须

---

### TC-6: Fastify 项目

**描述：** 使用 Fastify 框架的项目应检测到 Node.js

**输入：**

```json
{
  "dependencies": ["fastify"],
  "devDependencies": ["typescript"],
  "filePaths": ["package.json", "src/server.ts"]
}
```

**预期结果：**

- ✅ 检测到 Node.js
- ✅ 匹配条件：`dependencies_any: fastify`

**优先级：** 必须

---

### TC-7: NestJS 项目

**描述：** 使用 NestJS 框架的项目应检测到 Node.js

**输入：**

```json
{
  "dependencies": ["@nestjs/core", "@nestjs/common"],
  "devDependencies": ["typescript"],
  "filePaths": ["package.json", "src/main.ts"]
}
```

**预期结果：**

- ✅ 检测到 Node.js
- ✅ 匹配条件：`dependencies_any: @nestjs/core`

**优先级：** 必须

---

### TC-8: Koa 项目

**描述：** 使用 Koa 框架的项目应检测到 Node.js

**输入：**

```json
{
  "dependencies": ["koa"],
  "devDependencies": ["typescript"],
  "filePaths": ["package.json", "src/app.ts"]
}
```

**预期结果：**

- ✅ 检测到 Node.js
- ✅ 匹配条件：`dependencies_any: koa`

**优先级：** 必须

---

### TC-9: Hono 项目

**描述：** 使用 Hono 框架的项目应检测到 Node.js

**输入：**

```json
{
  "dependencies": ["hono"],
  "devDependencies": ["typescript"],
  "filePaths": ["package.json", "src/index.ts"]
}
```

**预期结果：**

- ✅ 检测到 Node.js
- ✅ 匹配条件：`dependencies_any: hono`

**优先级：** 必须

---

## 4. CLI 项目应检测到 Node.js

### TC-10: Commander 项目

**描述：** 使用 Commander.js 的项目应检测到 Node.js

**输入：**

```json
{
  "dependencies": ["commander"],
  "devDependencies": ["typescript"],
  "filePaths": ["package.json", "src/cli.ts"]
}
```

**预期结果：**

- ✅ 检测到 Node.js
- ✅ 匹配条件：`dependencies_any: commander`

**优先级：** 必须

---

### TC-11: Oclif 项目

**描述：** 使用 Oclif CLI 框架的项目应检测到 Node.js

**输入：**

```json
{
  "dependencies": ["oclif"],
  "devDependencies": ["typescript"],
  "filePaths": ["package.json", "src/commands/index.ts"]
}
```

**预期结果：**

- ✅ 检测到 Node.js
- ✅ 匹配条件：`dependencies_any: oclif`

**优先级：** 必须

---

## 5. 入口文件项目应检测到 Node.js

### TC-12: server.js 入口文件

**描述：** 存在 server.js 入口文件的项目应检测到 Node.js

**输入：**

```json
{
  "dependencies": ["express"],
  "devDependencies": [],
  "filePaths": ["package.json", "server.js"]
}
```

**预期结果：**

- ✅ 检测到 Node.js
- ✅ 匹配条件：`files_exist: server.js`

**优先级：** 必须

---

### TC-13: server.ts 入口文件

**描述：** 存在 server.ts 入口文件的项目应检测到 Node.js

**输入：**

```json
{
  "dependencies": [],
  "devDependencies": ["typescript"],
  "filePaths": ["package.json", "server.ts"]
}
```

**预期结果：**

- ✅ 检测到 Node.js
- ✅ 匹配条件：`files_exist: server.ts`

**优先级：** 必须

---

### TC-14: app.js 入口文件

**描述：** 存在 app.js 入口文件的项目应检测到 Node.js

**输入：**

```json
{
  "dependencies": [],
  "devDependencies": [],
  "filePaths": ["package.json", "app.js"]
}
```

**预期结果：**

- ✅ 检测到 Node.js
- ✅ 匹配条件：`files_exist: app.js`

**优先级：** 必须

---

### TC-15: app.ts 入口文件

**描述：** 存在 app.ts 入口文件的项目应检测到 Node.js

**输入：**

```json
{
  "dependencies": [],
  "devDependencies": ["typescript"],
  "filePaths": ["package.json", "app.ts"]
}
```

**预期结果：**

- ✅ 检测到 Node.js
- ✅ 匹配条件：`files_exist: app.ts`

**优先级：** 必须

---

## 6. 边界条件测试

### TC-16: 仅存在 index.js/ts 不应检测到 Node.js

**描述：** 仅存在 index.js 或 index.ts 的项目不应检测到 Node.js（已明确排除）

**输入：**

```json
{
  "dependencies": [],
  "devDependencies": [],
  "filePaths": ["package.json", "index.js"]
}
```

**预期结果：**

- ❌ 不检测到 Node.js（index.js 不在证据列表中）

**优先级：** 必须

---

### TC-17: 多个条件组同时匹配（第一个命中策略）

**描述：** 如果项目同时包含 express 和 server.js，应只使用第一个匹配的条件组

**输入：**

```json
{
  "dependencies": ["express"],
  "devDependencies": [],
  "filePaths": ["package.json", "server.js"]
}
```

**预期结果：**

- ✅ 检测到 Node.js
- ✅ 匹配条件：`dependencies_any: express`（第一个匹配组）
- ❌ 不使用 `files_exist: server.js` 的结果（第二个匹配组被忽略）

**优先级：** 必须

---

### TC-18: any_of 与 conditions 互斥验证

**描述：** 规则定义中同时存在 `conditions` 和 `any_of` 应验证失败

**输入规则定义：**

```json
{
  "id": "test_rule",
  "signal": {
    "name": "Test",
    "category": "test",
    "taxonomyVersion": "1.1.0"
  },
  "conditions": {
    "dependencies_any": ["test"]
  },
  "any_of": [
    {
      "dependencies_any": ["test"]
    }
  ]
}
```

**预期结果：**

- ❌ 规则验证失败
- ✅ 错误信息包含 "conditions and any_of cannot both be defined"

**优先级：** 必须

---

### TC-19: any_of 为空数组验证

**描述：** `any_of` 为空数组应验证失败

**输入规则定义：**

```json
{
  "id": "test_rule",
  "signal": {
    "name": "Test",
    "category": "test",
    "taxonomyVersion": "1.1.0"
  },
  "any_of": []
}
```

**预期结果：**

- ❌ 规则验证失败
- ✅ 错误信息包含 "any_of: Must be a non-empty array"

**优先级：** 必须

---

## 7. 缓存服务测试

### TC-20: taxonomyVersion 版本不匹配时缓存失效

**描述：** 当缓存的 `taxonomyVersion` 与当前版本不匹配时，应自动失效

**前置条件：**

- 缓存中存在 `taxonomyVersion: "1.0.0"` 的缓存数据

**操作：**

- 当前规则配置的 `taxonomyVersion` 为 `"1.1.0"`
- 调用 `cacheService.get(userId, extendedDataVersion, analysisVersion, "1.1.0")`

**预期结果：**

- ✅ 缓存被删除（调用 `invalidate`）
- ✅ 返回 `null`（缓存失效，需要重新计算）

**优先级：** 必须

---

### TC-21: taxonomyVersion 版本匹配时缓存命中

**描述：** 当缓存的 `taxonomyVersion` 与当前版本匹配时，应正常返回缓存

**前置条件：**

- 缓存中存在 `taxonomyVersion: "1.1.0"` 的缓存数据

**操作：**

- 当前规则配置的 `taxonomyVersion` 为 `"1.1.0"`
- 调用 `cacheService.get(userId, extendedDataVersion, analysisVersion, "1.1.0")`

**预期结果：**

- ✅ 返回缓存的 `techStackList`
- ❌ 不调用 `invalidate`

**优先级：** 必须

---

## 8. 测试执行记录

| 测试用例 | 状态   | 执行日期 | 备注 |
| -------- | ------ | -------- | ---- |
| TC-1     | 待执行 | -        |      |
| TC-2     | 待执行 | -        |      |
| TC-3     | 待执行 | -        |      |
| TC-4     | 待执行 | -        |      |
| TC-5     | 待执行 | -        |      |
| TC-6     | 待执行 | -        |      |
| TC-7     | 待执行 | -        |      |
| TC-8     | 待执行 | -        |      |
| TC-9     | 待执行 | -        |      |
| TC-10    | 待执行 | -        |      |
| TC-11    | 待执行 | -        |      |
| TC-12    | 待执行 | -        |      |
| TC-13    | 待执行 | -        |      |
| TC-14    | 待执行 | -        |      |
| TC-15    | 待执行 | -        |      |
| TC-16    | 待执行 | -        |      |
| TC-17    | 待执行 | -        |      |
| TC-18    | 待执行 | -        |      |
| TC-19    | 待执行 | -        |      |
| TC-20    | 待执行 | -        |      |
| TC-21    | 待执行 | -        |      |

---

## 9. 验收标准

- [ ] 所有前端项目测试用例（TC-1 至 TC-4）通过
- [ ] 所有后端项目测试用例（TC-5 至 TC-9）通过
- [ ] 所有 CLI 项目测试用例（TC-10 至 TC-11）通过
- [ ] 所有入口文件测试用例（TC-12 至 TC-15）通过
- [ ] 所有边界条件测试用例（TC-16 至 TC-19）通过
- [ ] 所有缓存服务测试用例（TC-20 至 TC-21）通过

---

_文档版本: 1.0_
_创建日期: 2025-01-15_
