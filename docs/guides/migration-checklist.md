# 架构迁移代码复用检查清单

从 Next.js 全栈架构迁移到 Hono + React SPA 架构时，需要对复用的旧代码进行以下检查和适配。

## 🔴 必须修改 (Breaking Changes)

### 1. 客户端环境变量

| Next.js 写法                             | Hono+SPA 写法              |
| ---------------------------------------- | -------------------------- |
| `process.env.NODE_ENV`                   | `import.meta.env.MODE`     |
| `process.env.NEXT_PUBLIC_XXX`            | `import.meta.env.VITE_XXX` |
| `process.env.NODE_ENV === 'development'` | `import.meta.env.DEV`      |
| `process.env.NODE_ENV === 'production'`  | `import.meta.env.PROD`     |

**错误示例：**

```typescript
// ❌ 客户端代码中使用 process.env
if (process.env.NODE_ENV === 'development') { ... }
```

**正确示例：**

```typescript
// ✅ 使用 Vite 的 import.meta.env
if (import.meta.env.DEV) { ... }
```

### 2. 路由和导航

> **完整文档：** 详细的 React Router 使用说明请参考 [Frontend Architecture](../architecture/frontend.md)

| Next.js 写法                                    | Hono+SPA 写法                                    |
| ----------------------------------------------- | ------------------------------------------------ |
| `import { useRouter } from 'next/router'`       | `import { useNavigate } from 'react-router-dom'` |
| `import { usePathname } from 'next/navigation'` | `import { useLocation } from 'react-router-dom'` |
| `import Link from 'next/link'`                  | `import { Link } from 'react-router-dom'`        |
| `router.push('/path')`                          | `navigate('/path')`                              |
| `router.replace('/path')`                       | `navigate('/path', { replace: true })`           |
| `const pathname = usePathname()`                | `const { pathname } = useLocation()`             |

**错误示例：**

```typescript
// ❌ Next.js 路由
import { useRouter } from "next/router";
const router = useRouter();
router.push("/dashboard");
```

**正确示例：**

```typescript
// ✅ React Router
import { useNavigate } from "react-router-dom";
const navigate = useNavigate();
navigate("/dashboard");
```

### 3. 图片组件

| Next.js 写法                     | Hono+SPA 写法                           |
| -------------------------------- | --------------------------------------- |
| `import Image from 'next/image'` | 使用原生 `<img>` 标签                   |
| `<Image src={} alt={} fill />`   | `<img src={} alt={} className="..." />` |
| `priority` 属性                  | `loading="eager"`                       |

**错误示例：**

```tsx
// ❌ Next.js Image
import Image from "next/image";
<Image src="/logo.png" alt="Logo" width={100} height={100} />;
```

**正确示例：**

```tsx
// ✅ 原生 img 标签
<img src="/logo.png" alt="Logo" className="w-[100px] h-[100px]" />
```

### 4. 动态导入

| Next.js 写法                         | Hono+SPA 写法                                 |
| ------------------------------------ | --------------------------------------------- |
| `import dynamic from 'next/dynamic'` | `import { lazy } from 'react'`                |
| `dynamic(() => import('./Comp'))`    | `lazy(() => import('./Comp'))`                |
| `loading: () => <Spinner />`         | 使用 `<Suspense fallback={<Spinner />}>` 包裹 |
| `ssr: false`                         | 不需要，SPA 无 SSR                            |

**错误示例：**

```typescript
// ❌ Next.js dynamic
import dynamic from "next/dynamic";
const Chart = dynamic(() => import("./Chart"), {
  loading: () => <Spinner />,
  ssr: false,
});
```

**正确示例：**

```typescript
// ✅ React lazy + Suspense
import { lazy, Suspense } from "react";
const Chart = lazy(() => import("./Chart"));

// 使用时
<Suspense fallback={<Spinner />}>
  <Chart />
</Suspense>;
```

### 5. 认证相关

| Next.js 写法                                   | Hono+SPA 写法                                      |
| ---------------------------------------------- | -------------------------------------------------- |
| `import { useSession } from 'next-auth/react'` | `import { useAuth } from '@/hooks/use-auth'`       |
| `const { data: session } = useSession()`       | `const { user, isAuthenticated } = useAuth()`      |
| `session?.user`                                | `user`                                             |
| `session?.user?.name`                          | `user?.name`                                       |
| `signIn('github')`                             | `authClient.signIn.social({ provider: 'github' })` |

**错误示例：**

```typescript
// ❌ NextAuth
import { useSession } from 'next-auth/react';
const { data: session } = useSession();
if (session?.user) { ... }
```

