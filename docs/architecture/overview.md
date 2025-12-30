# System Architecture Overview

GitPortrait v2 is built on a modern edge-first architecture, designed for performance and simplicity.

## Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────┐
│                         Client (Browser)                        │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │              React SPA (Vite + React Router)            │    │
│  │  ┌─────────────┐  ┌──────────────┐  ┌───────────────┐   │    │
│  │  │   Zustand   │  │   SWR Cache  │  │   Components  │   │    │
│  │  │   Stores    │  │              │  │               │   │    │
│  │  └─────────────┘  └──────────────┘  └───────────────┘   │    │
│  └─────────────────────────────────────────────────────────┘    │
└───────────────────────────────┬─────────────────────────────────┘
                                │ HTTPS
                                ▼
┌─────────────────────────────────────────────────────────────────┐
│                   Cloudflare Workers (Edge)                     │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │                      Hono Framework                     │    │
│  │  ┌─────────────┐  ┌──────────────┐  ┌───────────────┐   │    │
│  │  │ Better Auth │  │  API Routes  │  │   Middleware  │   │    │
│  │  │             │  │              │  │               │   │    │
│  │  └─────────────┘  └──────────────┘  └───────────────┘   │    │
│  └─────────────────────────────────────────────────────────┘    │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │                     Data Layer                          │    │
│  │  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐   │    │
│  │  │  D1 (SQLite) │  │  KV Storage  │  │  R2 (Images) │   │    │
│  │  │  User Data   │  │    Cache     │  │   Assets     │   │    │
│  │  └──────────────┘  └──────────────┘  └──────────────┘   │    │
│  └─────────────────────────────────────────────────────────┘    │
└───────────────────────────────┬─────────────────────────────────┘
                                │
                                ▼
┌─────────────────────────────────────────────────────────────────┐
│                      External Services                          │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────────────┐   │
│  │  GitHub API  │  │   Stripe     │  │    OpenAI / Claude   │   │
│  │              │  │              │  │                      │   │
│  └──────────────┘  └──────────────┘  └──────────────────────┘   │
└─────────────────────────────────────────────────────────────────┘
```

## Technology Stack

**核心技术栈：**

| Layer         | Technology                 | Purpose                   |
| ------------- | -------------------------- | ------------------------- |
| Frontend      | React 19 + Vite            | Single Page Application   |
| Routing       | React Router Dom           | Client-side routing       |
| Backend       | Hono                       | Edge-native web framework |
| Database      | Cloudflare D1              | SQLite at the edge        |
| Hosting       | Cloudflare Workers         | Edge compute              |

> **完整技术栈列表：** 查看 [文档技术栈](../README.md#technology-stack) 获取所有技术栈的详细版本和用途说明。

## Key Design Decisions

### 1. Edge-First Architecture

All server-side code runs on Cloudflare Workers, providing:

- Global low-latency (< 50ms to users worldwide)
- Automatic scaling with no cold starts
- Integrated data services (D1, KV, R2)

### 2. Separation of Concerns

```
src/
├── api/           # Hono API routes
├── auth/          # Better Auth configuration
├── client/        # React SPA (frontend only)
├── services/      # Business logic (backend only)
├── shared/        # Shared types and constants
└── worker.ts      # Cloudflare Worker entry point
```

### 3. Type-Safe End-to-End

- Shared types in `src/shared/types/`
- API responses strictly typed
- Hono context bindings for Cloudflare services

### 4. Dependency Injection

Services receive their dependencies (D1, KV, etc.) through function parameters, not global state. This enables:

- Testability
- Edge runtime compatibility
- Clear dependency graphs

## Request Flow

1. **Browser** → Request to `*.workers.dev` or custom domain
2. **Cloudflare Edge** → Route to nearest Worker
3. **Hono** → Match route, run middleware
4. **Better Auth** → Verify session (if authenticated route)
5. **Service Layer** → Business logic with injected dependencies
6. **D1/KV/R2** → Data access
7. **Response** → JSON API response to client
8. **SWR** → Cache response, update React state

## Related Documentation

- [Frontend Architecture](./frontend.md) - React SPA architecture and routing
- [Backend Architecture](./backend.md) - Hono API architecture
- [Data Flow](./data-flow.md) - Data flow patterns and diagrams
- [Database Schema](./database-schema.md) - Complete database schema reference
- [Development Guide](../guides/development.md) - Local development setup
