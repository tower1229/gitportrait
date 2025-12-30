# Frontend Architecture

The GitPortrait frontend is a React Single Page Application (SPA) built with Vite, designed for performance and developer experience.

## Technology Stack

| Technology   | Version | Purpose                 |
| ------------ | ------- | ----------------------- |
| React        | 19.x    | UI framework            |
| Vite         | 6.x     | Build tool & dev server |
| React Router | 7.x     | Client-side routing     |
| Zustand      | 5.x     | Client state management |
| SWR          | 2.x     | Server state & caching  |
| Tailwind CSS | 4.x     | Utility-first CSS       |
| DaisyUI      | 5.x     | Component library       |

## Directory Structure

```
src/client/
├── components/          # Reusable UI components
│   ├── auth/           # Authentication components
│   ├── cards/          # Git card templates
│   ├── charts/         # Data visualization
│   ├── dashboard/      # Dashboard widgets
│   ├── layout/         # Layout components (Navbar, Footer)
│   ├── leaderboard/    # Leaderboard components
│   ├── magicui/        # Animation components
│   └── ui/             # Base UI components
├── hooks/              # Custom React hooks
├── lib/                # Utilities and configurations
├── pages/              # Route page components
├── stores/             # Zustand state stores
├── styles/             # Global CSS
├── App.tsx             # Root component
└── router.tsx          # Route definitions
```

## State Management

### Zustand for Client State

Client-only state (UI preferences, temporary data) is managed with Zustand:

```typescript
// src/client/stores/background-store.ts
import { create } from "zustand";
import { persist } from "zustand/middleware";

interface BackgroundState {
  backgroundId: string | null;
  setBackgroundId: (id: string | null) => void;
  refreshBackground: () => void;
}

export const useBackgroundStore = create<BackgroundState>()(
  persist(
    (set, get) => ({
      backgroundId: null,
      setBackgroundId: (id) => set({ backgroundId: id }),
      refreshBackground: () => set({ backgroundId: null }),
    }),
    { name: "git-card-background" }
  )
);
```

### SWR for Server State

Data fetched from APIs is managed with SWR:

```typescript
// Usage in components
import useSWR from "swr";
import { fetcher, swrConfigs } from "@/lib/swr-config";

function GitCard() {
  const { data, error, isLoading } = useSWR(
    "/api/github/data",
    fetcher,
    swrConfigs.github
  );
  // ...
}
```

### SWR Configuration

Unified SWR configuration in `src/client/lib/swr-config.ts`:

```typescript
export const globalSWROptions = {
  revalidateOnFocus: false,
  revalidateOnMount: true,
  dedupingInterval: 30000,
  errorRetryCount: 3,
  errorRetryInterval: 1000,
};

export const swrConfigs = {
  github: { ...globalSWROptions, refreshInterval: 10 * 60 * 1000 },
  extended: { ...globalSWROptions, refreshInterval: 0 },
  subscription: { ...globalSWROptions, revalidateOnFocus: true },
};
```

## Routing

React Router Dom handles all client-side routing:

```typescript
// src/client/router.tsx
import { Routes, Route, Navigate } from "react-router-dom";
import { BrowserRouter } from "react-router-dom";

// In main.tsx or App.tsx
function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/git-card" element={<GitCard />} />
        <Route path="/git-insights" element={<GitInsights />} />
        <Route path="/shared/:token" element={<SharedCard />} />
        {/* Protected routes with wrapper */}
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <Dashboard />
            </ProtectedRoute>
          }
        />
        {/* ... */}
      </Routes>
    </BrowserRouter>
  );
}
```

## Component Patterns

### Naming Conventions

- **Components**: `PascalCase.tsx` (e.g., `ProfileCard.tsx`)
- **Hooks**: `use-kebab-case.ts` (e.g., `use-github-data.ts`)
- **Utilities**: `kebab-case.ts` (e.g., `swr-config.ts`)

### Component Structure

```typescript
// Standard component structure
import React from "react";
import { useAuth } from "@/hooks/use-auth";

interface ProfileCardProps {
  userId: string;
  showDetails?: boolean;
}

export function ProfileCard({ userId, showDetails = false }: ProfileCardProps) {
  const { user, isAuthenticated } = useAuth();

  if (!isAuthenticated) {
    return <div>Please sign in</div>;
  }

  return (
    <div className="card bg-base-100 shadow-xl">{/* Component content */}</div>
  );
}
```

## Authentication

Authentication state is managed through Better Auth's React client:

```typescript
// src/client/hooks/use-auth.ts
import { authClient } from "@/lib/auth-client";

export function useAuth() {
  const session = authClient.useSession();

  return {
    user: session.data?.user ?? null,
    isAuthenticated: !!session.data?.user,
    isLoading: session.isPending,
    signIn: () => authClient.signIn.social({ provider: "github" }),
    signOut: () => authClient.signOut(),
  };
}
```

## Stripe Integration

Client-side utilities for Stripe checkout in `src/client/lib/stripe-client.ts`:

```typescript
import {
  createCheckoutSession,
  redirectToBillingPortal,
} from "@/lib/stripe-client";

// Create checkout and redirect to Stripe payment page
await createCheckoutSession({
  priceId: "price_123",
  successUrl: "/dashboard",
  cancelUrl: "/subscription",
});

// Redirect to billing portal for subscription management
await redirectToBillingPortal("/dashboard");
```

> **Note:** Uses Stripe Checkout URL redirect flow - no client-side Stripe SDK needed.

## Path Aliases

Vite is configured with path aliases for clean imports:

```typescript
// vite.config.ts aliases
{
  "@/components": "./src/client/components",
  "@/hooks": "./src/client/hooks",
  "@/lib": "./src/client/lib",
  "@/stores": "./src/client/stores",
  "@/types": "./src/shared/types",
  "@/constants": "./src/shared/constants",
}
```

## Build Configuration

### Development

```bash
yarn dev           # Start Vite dev server (port 3000) + Wrangler (port 8787)
yarn dev:client    # Frontend only
yarn dev:api       # Backend only with watch mode
```

### Production

```bash
yarn build         # Build client + worker
yarn build:client  # Client bundle only
yarn build:worker  # Worker bundle only
```

## Performance Optimizations

1. **Code Splitting**: React Router lazy loading for routes
2. **SWR Caching**: Deduplicated requests, stale-while-revalidate
3. **Zustand Persist**: Selective state persistence to localStorage
4. **Vite Optimization**: Tree shaking, chunk splitting

## Related Documentation

- [Backend Architecture](./backend.md) - Backend API architecture
- [Data Flow](./data-flow.md) - Data flow diagrams and patterns
- [State Management Guide](../implementation/state-management.md) - Zustand and SWR usage
- [Coding Standards](../guides/coding-standards.md) - Development conventions
- [Development Guide](../guides/development.md) - Local development setup