**正确示例：**

```typescript
// ✅ Better Auth
import { useAuth } from '@/hooks/use-auth';
const { user, isAuthenticated } = useAuth();
if (isAuthenticated) { ... }
```

### 6. 客户端指令

| Next.js 写法   | Hono+SPA 写法             |
| -------------- | ------------------------- |
| `"use client"` | 删除（SPA 全部是客户端）  |
| `"use server"` | 删除（使用 API 路由替代） |

**注意：** 必须删除所有 `"use client"` 和 `"use server"` 指令。

## 🟡 需要检查 (Potential Issues)

### 7. API 路由路径

| 原项目路径          | v2 项目路径                                       |
| ------------------- | ------------------------------------------------- |
| `/api/github-data`  | `/api/github/data`                                |
| `/api/share-links`  | `/api/share-links` 或 `/api/share`                |
| `/api/subscription` | `/api/subscription` 或 `/api/subscription/status` |

**检查清单：**

- [ ] 确认 API 路径是否正确
- [ ] 检查 Hono 路由挂载路径
- [ ] 验证请求/响应格式一致

### 8. 动态导入路径

动态导入路径必须与实际文件名大小写完全匹配：

```typescript
// ❌ 文件名是 PascalCase，导入用了 kebab-case
const Page = lazy(() => import("./pages/profile-page"));

// ✅ 导入路径与文件名一致
const Page = lazy(() => import("./pages/ProfilePage"));
```

### 9. 布局和嵌套路由

Next.js 使用 `layout.tsx` 自动嵌套，React Router 需要手动配置。详见 [Frontend Architecture](../architecture/frontend.md)。

**示例对比：**

```typescript
// ✅ React Router 布局配置
<Routes>
  {/* 需要独立布局的页面放在外面 */}
  <Route path="/git-card" element={<GitCard />} />

  {/* 需要共享布局的页面嵌套在 Layout 内 */}
  <Route element={<MainLayout />}>
    <Route path="/" element={<Home />} />
    <Route path="/about" element={<About />} />
  </Route>
</Routes>
```

### 10. 服务端环境变量

服务端代码通过 Hono Context 获取环境变量：

```typescript
// ❌ Next.js 服务端
const key = process.env.GITHUB_CLIENT_ID;

// ✅ Hono 服务端
const key = c.env.GITHUB_CLIENT_ID;
```

## 🟢 保持不变 (No Changes Needed)

以下内容通常可以直接复用：

- React 组件逻辑（不涉及上述变更的部分）
- TypeScript 类型定义
- 纯工具函数（不依赖环境变量）
- CSS/Tailwind 样式
- 第三方库使用（如 Zustand, SWR）

## 📋 复用代码前的 Checklist

在复用旧代码前，逐项检查：

1. [ ] **环境变量**：是否有 `process.env` 需要替换？
2. [ ] **路由**：是否使用了 `next/router` 或 `next/navigation`？
3. [ ] **图片**：是否使用了 `next/image`？
4. [ ] **动态导入**：是否使用了 `next/dynamic`？
5. [ ] **认证**：是否使用了 `next-auth/react`？
6. [ ] **指令**：是否有 `"use client"` 或 `"use server"`？
7. [ ] **API 路径**：API 调用路径是否正确？
8. [ ] **导入路径**：动态导入路径大小写是否正确？
9. [ ] **布局**：是否需要调整路由布局结构？

## 🐛 历史 Bug 案例

### 案例 1: 客户端 process.env

**文件**: `src/shared/constants/image-source.ts`

**错误**:

```typescript
if (process.env.NODE_ENV === 'development') { ... }
```

**修复**:

```typescript
if (import.meta.env.DEV) { ... }
```

### 案例 2: 动态导入路径不匹配

**文件**: `src/client/pages/GitCard.tsx`

**错误**:

```typescript
const ProfileContributePage = lazy(
  () => import("../components/cards/profile-contribute-page")
);
```

**修复**:

```typescript
const ProfileContributePage = lazy(
  () => import("../components/cards/ProfileContributePage")
);
```

### 案例 3: NextAuth 认证 Hook

**文件**: 多个组件文件

**错误**:

```typescript
import { useSession } from "next-auth/react";
const { data: session } = useSession();
```

**修复**:

```typescript
import { useAuth } from "@/hooks/use-auth";
const { user, isAuthenticated } = useAuth();
```

### 案例 4: 全局布局问题

**文件**: `src/client/router.tsx`

