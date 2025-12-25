# 技术栈支持情况分析报告

## 执行摘要

本文档分析了当前技术栈识别规则的支持情况，识别出与 Vue 类似的明显不足，并提供改进建议。

**分析日期**: 2025-01-XX
**当前规则总数**: 13 个
**别名映射总数**: 49 个

---

## 一、当前支持情况概览

### ✅ 已支持的技术栈（13个）

#### 前端框架
- ✅ React (`react`, `react-dom`)
- ✅ Vue (`vue`)
- ✅ Nuxt (`nuxt`, `@nuxt/core`, `@nuxt/cli`)
- ✅ Next.js (`next`)

#### 状态管理
- ✅ Pinia (`pinia`)

#### 路由
- ✅ Vue Router (`vue-router`)

#### 构建工具
- ✅ Vite (`vite`)

#### 编程语言
- ✅ TypeScript (`typescript`)
- ✅ Node.js (`package.json` 文件存在)
- ✅ Python (`requirements.txt`, `pyproject.toml`, `Pipfile`)
- ✅ Rust (`Cargo.toml`)
- ✅ Go (`go.mod`)

#### 部署工具
- ✅ Docker (`Dockerfile`, `docker-compose.yml`)

---

## 二、明显缺失的技术栈

### 🔴 高优先级缺失（别名映射存在，但无对应规则）

这些技术栈在 `signal-alias-map.json` 中已有别名映射，但 `rules.json` 中缺少识别规则，类似于 Vue 的问题：

#### 1. 前端框架

**Angular**
- **现状**: 别名映射存在 (`angular` -> `Angular`)，但无识别规则
- **影响**: Angular 项目无法被正确识别
- **改进建议**: 添加规则检测 `@angular/core` 依赖
- **优先级**: ⭐⭐⭐⭐⭐

```json
{
  "id": "angular",
  "signal": {
    "name": "Angular",
    "category": "web_framework",
    "taxonomyVersion": "1.0.0"
  },
  "conditions": {
    "dependencies_any": ["@angular/core"],
    "devDependencies_any": ["@angular/core"]
  }
}
```

#### 2. 后端框架 (Node.js)

**Express**
- **现状**: 别名映射存在 (`express` -> `Express`)，但无识别规则
- **影响**: Express 项目无法被正确识别
- **改进建议**: 添加规则检测 `express` 依赖
- **优先级**: ⭐⭐⭐⭐⭐

**NestJS**
- **现状**: 别名映射存在 (`nestjs`, `NestJS` -> `NestJS`)，但无识别规则
- **影响**: NestJS 项目无法被正确识别
- **改进建议**: 添加规则检测 `@nestjs/core` 依赖
- **优先级**: ⭐⭐⭐⭐⭐

#### 3. Python Web 框架

**Django**
- **现状**: 别名映射存在 (`django` -> `Django`)，但无识别规则
- **影响**: Django 项目无法被正确识别（虽然有 Python 规则，但无法区分是 Django 项目）
- **改进建议**: 在 Python 规则基础上，添加检测 `requirements.txt` 或 `pyproject.toml` 中的 `django` 依赖
- **优先级**: ⭐⭐⭐⭐

**Flask**
- **现状**: 别名映射存在 (`flask` -> `Flask`)，但无识别规则
- **影响**: Flask 项目无法被正确识别
- **改进建议**: 检测 Python 依赖中的 `flask` 包
- **优先级**: ⭐⭐⭐⭐

**FastAPI**
- **现状**: 别名映射存在 (`fastapi` -> `FastAPI`)，但无识别规则
- **影响**: FastAPI 项目无法被正确识别
- **改进建议**: 检测 Python 依赖中的 `fastapi` 包
- **优先级**: ⭐⭐⭐⭐

#### 4. 构建工具

**Webpack**
- **现状**: 别名映射存在 (`webpack` -> `Webpack`)，但无识别规则
- **影响**: 使用 Webpack 的项目无法被识别
- **改进建议**: 检测 `webpack` 依赖
- **优先级**: ⭐⭐⭐

**esbuild**
- **现状**: 别名映射存在 (`esbuild` -> `esbuild`)，但无识别规则
- **影响**: 使用 esbuild 的项目无法被识别
- **改进建议**: 检测 `esbuild` 依赖
- **优先级**: ⭐⭐⭐

#### 5. CSS 框架

**Tailwind CSS**
- **现状**: 别名映射存在 (`tailwind`, `tailwindcss` -> `Tailwind CSS`)，但无识别规则
- **影响**: 使用 Tailwind CSS 的项目无法被识别
- **改进建议**: 检测 `tailwindcss` 依赖
- **优先级**: ⭐⭐⭐

#### 6. 部署工具

