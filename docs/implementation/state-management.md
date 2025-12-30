# State Management

GitPortrait uses a dual-layer state management approach.

> **相关文档：** [Frontend Architecture](../architecture/frontend.md) | [Coding Standards](../guides/coding-standards.md)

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

Manages background image preferences with persistence, supporting multiple template types:

```typescript
// src/client/stores/background-store.ts
import { create } from "zustand";
import { persist } from "zustand/middleware";

interface BackgroundState {
  /** Background ID per template type */
  backgrounds: Record<string, string | null>;
  /** Get background ID for a specific template */
  getBackgroundId: (templateType: string) => string | null;
  /** Set background ID for a specific template */
  setBackgroundId: (templateType: string, id: string | null) => void;
  /** Trigger background refresh for a specific template by generating a new temporary ID */
  refreshBackground: (templateType: string) => void;
}

export const useBackgroundStore = create<BackgroundState>()(
  persist(
    (set, get) => ({
      backgrounds: {},

      getBackgroundId: (templateType) => {
        return get().backgrounds[templateType] ?? null;
      },

      setBackgroundId: (templateType, id) =>
        set((state) => ({
          backgrounds: { ...state.backgrounds, [templateType]: id },
        })),

      // Generate a temporary ID to trigger BingImg re-fetch for a specific template
      // The new backgroundId will be set by BingImg after fetching
      refreshBackground: (templateType) =>
        set((state) => ({
          backgrounds: {
            ...state.backgrounds,
            [templateType]: `refresh-${Date.now()}`,
          },
        })),
    }),
    {
      name: "git-card-backgrounds",
      partialize: (state) => ({ backgrounds: state.backgrounds }),
    }
  )
);
```

**Key Design Points:**
- Each template type has its own independent background ID
- Background IDs are stored in a dictionary keyed by template type
- The `refresh-` prefix pattern signals BingImg to fetch a new random background

#### Background Image Lifecycle

The background system has three main flows:

**1. Initial Load Flow:**

```
Page Load (for specific templateType)
  └→ BingImg mounts (backgroundId prop from getBackgroundId(templateType))
       └→ shouldFetch() returns true (no displayed image yet)
            └→ Fetch /api/background (random)
                 └→ Receive Image-Id header
                      └→ Update store: setBackgroundId(templateType, imageId)
                           └→ GitCard useEffect sees valid backgroundId
                                └→ Generate share link with this backgroundId
```

**2. Change Background Flow (Preview):**

```
User clicks "Change Background" (for specific templateType)
  └→ refreshBackground(templateType) sets backgroundId to "refresh-{timestamp}"
       └→ BingImg detects refresh- prefix
            └→ Fetch /api/background (no backgroundId param = random)
                 └→ Receive new Image-Id header
                      └→ Update store: setBackgroundId(templateType, newImageId)
                           ⚠️ Share link NOT regenerated (shareLinkAttemptedRef prevents)
```

**3. Apply Background Flow:**

```
User clicks "Apply Background" (for specific templateType)
  └→ handleGenerateAndCopyLink(true) called
       └→ generateShareLink(templateType, getBackgroundId(templateType), forceUpdate=true)
            └→ API updates share link's backgroundId in database
                 └→ Share link now points to new background ✓
```

#### Key Design Decisions

1. **Multi-template support** - Each template type maintains its own background ID independently
2. **Share link generated ONCE per template** - The `shareLinkAttemptedRef` prevents regeneration during background changes
3. **Wait for valid backgroundId** - Share link generation waits until BingImg has loaded initial background for the specific template
4. **refresh- prefix pattern** - Temporary IDs starting with `refresh-` signal BingImg to fetch random, not cached
5. **BingImg tracks displayedImageId** - Prevents redundant fetches when same background is already displayed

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

function BackgroundSelector({ templateType }: { templateType: string }) {
  // Subscribe to specific state slices for a template type
  const getBackgroundId = useBackgroundStore((state) => state.getBackgroundId);
  const setBackgroundId = useBackgroundStore((state) => state.setBackgroundId);
  const backgroundId = getBackgroundId(templateType);

  return (
    <select
      value={backgroundId ?? ""}
      onChange={(e) => setBackgroundId(templateType, e.target.value)}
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
// Good: Component only re-renders when specific template's background changes
const getBackgroundId = useBackgroundStore((state) => state.getBackgroundId);
const backgroundId = getBackgroundId(templateType);

// Avoid: Component re-renders on any state change
const { backgrounds, getBackgroundId, setBackgroundId, refreshBackground } =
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
    errorRetryCount: 2, // Fewer retries
  },
  subscription: {
    ...globalSWROptions,
    refreshInterval: 5 * 60 * 1000, // 5 minutes
  },
  // Additional configurations in actual implementation:
  // aiStats: { refreshInterval: 5 * 60 * 1000 },
  // shareStats: { refreshInterval: 5 * 60 * 1000 },
  // analytics: { refreshInterval: 30 * 60 * 1000 },
  // settings: { refreshInterval: 0, revalidateOnFocus: true },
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
// Good: Selective subscription for specific template
const getBackgroundId = useBackgroundStore((s) => s.getBackgroundId);
const backgroundId = getBackgroundId(templateType);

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
const getBackgroundId = useBackgroundStore((s) => s.getBackgroundId);
const setBackgroundId = useBackgroundStore((s) => s.setBackgroundId);
const backgroundId = getBackgroundId(templateType);
```

## Testing

Zustand stores can be tested without React:

```typescript
import { useBackgroundStore } from "@/stores";

describe("BackgroundStore", () => {
  beforeEach(() => {
    useBackgroundStore.setState({ backgrounds: {} });
  });

  it("should set background ID for a template", () => {
    useBackgroundStore.getState().setBackgroundId("contribute", "gradient-1");
    expect(useBackgroundStore.getState().getBackgroundId("contribute")).toBe("gradient-1");
  });

  it("should refresh background for a template", () => {
    useBackgroundStore.getState().setBackgroundId("contribute", "gradient-1");
    useBackgroundStore.getState().refreshBackground("contribute");
    const newId = useBackgroundStore.getState().getBackgroundId("contribute");
    expect(newId).toMatch(/^refresh-\d+$/);
  });
});
```

## Related Documentation

- [Frontend Architecture](../architecture/frontend.md)
- [Data Flow](../architecture/data-flow.md)
- [Zustand Patterns Rule](.cursor/rules/zustand-patterns.mdc)