**问题**: 需要在下载/截图模式隐藏导航栏，但全部页面都嵌套在 MainLayout 中

**修复**: 将 `/git-card` 和 `/shared/:token` 移出 MainLayout，独立管理导航栏显隐

### 案例 5: SSE 事件类型不一致

**文件**: `src/api/routes/ai.ts`

**问题**: 服务端发送 `start`, `progress`, `complete`，客户端期望 `stage_start`, `content_chunk`, `complete`

**修复**: 统一事件类型格式

### 案例 6: 共享文件中的 process.env

**文件**: `src/shared/constants/image-source.ts`

**问题**: 客户端和服务端共享的文件中使用 `process.env`，导致客户端报错

**修复**: 移除 `process.env` 访问，使用静态值或服务端运行时过滤

### 案例 7: 响应头 vs URL 参数

**文件**: `src/client/components/bing-img.tsx`

**问题**: API 将数据放在响应头（`Image-Id`）中，但客户端错误地从 URL 参数中读取

**错误代码**:

```typescript
const finalUrl = new URL(response.url);
const fetchedImageId = finalUrl.searchParams.get("imageId"); // 永远是 null
```

**修复**:

```typescript
const fetchedImageId = response.headers.get("Image-Id");
```

### 案例 8: 第三方库导出方式

**文件**: `src/client/components/github-calendar.tsx`

**问题**: `react-github-calendar` 使用命名导出，但代码使用默认导出

**错误代码**:

```typescript
const GitHubCalendar = lazy(() =>
  import("react-github-calendar").then((mod) => ({
    default: mod.default, // 错误：mod.default 是 undefined
  }))
);
```

**修复**:

```typescript
const GitHubCalendar = lazy(() =>
  import("react-github-calendar").then((mod) => ({
    default: mod.GitHubCalendar, // 正确：使用命名导出
  }))
);
```

### 案例 9: 分享链接自动生成逻辑缺失

**文件**: `src/client/pages/GitCard.tsx`

**问题**: 迁移时遗漏了自动生成分享链接的 useEffect 逻辑

**关键逻辑**:

1. 用户登录后，加载 GitCard 页面
2. `BingImg` 组件加载背景图 → 从响应头获取 `imageId`
3. `imageId` 更新到 Zustand store (`useBackgroundStore`)
4. `backgroundId` 变化触发 `GitCard.tsx` 中的 useEffect
5. 调用 `generateShareLink(templateType, backgroundId)` 生成分享链接
6. 分享链接保存到 `useShareLinksStore`
7. "Copy link" 和 "Open Link" 按钮变为可用

**修复**: 完整迁移原项目的 `useEffect` 逻辑，包括防重复请求的 ref 机制

### 案例 10: 背景图生命周期管理

**文件**: `src/client/pages/GitCard.tsx`, `src/client/components/bing-img.tsx`

**问题**: 背景功能涉及多个操作（Change/Apply），需正确区分"预览"和"已保存"状态

**关键设计**:

1. **预览状态**: Change Background 时更新 Store 但不更新分享链接
2. **已保存状态**: Apply Background 时才将 backgroundId 持久化到分享链接

**实现要点**:

```typescript
// GitCard.tsx - 分享链接只生成一次
const shouldGenerateLink =
  isAuthenticated &&
  hasValidBackgroundId && // 排除 refresh- 前缀
  !shareLinkLoading &&
  shareLinkAttemptedRef.current !== templateType && // 防止重复
  needsShareLink;

// BingImg.tsx - 追踪已显示图片防止重复获取
const displayedImageIdRef = useRef<string | null>(null);

const shouldFetch = (propBackgroundId) => {
  // refresh- 前缀：获取新随机背景
  if (propBackgroundId?.startsWith("refresh-")) return true;
  // 首次加载：获取随机背景
  if (!propBackgroundId && !displayedImageIdRef.current) return true;
  // 特定 ID 且与当前不同：获取该背景
  if (propBackgroundId && propBackgroundId !== displayedImageIdRef.current)
    return true;
  // 其他情况：跳过
  return false;
};
```

**生命周期流程**:

```
初始加载 → BingImg 获取随机 → 更新 Store → 生成分享链接（一次）
    ↓
Change Background → refresh-xxx → 获取新随机 → 更新 Store（不触发分享链接重生成）
    ↓
Apply Background → forceUpdate=true → API 更新分享链接的 backgroundId
```

## 相关文档

- [开发规范](./coding-standards.md)
- [前端架构](../architecture/frontend.md)
- [后端架构](../architecture/backend.md)
- [故障排除](../maintenance/troubleshooting.md)
