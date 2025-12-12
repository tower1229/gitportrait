# State Management

GitPortrait uses a dual-layer state management approach:

- **Zustand** for client-only state (UI preferences, temporary data)
- **SWR** for server state (data fetched from APIs)

## Why This Approach?

| State Type   | Tool    | Examples                                 |
| ------------ | ------- | ---------------------------------------- |
| Server State | SWR     | User profile, GitHub data, subscription  |
| Client State | Zustand | Background preferences, share link draft |

This separation provides:

- **SWR**: Automatic caching, deduplication, revalidation
- **Zustand**: Simple API, selective subscriptions, persistence

## Zustand Stores

### Background Store

Manages background image preferences with persistence:

```typescript
// src/client/stores/background-store.ts
import { create } from "zustand";
import { persist } from "zustand/middleware";

interface BackgroundState {
  backgroundId: string | null;
  version: number;
  setBackgroundId: (id: string | null) => void;
  refreshBackground: () => void;
}

export const useBackgroundStore = create<BackgroundState>()(
  persist(
    (set) => ({
      backgroundId: null,
      version: 0,
      setBackgroundId: (id) => set({ backgroundId: id }),
      // Generate a temporary ID to trigger BingImg re-fetch
      refreshBackground: () =>
        set((state) => ({
          backgroundId: `refresh-${Date.now()}`,
          version: state.version + 1,
        })),
    }),
    {
      name: "git-card-background",
      partialize: (state) => ({ backgroundId: state.backgroundId }),
    }
  )
);
```

#### Background Image Lifecycle

The background system has three main flows:

**1. Initial Load Flow:**

```
Page Load
  └→ BingImg mounts (backgroundId prop may be null or from localStorage)
       └→ shouldFetch() returns true (no displayed image yet)
            └→ Fetch /api/background (random)
                 └→ Receive Image-Id header
                      └→ Update store: setBackgroundId(imageId)
                           └→ GitCard useEffect sees valid backgroundId
                                └→ Generate share link with this backgroundId
```

**2. Change Background Flow (Preview):**

```
User clicks "Change Background"
  └→ refreshBackground() sets backgroundId to "refresh-{timestamp}"
       └→ BingImg detects refresh- prefix
            └→ Fetch /api/background (no backgroundId param = random)
                 └→ Receive new Image-Id header
                      └→ Update store with new imageId
                           ⚠️ Share link NOT regenerated (shareLinkAttemptedRef prevents)
```

**3. Apply Background Flow:**

```
User clicks "Apply Background"
  └→ handleGenerateAndCopyLink(true) called
       └→ generateShareLink(templateType, currentBackgroundId, forceUpdate=true)
            └→ API updates share link's backgroundId in database
                 └→ Share link now points to new background ✓
```

#### Key Design Decisions

1. **Share link generated ONCE per template** - The `shareLinkAttemptedRef` prevents regeneration during background changes
2. **Wait for valid backgroundId** - Share link generation waits until BingImg has loaded initial background
3. **refresh- prefix pattern** - Temporary IDs starting with `refresh-` signal BingImg to fetch random, not cached
4. **BingImg tracks displayedImageId** - Prevents redundant fetches when same background is already displayed

### Share Links Store

Manages share link generation state:

```typescript
// src/client/stores/share-links-store.ts
import { create } from "zustand";

export interface ShareLinkResponse {
  linkToken: string;
  shareLink: string;
  expiresAt: number;
  exists: boolean;
  templateType: string;
}

interface ShareLinksState {
  shareLink: ShareLinkResponse | null;
  isLoading: boolean;
  error: string | null;
  setShareLink: (link: ShareLinkResponse | null) => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  clearShareLink: () => void;
}

export const useShareLinksStore = create<ShareLinksState>((set) => ({
  shareLink: null,
  isLoading: false,
  error: null,
  setShareLink: (link) => set({ shareLink: link, error: null }),
  setLoading: (isLoading) => set({ isLoading }),
  setError: (error) => set({ error, shareLink: null }),
  clearShareLink: () => set({ shareLink: null, error: null, isLoading: false }),
}));
```

## Usage Patterns

### Basic Usage

```typescript
import { useBackgroundStore } from "@/stores";

function BackgroundSelector() {
  // Subscribe to specific state slices
  const backgroundId = useBackgroundStore((state) => state.backgroundId);
  const setBackgroundId = useBackgroundStore((state) => state.setBackgroundId);

  return (
    <select
      value={backgroundId ?? ""}
      onChange={(e) => setBackgroundId(e.target.value)}
    >
      <option value="">Default</option>
      <option value="gradient-1">Gradient 1</option>
    </select>
  );
}
```

### Selective Subscriptions

Only re-render when specific state changes:

```typescript
// Good: Component only re-renders when backgroundId changes
const backgroundId = useBackgroundStore((state) => state.backgroundId);

// Avoid: Component re-renders on any state change
const { backgroundId, setBackgroundId, refreshBackground } =
  useBackgroundStore();
```

### Using Actions Outside Components

```typescript
// Actions can be called outside React components
import { generateShareLink } from "@/stores";

async function handleShare() {
  try {
    const link = await generateShareLink("default", "bg-1");
    console.log("Share link:", link.url);
  } catch (error) {
    console.error("Failed to generate link:", error);
  }
}
```

### With Async Actions

```typescript
// Standalone async function that updates the store
export async function generateShareLink(
  templateType: string,
  backgroundId: string | null = null,
  forceUpdate = false
): Promise<ShareLinkResponse> {
  const { setLoading, setShareLink, setError } = useShareLinksStore.getState();

  try {
    setLoading(true);
    const response = await fetch("/api/share/create", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ templateType, backgroundId, forceUpdate }),
    });

    const data = await response.json();
    setShareLink(data);
    return data;
  } catch (error) {
    setError(error instanceof Error ? error.message : "Unknown error");
    throw error;
  } finally {
    setLoading(false);
  }
}
```

## SWR Configuration

### Global Configuration

```typescript
// src/client/lib/swr-config.ts
export const globalSWROptions = {
  revalidateOnFocus: false,
  revalidateOnMount: true,
  dedupingInterval: 30000, // 30 seconds
  errorRetryCount: 3,
  errorRetryInterval: 1000,
};

export const fetcher = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return response.json();
};
```

### Specific Configurations

```typescript
export const swrConfigs = {
  github: {
    ...globalSWROptions,
    refreshInterval: 10 * 60 * 1000, // 10 minutes
  },
  extended: {
    ...globalSWROptions,
    refreshInterval: 0, // No auto-refresh
  },
  subscription: {
    ...globalSWROptions,
    revalidateOnFocus: true, // Check on tab focus
  },
};
```

### Using SWR Hooks

```typescript
// src/client/hooks/use-github-data.ts
import useSWR from "swr";
import { fetcher, swrConfigs } from "@/lib/swr-config";
import { useAuth } from "./use-auth";

export function useGithubData() {
  const { user, isAuthenticated } = useAuth();

  const { data, error, isLoading, mutate } = useSWR(
    isAuthenticated && user?.id ? "/api/github/data" : null,
    fetcher,
    swrConfigs.github
  );

  return {
    data: data?.success ? data.data : null,
    error: error?.message || data?.error || null,
    isLoading,
    refresh: () => mutate(),
    isAuthenticated,
  };
}
```

## Best Practices

### 1. Choose the Right Tool

| Scenario         | Use                   |
| ---------------- | --------------------- |
| Data from API    | SWR                   |
| UI preferences   | Zustand with persist  |
| Form draft state | Zustand (no persist)  |
| Derived data     | useMemo from SWR data |

### 2. Keep Stores Small

Each store should have a single responsibility:

```typescript
// Good: Focused store
useBackgroundStore; // Only background state
useShareLinksStore; // Only share link state

// Avoid: God store
useAppStore; // Everything in one place
```

### 3. Use Selectors

```typescript
// Good: Selective subscription
const backgroundId = useBackgroundStore((s) => s.backgroundId);

// Avoid: Full store subscription
const store = useBackgroundStore();
```

### 4. Persist Carefully

Only persist data that should survive page refreshes:

```typescript
// Good: User preference
persist({ name: "git-card-background" });

// Avoid: Temporary state
persist({ name: "share-link-loading-state" });
```

## Migration from Context

If migrating from React Context:

```typescript
// Before (Context)
import { useBackgroundContext } from "@/contexts/background-context";
const { backgroundId, setBackground } = useBackgroundContext();

// After (Zustand)
import { useBackgroundStore } from "@/stores";
const backgroundId = useBackgroundStore((s) => s.backgroundId);
const setBackgroundId = useBackgroundStore((s) => s.setBackgroundId);
```

## Testing

Zustand stores can be tested without React:

```typescript
import { useBackgroundStore } from "@/stores";

describe("BackgroundStore", () => {
  beforeEach(() => {
    useBackgroundStore.setState({ backgroundId: null });
  });

  it("should set background ID", () => {
    useBackgroundStore.getState().setBackgroundId("gradient-1");
    expect(useBackgroundStore.getState().backgroundId).toBe("gradient-1");
  });

  it("should refresh background", () => {
    useBackgroundStore.setState({ backgroundId: "gradient-1" });
    useBackgroundStore.getState().refreshBackground();
    expect(useBackgroundStore.getState().backgroundId).toBeNull();
  });
});
```

## Related Documentation

- [Frontend Architecture](../architecture/frontend.md)
- [Data Flow](../architecture/data-flow.md)
- [Zustand Patterns Rule](.cursor/rules/zustand-patterns.mdc)
