# Share Link 背景图绑定问题修复方案

## 问题分析

### 当前问题

1. **现象**：刷新或第一次进入 git card 页面时，会调用一次 `/api/share/create` 接口，将当前 template 的 share link 与当前的随机图片绑定
2. **不符合设计**：
   - 只有用户从未生成过 share link 时，才应该默认绑定一张随机图片
   - 在已经生成了某个 template 的 share link 的情况下，进入该 template 的 git card 页面应该默认展示已经绑定的背景图

### 根本原因

#### 1. Share Links Store 未初始化

- `share-links-store.ts` 在页面加载时是空的，没有从服务器加载已有数据
- GitCard 页面无法知道当前 template 是否已有 share link

#### 2. 背景图加载逻辑问题

- `BingImg` 组件在初始化时，只检查 localStorage 中的 backgroundId
- 如果 localStorage 中没有，就获取随机背景图
- 没有考虑 share link 中已绑定的 backgroundId

#### 3. Share Link 生成时机错误

- `GitCard.tsx` 的 useEffect 在检测到 backgroundId 后，立即调用 `generateShareLink(templateType, backgroundId)`
- 即使已存在 share link，也会用新的随机 backgroundId 更新它（见 `share.ts` 第 50-62 行）

### 当前流程（有问题的）

```
用户进入GitCard页面
  ↓
BingImg组件加载
  ↓
检查localStorage中的backgroundId
  ↓
如果没有 → 获取随机背景图 → 设置到store
  ↓
GitCard useEffect检测到backgroundId
  ↓
调用 generateShareLink(templateType, backgroundId)
  ↓
/api/share/create 被调用
  ↓
如果已存在share link → 更新backgroundId（问题！）
```

## 解决方案

### 架构设计

#### 核心原则

1. **优先使用已有数据**：如果 share link 已存在且有 backgroundId，优先使用它
2. **延迟创建**：只有在真正需要创建新 share link 时才调用 API
3. **分离关注点**：背景图加载和 share link 创建分离

#### 新流程

```
用户进入GitCard页面
  ↓
1. 先加载用户的share links（/api/share/links 或 /api/share/create不传backgroundId）
  ↓
2. 检查当前template是否已有share link
  ↓
3a. 如果已有share link且有backgroundId
    → 设置backgroundId到store
    → BingImg使用该backgroundId加载图片
    → 不调用 /api/share/create
  ↓
3b. 如果已有share link但没有backgroundId
    → 获取随机背景图
    → 调用 /api/share/create 更新backgroundId（可选）
  ↓
3c. 如果没有share link
    → 获取随机背景图
    → 调用 /api/share/create 创建新link并绑定背景图
```

### 实现方案

#### 1. 增强 Share Links Store

**目标**：支持从服务器加载已有 share links

**修改**：`src/client/stores/share-links-store.ts`

```typescript
// 新增：加载用户的share links
export async function loadShareLinks(): Promise<void> {
  const { setShareLinks, setLoading, setError } = useShareLinksStore.getState();

  try {
    setLoading(true);
    const response = await apiGet<ShareLinksResponse>("/api/share/links");

    // 将links按templateType组织到store中
    const linksMap: Record<string, ShareLinkResponse | null> = {};
    response.links.forEach((link) => {
      linksMap[link.templateType] = {
        linkToken: link.linkToken,
        shareLink: link.shareLink,
        expiresAt: link.expiresAt,
        exists: true,
        templateType: link.templateType,
      };
    });

    setShareLinks(linksMap);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    setError(message);
  } finally {
    setLoading(false);
  }
}
```

#### 2. 修改 Share Link 创建逻辑

**目标**：支持"获取已有 link"模式，不传 backgroundId 时不更新

**修改**：`src/api/routes/share.ts`

```typescript
// 在 createShareLink 函数中
// 如果已存在active link且没有传backgroundId，直接返回，不更新
if (activeLink) {
  // 只有在明确传了backgroundId且不同时才更新
  const shouldUpdateBackground =
    body.backgroundId !== undefined &&
    body.backgroundId !== activeLink.backgroundId;

  if (shouldUpdateBackground) {
    await db
      .update(shareLinks)
      .set({
        backgroundId: body.backgroundId,
        backgroundUpdatedAt: now,
      })
      .where(eq(shareLinks.id, activeLink.id));
  }

  return c.json({
    shareLink: `${c.env.APP_URL}/shared/${activeLink.linkToken}`,
    linkToken: activeLink.linkToken,
    expiresAt: activeLink.expiresAt,
    exists: true,
    templateType: activeLink.templateType,
    backgroundId: activeLink.backgroundId, // 返回已有的backgroundId
  });
}
```

#### 3. 修改 GitCard 页面逻辑

**目标**：先加载 share links，再决定背景图和 share link 的处理

**修改**：`src/client/pages/GitCard.tsx`

