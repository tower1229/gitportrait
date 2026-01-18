# Coding Standards

Coding conventions and best practices for GitPortrait v2 development.

## General Principles

1. **Keep It Simple** - Avoid over-engineering
2. **Type Safety** - Use TypeScript strictly, avoid `any`
3. **Consistency** - Follow established patterns
4. **Readability** - Write self-documenting code

## File Naming

| Type       | Convention            | Example               |
| ---------- | --------------------- | --------------------- |
| Components | PascalCase            | `ProfileCard.tsx`     |
| Hooks      | kebab-case + `use-`   | `use-auth.ts`         |
| Utilities  | kebab-case            | `swr-config.ts`       |
| Types      | kebab-case            | `responses.ts`        |
| Stores     | kebab-case + `-store` | `background-store.ts` |
| Pages      | PascalCase            | `Dashboard.tsx`       |

## Code Naming

### Variables and Functions

```typescript
// camelCase for variables and functions
const userName = "John";
const isAuthenticated = true;
function fetchUserData() { ... }
function handleSubmit() { ... }
```

### Constants

```typescript
// UPPER_SNAKE_CASE for module constants
export const MAX_RETRY_COUNT = 3;
export const API_BASE_URL = "/api";

// camelCase for object constants
export const swrConfigs = { ... };
```

### Types and Interfaces

```typescript
// PascalCase for types and interfaces
interface UserProfile { ... }
type ApiResponse<T> = { ... };

// Props suffix for component props
interface CardProps { ... }
```

## React Patterns

### Component Structure

```typescript
// 1. Imports (external, then internal)
import { useState } from "react";
import { Link } from "react-router-dom"; // See [Frontend Architecture](../architecture/frontend.md) for routing details
import { useAuth } from "@/hooks/use-auth";

// 2. Types
interface CardProps {
  title: string;
  children: React.ReactNode;
}

// 3. Component
export function Card({ title, children }: CardProps) {
  // Hooks first
  const [isOpen, setIsOpen] = useState(false);

  // Event handlers
  const handleToggle = () => setIsOpen(!isOpen);

  // Early returns for loading/error
  if (!title) return null;

  // Main render
  return (
    <div className="card">
      <h2 onClick={handleToggle}>{title}</h2>
      {isOpen && children}
    </div>
  );
}
```

### Hooks Usage

```typescript
// Use SWR for server state
import useSWR from "swr";
import { fetcher, swrConfigs } from "@/lib/swr-config";

export function useGitHubData() {
  const { data, error, isLoading } = useSWR(
    "/api/github/data",
    fetcher,
    swrConfigs.github
  );
  return { data, error, isLoading };
}

// Use Zustand for client state
import { useBackgroundStore } from "@/stores";

function Component() {
  const { backgroundId, setBackground } = useBackgroundStore();
}
```

### Event Handlers

```typescript
// Prefix with "handle"
function handleClick() { ... }
function handleSubmit() { ... }
function handleChange() { ... }

// Type events properly
function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
  setValue(e.target.value);
}
```

## TypeScript Patterns

### Type Definitions

```typescript
// Prefer interfaces for object shapes
interface User {
  id: string;
  name: string;
  email?: string;
}

// Use types for unions
type Status = "idle" | "loading" | "success" | "error";

// Use generics for reusable types
type ApiResult<T> =
  | { success: true; data: T }
  | { success: false; error: string };
```

### Avoid These

```typescript
// Don't use any
const data: any = response; // ❌

// Use unknown and narrow
const data: unknown = response; // ✅
if (isUser(data)) {
  console.log(data.name);
}

// Don't use type assertions carelessly
const user = response as User; // ❌

// Use type guards
if (isUser(response)) {
  // ✅
  const user = response;
}
```

## API Patterns (Hono)

### Route Handler

```typescript
import { Hono } from "hono";
import type { Bindings } from "@/shared/types";

const app = new Hono<{ Bindings: Bindings }>();

// Use dependency injection via context
app.get("/data", async (c) => {
  const db = c.env.DB;
  const userId = c.get("userId");

  const result = await fetchData(db, userId);

  return c.json({
    success: true,
    data: result,
  });
});

export { app };
```

### Error Handling

```typescript
app.get("/data", async (c) => {
  try {
    const result = await fetchData();
    return c.json({ success: true, data: result });
  } catch (error) {
    console.error("[API] Error:", error);
    return c.json({ success: false, error: "Failed to fetch data" }, 500);
  }
});
```

## Import Organization

```typescript
// 1. External packages
import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom"; // See [Frontend Architecture](../architecture/frontend.md) for routing patterns
import useSWR from "swr";

// 2. Internal aliases (@/)
import { useAuth } from "@/hooks/use-auth";
import { fetcher } from "@/lib/swr-config";
import type { User } from "@/types/core/user";

// 3. Relative imports
import { SubComponent } from "./SubComponent";
```

## Styling (Tailwind + daisyUI)

### Class Organization

```tsx
// Order: layout → sizing → spacing → visual → state
<div className="
  flex flex-col          // layout
  w-full max-w-md       // sizing
  p-4 gap-2             // spacing
  bg-base-200 rounded   // visual
  hover:bg-base-300     // state
">
```

### Component Classes

```tsx
// Use daisyUI component classes
<button className="btn btn-primary">Click</button>
<div className="card bg-base-200">...</div>
<input className="input input-bordered" />

// Extend with Tailwind utilities
<button className="btn btn-primary w-full mt-4">
  Full Width Button
</button>
```

## Comments

### When to Comment

```typescript
// Explain WHY, not WHAT
// Cache for 5 minutes to reduce API calls during high traffic
const CACHE_TTL = 5 * 60 * 1000;

// Document complex algorithms
/**
 * Calculates contribution score using weighted factors.
 * Formula: commits*10 + PRs*25 + issues*5 + reviews*15
 */
function calculateScore(data: ContributionData): number {
  // ...
}

// Don't state the obvious
const count = 0; // Initialize count to 0 ❌
const count = 0; // ✅ (no comment needed)
```

### JSDoc for Public APIs

```typescript
/**
 * Fetches GitHub data for the authenticated user
 *
 * @returns Object containing user data, error state, and loading state
 * @example
 * const { data, isLoading, error } = useGitHubData();
 */
export function useGitHubData(): UseGitHubDataResult {
  // ...
}
```

## Don'ts

1. **No `"use client"` directives** - This is a SPA
2. **No `process.env` in client code** - Use `import.meta.env`
3. **No Next.js imports** - Use React Router equivalents
4. **No manual fetch in useEffect** - Use SWR
5. **No inline styles** - Use Tailwind CSS
6. **No prop drilling** - Use Zustand or context
7. **No class components** - Use function components

## Code Review Checklist

- [ ] No `any` types
- [ ] Proper error handling
- [ ] Loading states handled
- [ ] Types exported if needed elsewhere
- [ ] Hooks follow naming convention
- [ ] Components follow naming convention
- [ ] No unused imports
- [ ] No console.log in production code
