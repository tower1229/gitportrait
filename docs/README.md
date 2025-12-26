# GitPortrait v2 Documentation

Welcome to the GitPortrait v2 technical documentation. This documentation covers architecture, implementation details, development guides, and maintenance procedures.

## Quick Links

| Document                                               | Description              |
| ------------------------------------------------------ | ------------------------ |
| [Quick Start](./guides/getting-started.md)             | Get running in 5 minutes |
| [Development Guide](./guides/development.md)           | Local development setup  |
| [Architecture Overview](./architecture/overview.md)    | System design            |
| [API Reference](./api/api-reference.md)                | API endpoints            |
| [Migration Checklist](./guides/migration-checklist.md) | 复用旧代码必查清单       |

## Documentation Structure

```
docs/
├── README.md                 # This file
├── architecture/             # System architecture documentation
│   ├── overview.md           # High-level architecture
│   ├── frontend.md           # React SPA architecture
│   ├── backend.md            # Hono API architecture
│   └── data-flow.md          # Data flow diagrams
├── implementation/           # Implementation details
│   ├── auth-system.md        # Better Auth configuration
│   ├── github-integration.md # GitHub API integration
│   ├── extended-data-time-stats-split.md # Extended data time stats split
│   └── state-management.md   # Zustand state management
├── guides/                   # Developer guides
│   ├── getting-started.md    # Quick start guide
│   ├── development.md        # Local development
│   ├── coding-standards.md   # Coding conventions
│   ├── deployment.md         # Deployment process
│   └── migration-checklist.md # 架构迁移代码复用检查清单
├── maintenance/              # Operations & maintenance
│   ├── troubleshooting.md    # Common issues
│   ├── performance.md        # Performance optimization
│   └── dependencies.md       # Dependency management
└── api/                      # API documentation
    └── api-reference.md      # Complete API reference
```

## Technology Stack

| Layer            | Technology                 | Purpose             |
| ---------------- | -------------------------- | ------------------- |
| Frontend         | React 19 + TypeScript      | UI Components       |
| Routing          | React Router DOM v7        | Client-side routing |
| Styling          | Tailwind CSS 4 + daisyUI 5 | UI styling          |
| Data Fetching    | SWR                        | Server data caching |
| State Management | Zustand                    | Client state        |
| Backend          | Hono                       | Edge API framework  |
| Authentication   | Better Auth                | Auth system         |
| Database         | Cloudflare D1              | SQLite on Edge      |
| Cache            | Cloudflare KV              | Key-value store     |
| Storage          | Cloudflare R2              | Object storage      |
| Build            | Vite 6                     | Fast bundling       |
| Deploy           | Wrangler                   | Cloudflare CLI      |

## Getting Help

1. Check [Troubleshooting](./maintenance/troubleshooting.md) for common issues
2. Review [Development Guide](./guides/development.md) for setup problems
3. Read [Architecture Overview](./architecture/overview.md) to understand the system

## Contributing

Before making changes:

1. Read [Coding Standards](./guides/coding-standards.md)
2. Understand the [Architecture](./architecture/overview.md)
3. Follow the [Development Guide](./guides/development.md)

## Version History

| Version | Date    | Changes                                    |
| ------- | ------- | ------------------------------------------ |
| 2.0.0   | 2024-12 | Initial v2 architecture (Hono + React SPA) |