```typescript
// 新增：加载share links的effect
useEffect(() => {
  if (isAuthenticated && !shareLinkLoading) {
    // 如果store中没有当前template的link，尝试加载
    const currentLink = getShareLink(templateType);
    if (!currentLink) {
      loadShareLinks().catch(console.error);
    }
  }
}, [isAuthenticated, templateType, shareLinkLoading]);

// 修改：share link生成逻辑
useEffect(() => {
  // 1. 先等待share links加载完成
  if (shareLinkLoading) return;

  // 2. 获取当前template的share link
  const currentShareLink = getShareLink(templateType);

  // 3. 如果已有share link且有backgroundId
  if (currentShareLink?.backgroundId) {
    // 设置backgroundId到store（如果不同）
    const currentBgId = useBackgroundStore.getState().backgrounds[templateType];
    if (currentBgId !== currentShareLink.backgroundId) {
      useBackgroundStore
        .getState()
        .setBackgroundId(templateType, currentShareLink.backgroundId);
    }
    // 不调用generateShareLink
    return;
  }

  // 4. 如果没有share link，等待backgroundId后再创建
  const hasValidBackgroundId =
    backgroundId && !backgroundId.startsWith("refresh-");
  const needsShareLink = !currentShareLink;
  const notAttemptedYet = shareLinkAttemptedRef.current !== templateType;

  const shouldGenerateLink =
    isAuthenticated &&
    hasValidBackgroundId &&
    !shareLinkLoading &&
    notAttemptedYet &&
    needsShareLink;

  if (shouldGenerateLink) {
    shareLinkAttemptedRef.current = templateType;
    generateShareLink(templateType, backgroundId).catch((error) => {
      console.error("Failed to generate share link:", error);
      shareLinkAttemptedRef.current = null;
    });
  }
}, [isAuthenticated, backgroundId, shareLinkLoading, shareLink, templateType]);
```

#### 4. 修改 BingImg 组件（可选优化）

**目标**：如果 store 中已有 backgroundId（来自 share link），优先使用

**当前逻辑已支持**：BingImg 组件已经会使用传入的 backgroundId prop，所以只需要确保 GitCard 传递正确的 backgroundId 即可。

### API 修改细节

#### 修改 `/api/share/create` 响应

**当前响应**（第 64-70 行）：

```typescript
return c.json({
  shareLink: `${c.env.APP_URL}/shared/${activeLink.linkToken}`,
  linkToken: activeLink.linkToken,
  expiresAt: activeLink.expiresAt,
  exists: true,
  templateType: activeLink.templateType,
});
```

**修改后**：

```typescript
return c.json({
  shareLink: `${c.env.APP_URL}/shared/${activeLink.linkToken}`,
  linkToken: activeLink.linkToken,
  expiresAt: activeLink.expiresAt,
  exists: true,
  templateType: activeLink.templateType,
  backgroundId: activeLink.backgroundId, // 新增：返回已有的backgroundId
});
```

### 数据流图

```
┌─────────────────┐
│  GitCard 页面   │
└────────┬────────┘
         │
         │ 1. 加载share links
         ▼
┌─────────────────┐
│ loadShareLinks() │
│  GET /api/share/ │
│      links       │
└────────┬────────┘
         │
         │ 2. 更新store
         ▼
┌─────────────────┐
│ share-links-store│
└────────┬────────┘
         │
         │ 3. 检查当前template
         ▼
    ┌────┴────┐
    │ 有link? │
    └────┬────┘
         │
    ┌────┴────┐
    │有bgId?  │
    └────┬────┘
         │
    ┌────┴────────┐
    │             │
   Yes           No
    │             │
    ▼             ▼
┌─────────┐  ┌──────────┐
│使用已有  │  │获取随机   │
│background│  │background │
│   Id    │  │    Id     │
└─────────┘  └─────┬─────┘
                   │
                   │ 4. 创建/更新link
                   ▼
            ┌──────────────┐
            │generateShare │
            │Link()        │
            └──────┬───────┘
                   │
                   ▼
            ┌──────────────┐
            │/api/share/   │
            │create        │
            └──────────────┘
```

## 实施步骤

1. **修改 Share Links Store**

   - 添加 `loadShareLinks()` 函数
   - 添加 `setShareLinks()` 方法（批量设置）

2. **修改 API 响应**

   - `/api/share/create` 返回已有 link 时，包含 `backgroundId`

3. **修改 GitCard 页面**

   - 添加加载 share links 的 effect
   - 修改 share link 生成逻辑，优先使用已有数据

4. **测试验证**
   - 测试已有 share link 的场景
   - 测试没有 share link 的场景
   - 测试刷新页面的场景

## 注意事项

1. **向后兼容**：确保修改不影响现有功能
2. **性能**：`/api/share/links` 可能返回多个 links，但只在需要时调用
3. **错误处理**：如果加载 share links 失败，应该降级到原有逻辑
4. **竞态条件**：确保 share links 加载完成后再决定是否创建新 link
