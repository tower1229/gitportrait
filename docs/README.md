# GitPortrait v2 Documentation

Welcome to the GitPortrait v2 technical documentation. This documentation covers architecture, implementation details, development guides, and maintenance procedures.

## Quick Links

| Document                                               | Description              |
| ------------------------------------------------------ | ------------------------ |
| [Antigravity 交接](./handoffs/antigravity.md) | 当前开发分支入口、验证与下一步 |
| [Quick Start](./guides/getting-started.md)             | Get running in 5 minutes |
| [Development Guide](./guides/development.md)           | Local development setup  |
| [Environment Variables](./guides/environment-variables.md) | Complete environment variable reference |
| [Architecture Overview](./architecture/overview.md)    | System design            |
| [Database Schema](./architecture/database-schema.md)    | Database structure reference |
| [API Reference](./api/api-reference.md)                | API endpoints            |
| [PRD Index](./prd/README.md)                           | Product requirements index |
| [Test Cases Index](./test-cases/README.md)             | PRD to test coverage mapping |
| [Refactoring Statistics (Archive)](./archive/refactoring-statistics.md) | Historical refactor report |
| [Background CPU Report (Archive)](./archive/background-image-cpu-optimization-report.md) | Legacy optimization investigation |
| [v3 Handoff (zero-cost + linear flow)](./handoffs/2026-05-22-v3-zero-cost-linear-flow-handoff.md) | Historical v3 initiative — session handoff & merged plan |
| [Migration Checklist](./guides/migration-checklist.md) | 复用旧代码必查清单       |

## Documentation Structure

```
docs/
├── README.md                 # This file (documentation index)
├── architecture/             # System architecture documentation
│   ├── overview.md           # High-level architecture
│   ├── frontend.md           # React SPA architecture
│   ├── backend.md            # Hono API architecture
│   ├── data-flow.md          # Data flow diagrams
│   └── database-schema.md    # Database schema reference (NEW)
├── implementation/           # Implementation details
│   ├── auth-system.md        # Better Auth configuration
│   ├── github-integration.md # GitHub API integration
│   ├── ai-analysis-system.md # AI analysis system
│   ├── ai-portrait-system.md # AI portrait system
│   ├── subscription-system.md # Subscription system
│   ├── state-management.md   # Zustand state management
│   └── extended-data-time-stats-split.md # Extended data time stats split
├── changelog/                # Historical change records
│   ├── prd-plan-review.md    # PRD plan review history
│   └── share-link-background-fix.md # Share link background fix
├── archive/                  # Archived reports and legacy docs
│   ├── refactoring-statistics.md # Historical refactoring statistics
│   └── background-image-cpu-optimization-report.md # Legacy investigation report
├── handoffs/                 # Session handoffs & in-flight initiative plans
│   └── 2026-05-22-v3-zero-cost-linear-flow-handoff.md
├── guides/                   # Developer guides
│   ├── getting-started.md    # Quick start guide
│   ├── development.md        # Local development
│   ├── environment-variables.md # Environment variables reference (NEW)
│   ├── coding-standards.md   # Coding conventions
│   ├── deployment.md         # Deployment process
│   └── migration-checklist.md # 架构迁移代码复用检查清单
├── maintenance/              # Operations & maintenance
│   ├── troubleshooting.md    # Common issues
│   ├── performance.md        # Performance optimization
│   └── dependencies.md       # Dependency management
├── api/                      # API documentation
│   └── api-reference.md      # Complete API reference (updated with error codes)
├── prd/                      # Product Requirements Documents
│   ├── README.md             # PRD index
│   └── *.md                  # Individual PRD documents
└── test-cases/               # Test-case documentation
    ├── README.md             # Test-case index
    └── *.md                  # Individual test-case specs/checklists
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
| Build            | Vite 7                     | Fast bundling       |
| Deploy           | Wrangler                   | Cloudflare CLI      |

## Getting Help

1. Check [Troubleshooting](./maintenance/troubleshooting.md) for common issues
2. Review [Development Guide](./guides/development.md) for setup problems
3. Read [Architecture Overview](./architecture/overview.md) to understand the system
4. Consult [Environment Variables](./guides/environment-variables.md) for configuration
5. Reference [Database Schema](./architecture/database-schema.md) for data structure

## Contributing

Before making changes:

1. Read [Coding Standards](./guides/coding-standards.md)
2. Understand the [Architecture](./architecture/overview.md)
3. Follow the [Development Guide](./guides/development.md)

## Document Organization Principles

1. **Single Source of Truth (SSOT)**: Each piece of information has one authoritative source
   - Better Auth config: [Auth System Implementation](./implementation/auth-system.md)
   - React Router usage: [Frontend Architecture](./architecture/frontend.md)
   - Technology stack: [Technology Stack](#technology-stack) (this file)
   - Environment variables: [Environment Variables Guide](./guides/environment-variables.md)
   - Database schema: [Database Schema](./architecture/database-schema.md)

2. **Cross-References**: Related documents link to each other for easy navigation

3. **Separation of Concerns**:
   - `architecture/` - System design and structure
   - `implementation/` - Current implementation details
   - `changelog/` - Historical change records
   - `archive/` - Archived reports and superseded docs
   - `guides/` - How-to guides and references
   - `prd/` - Product requirements documents
   - `test-cases/` - Test-case specs and coverage mapping

## Version History

| Version | Date       | Changes                                    |
| ------- | ---------- | ------------------------------------------ |
| 2.0.0   | 2024-12    | Initial v2 architecture (Hono + React SPA) |
| 2.1.0   | 2025-12-30 | Documentation improvement (SSOT, cross-references, new docs) |