**Kubernetes**
- **现状**: 别名映射存在 (`kubernetes`, `k8s` -> `Kubernetes`)，但无识别规则
- **影响**: Kubernetes 配置的项目无法被识别
- **改进建议**: 检测 `kubernetes` 目录或相关 YAML 文件
- **优先级**: ⭐⭐

#### 7. 数据库（这些通常通过 ORM/驱动识别）

**PostgreSQL、MySQL、MongoDB、Redis**
- **现状**: 别名映射存在，但无识别规则
- **影响**: 使用这些数据库的项目无法被识别
- **改进建议**:
  - Node.js: 检测 `pg`, `mysql2`, `mongodb`, `redis` 等驱动
  - Python: 检测 `psycopg2`, `pymysql`, `pymongo`, `redis` 等包
- **优先级**: ⭐⭐⭐

---

### 🟡 中优先级缺失（别名映射和规则都不存在）

#### 1. React 生态系统

**React Router**
- **现状**: 无规则和别名
- **影响**: 无法识别使用 React Router 的项目
- **改进建议**: 检测 `react-router` 或 `react-router-dom` 依赖
- **优先级**: ⭐⭐⭐⭐

**Redux**
- **现状**: 无规则和别名
- **影响**: 无法识别使用 Redux 的项目
- **改进建议**: 检测 `redux`, `@reduxjs/toolkit` 依赖
- **优先级**: ⭐⭐⭐

**Zustand**
- **现状**: 无规则和别名
- **影响**: 无法识别使用 Zustand 的项目（本项目就在用）
- **改进建议**: 检测 `zustand` 依赖
- **优先级**: ⭐⭐⭐

**MobX**
- **现状**: 无规则和别名
- **影响**: 无法识别使用 MobX 的项目
- **改进建议**: 检测 `mobx`, `mobx-react` 依赖
- **优先级**: ⭐⭐

**Vuex** (Vue 生态系统)
- **现状**: 无规则和别名
- **影响**: 无法识别使用 Vuex 的项目（虽然 Pinia 是新标准，但 Vuex 仍在使用）
- **改进建议**: 检测 `vuex` 依赖
- **优先级**: ⭐⭐

#### 2. 其他后端框架

**Koa**
- **现状**: 无规则和别名
- **影响**: Koa 项目无法被识别
- **改进建议**: 检测 `koa` 依赖
- **优先级**: ⭐⭐⭐

**Fastify**
- **现状**: 无规则和别名
- **影响**: Fastify 项目无法被识别
- **改进建议**: 检测 `fastify` 依赖
- **优先级**: ⭐⭐⭐

**Hono** (本项目就在用)
- **现状**: 无规则和别名
- **影响**: Hono 项目无法被识别
- **改进建议**: 检测 `hono` 依赖
- **优先级**: ⭐⭐⭐⭐

#### 3. 移动端框架

**React Native**
- **现状**: 无规则和别名
- **影响**: React Native 项目无法被识别
- **改进建议**: 检测 `react-native` 依赖
- **优先级**: ⭐⭐⭐⭐

**Flutter**
- **现状**: 无规则和别名
- **影响**: Flutter 项目无法被识别
- **改进建议**: 检测 `pubspec.yaml` 文件（类似已有 Dart/Flutter 支持，但需要具体规则）
- **优先级**: ⭐⭐⭐

**Ionic**
- **现状**: 无规则和别名
- **影响**: Ionic 项目无法被识别
- **改进建议**: 检测 `@ionic/core`, `@ionic/angular`, `@ionic/react` 等依赖
- **优先级**: ⭐⭐

#### 4. 其他前端框架

**Svelte**
- **现状**: 无规则和别名
- **影响**: Svelte 项目无法被识别
- **改进建议**: 检测 `svelte` 依赖
- **优先级**: ⭐⭐⭐

**SvelteKit**
- **现状**: 无规则和别名
- **影响**: SvelteKit 项目无法被识别
- **改进建议**: 检测 `@sveltejs/kit` 依赖
- **优先级**: ⭐⭐⭐

#### 5. 构建工具

**Rollup**
- **现状**: 无规则和别名
- **影响**: 使用 Rollup 的项目无法被识别
- **改进建议**: 检测 `rollup` 依赖
- **优先级**: ⭐⭐

**Parcel**
- **现状**: 无规则和别名
- **影响**: 使用 Parcel 的项目无法被识别
- **改进建议**: 检测 `parcel` 依赖
- **优先级**: ⭐⭐

#### 6. 其他编程语言

**Java**
- **现状**: 别名映射存在 (`java` -> `Java`)，但无识别规则
- **影响**: Java 项目无法被识别
- **改进建议**: 检测 `pom.xml` (Maven) 或 `build.gradle` (Gradle) 文件
- **优先级**: ⭐⭐⭐⭐

**Kotlin**
- **现状**: 别名映射存在 (`kotlin` -> `Kotlin`)，但无识别规则
- **影响**: Kotlin 项目无法被识别
- **改进建议**: 检测 `build.gradle.kts` 或 `pom.xml` 中的 Kotlin 插件
- **优先级**: ⭐⭐⭐

**Swift**
- **现状**: 别名映射存在 (`swift` -> `Swift`)，但无识别规则
- **影响**: Swift 项目无法被识别
- **改进建议**: 检测 `Package.swift` 文件
- **优先级**: ⭐⭐⭐

---

## 三、问题总结

### 主要问题类型

1. **别名映射存在但规则缺失**（类似 Vue 问题）
   - Angular、Express、NestJS、Django、Flask、FastAPI、Webpack、esbuild、Tailwind CSS、Kubernetes、数据库等
   - **数量**: 约 15+ 个

2. **React 生态系统不完整**
   - 有 React，但缺少 React Router、Redux、Zustand、MobX 等
   - **影响**: React 项目的技术栈识别不完整

3. **后端框架支持不足**
   - Node.js 后端框架（Express、NestJS、Koa、Fastify、Hono）大多缺失
   - Python Web 框架（Django、Flask、FastAPI）有别名但无规则

4. **数据库识别缺失**
   - 虽然别名映射存在，但缺少通过依赖检测的规则

5. **移动端框架完全缺失**
   - React Native、Flutter、Ionic 都没有支持

---

## 四、改进建议

### 优先级分类

#### P0 - 立即修复（类似 Vue 问题的严重缺失）

1. **Angular** - 三大前端框架之一
2. **Express** - 最流行的 Node.js 后端框架
3. **NestJS** - 流行的 Node.js 企业级框架
4. **React Router** - React 项目的标准路由库
5. **Django** - Python 最流行的 Web 框架
6. **Flask** - Python 轻量级 Web 框架
7. **FastAPI** - Python 现代 Web 框架
8. **Java** - 企业级开发常用语言

#### P1 - 高优先级（常见技术栈）

1. **Redux** - React 状态管理
2. **Zustand** - 现代 React 状态管理（本项目在用）
3. **Hono** - 本项目使用的后端框架
4. **React Native** - 移动端开发
5. **Koa** - Node.js 后端框架
6. **Svelte** - 新兴前端框架
7. **Fastify** - Node.js 高性能框架

#### P2 - 中优先级（有一定使用量）

1. **Webpack** - 构建工具
2. **esbuild** - 构建工具
3. **Tailwind CSS** - CSS 框架
4. **MobX** - React 状态管理
5. **Flutter** - 移动端框架
6. **数据库驱动识别**（PostgreSQL、MySQL、MongoDB、Redis）

#### P3 - 低优先级（小众或有替代方案）

1. **Vuex** - Vue 旧状态管理（已被 Pinia 替代）
2. **Ionic** - 混合移动端框架
3. **Kubernetes** - 部署工具（通过文件检测，不够准确）
4. **Rollup、Parcel** - 构建工具

---

## 五、实施建议

### 第一阶段（P0 - 立即修复）

重点关注别名映射存在但规则缺失的技术栈，优先修复类似 Vue 的问题：

1. Angular
2. Express
3. NestJS
4. React Router
5. Django
6. Flask
7. FastAPI
8. Java

### 第二阶段（P1 - 高优先级）

补充 React 生态系统和本项目使用的技术栈：

1. Redux
2. Zustand
3. Hono
4. React Native
5. Koa
6. Svelte
7. Fastify

### 第三阶段（P2/P3 - 中低优先级）

根据实际需求和用户反馈逐步补充。

---

## 六、注意事项

1. **规则设计原则**
   - 优先检测依赖包名（`dependencies_any`）
   - 对于构建工具，也检查 `devDependencies_any`
   - 对于文件检测，确保文件确实能代表该技术栈

2. **Python 框架的特殊性**
   - Python 框架通常通过 `requirements.txt` 或 `pyproject.toml` 识别
   - 需要扩展 `TechStackFileType` 支持 Python 文件的解析
   - 或者在 Python 规则基础上，增加依赖内容的检查

3. **数据库识别的复杂性**
   - 数据库通常通过 ORM 或驱动库识别
   - 需要检测多个可能的包名（如 PostgreSQL: `pg`, `postgres`, `postgresql` 等）

4. **移动端框架的特殊性**
   - React Native: 检测 `react-native` 包
   - Flutter: 检测 `pubspec.yaml`（已有类型定义，但需要规则）
   - Ionic: 检测多个可能的包名

---

## 七、结论

当前技术栈识别系统存在明显的不足，主要集中在：

1. **别名映射与规则不一致**：约 15+ 个技术栈有别名但无规则（类似 Vue 问题）
2. **生态系统不完整**：React、Vue、Python、Node.js 等生态系统都有缺失
3. **移动端完全缺失**：React Native、Flutter 等主流移动端框架未支持

建议按照优先级分阶段实施，优先修复 P0 级别的问题，确保主流技术栈能被正确识别。

