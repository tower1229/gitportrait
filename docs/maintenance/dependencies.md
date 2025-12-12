# Dependencies Guide

This document describes the project dependencies, their purposes, and upgrade considerations.

## Requirements

- **Node.js**: >= 20
- **Package Manager**: Yarn 1.22.22

## Production Dependencies

### Core Framework

| Package            | Version | Purpose                   |
| ------------------ | ------- | ------------------------- |
| `react`            | ^19.2.1 | UI framework              |
| `react-dom`        | ^19.2.1 | React DOM renderer        |
| `react-router-dom` | ^7.6.1  | Client-side routing       |
| `hono`             | ^4.7.0  | Edge-native web framework |

### State Management

| Package   | Version | Purpose                  |
| --------- | ------- | ------------------------ |
| `zustand` | ^5.0.9  | Client state management  |
| `swr`     | ^2.3.7  | Server state and caching |

### Authentication

| Package       | Version | Purpose                  |
| ------------- | ------- | ------------------------ |
| `better-auth` | ^1.2.0  | Authentication framework |

### Database

| Package       | Version | Purpose               |
| ------------- | ------- | --------------------- |
| `drizzle-orm` | ^0.45.0 | TypeScript ORM for D1 |

### Styling

| Package                    | Version | Purpose                    |
| -------------------------- | ------- | -------------------------- |
| `tailwindcss`              | ^4.1.17 | Utility-first CSS          |
| `daisyui`                  | 5.5.8   | Tailwind component library |
| `clsx`                     | ^2.1.1  | Class name utility         |
| `tailwind-merge`           | ^3.4.0  | Merge Tailwind classes     |
| `class-variance-authority` | ^0.7.1  | Variant styling            |

### UI Components

| Package                         | Version  | Purpose             |
| ------------------------------- | -------- | ------------------- |
| `@radix-ui/react-dropdown-menu` | ^2.1.16  | Accessible dropdown |
| `lucide-react`                  | ^0.556.0 | Icon library        |
| `vaul`                          | ^1.1.2   | Drawer component    |
| `react-hot-toast`               | ^2.6.0   | Toast notifications |

### Animation

| Package         | Version   | Purpose           |
| --------------- | --------- | ----------------- |
| `framer-motion` | ^12.23.25 | Animation library |
| `motion`        | ^12.23.26 | Motion primitives |

### Charts & Visualization

| Package                 | Version | Purpose                      |
| ----------------------- | ------- | ---------------------------- |
| `d3`                    | ^7.9.0  | Data visualization           |
| `d3-sankey`             | ^0.12.3 | Sankey diagrams              |
| `d3-scale`              | ^4.0.2  | D3 scales                    |
| `d3-shape`              | ^3.2.0  | D3 shapes                    |
| `recharts`              | ^3.5.1  | React charts                 |
| `react-github-calendar` | ^5.0.0  | GitHub contribution calendar |

### Payments

| Package             | Version | Purpose                                     |
| ------------------- | ------- | ------------------------------------------- |
| `stripe`            | ^20.0.0 | Stripe SDK (server-side only)               |
| `@stripe/stripe-js` | ^8.5.3  | Stripe SDK (unused - checkout URL redirect) |

> **Note:** The app uses Stripe Checkout URL redirect flow, so `@stripe/stripe-js`
> is not actively used and can be removed in a future cleanup.

### Utilities

| Package         | Version  | Purpose                 |
| --------------- | -------- | ----------------------- |
| `uuid`          | ^13.0.0  | UUID generation         |
| `qrcode`        | ^1.5.4   | QR code generation      |
| `html-to-image` | ^1.11.13 | DOM to image conversion |
| `react-is`      | ^19.2.3  | React type checks       |

## Development Dependencies

### Build Tools

| Package                | Version | Purpose           |
| ---------------------- | ------- | ----------------- |
| `vite`                 | ^6.3.5  | Build tool        |
| `@vitejs/plugin-react` | ^4.5.2  | React Vite plugin |
| `@hono/vite-build`     | ^1.2.0  | Hono Vite plugin  |
| `wrangler`             | ^4.53.0 | Cloudflare CLI    |

### TypeScript

| Package                     | Version       | Purpose             |
| --------------------------- | ------------- | ------------------- |
| `typescript`                | ^5.9.3        | TypeScript compiler |
| `@types/react`              | ^19.2.7       | React types         |
| `@types/react-dom`          | ^19.2.3       | React DOM types     |
| `@types/node`               | ^24.10.2      | Node.js types       |
| `@cloudflare/workers-types` | ^4.20251209.0 | Workers types       |

### Database Tools

| Package       | Version | Purpose                    |
| ------------- | ------- | -------------------------- |
| `drizzle-kit` | ^0.31.8 | Drizzle CLI and migrations |

### CSS Processing

| Package                | Version  | Purpose          |
| ---------------------- | -------- | ---------------- |
| `postcss`              | ^8.5.6   | CSS processing   |
| `autoprefixer`         | ^10.4.21 | Vendor prefixes  |
| `@tailwindcss/postcss` | ^4.1.17  | Tailwind PostCSS |

### Testing & Linting

| Package  | Version | Purpose        |
| -------- | ------- | -------------- |
| `vitest` | ^3.2.4  | Test framework |
| `eslint` | ^9.39.1 | Code linting   |

### Development Utilities

| Package        | Version | Purpose                |
| -------------- | ------- | ---------------------- |
| `concurrently` | ^9.2.1  | Run multiple processes |

## Upgrade Guide

### Minor Version Updates

Safe to upgrade regularly:

```bash
# Check for updates
yarn outdated

# Update all minor versions
yarn upgrade
```

### Major Version Updates

Require careful testing:

#### React 19+

- New features: use, Actions, Server Components support
- Breaking: Removed legacy APIs

#### Tailwind CSS 4

- New: CSS-first configuration
- Breaking: `tailwind.config.js` deprecated
- Migration: Use `@import` in CSS

#### DaisyUI 5

- New: Native Tailwind 4 support
- Breaking: Some class name changes
- See: [DaisyUI 5 upgrade guide](https://daisyui.com/docs/upgrade/)

#### Better Auth 1.x

- Check release notes for breaking changes
- Test OAuth flows after upgrade

### Cloudflare Dependencies

Update together to avoid compatibility issues:

```bash
yarn add @cloudflare/workers-types@latest wrangler@latest
```

## Security Updates

### Check for Vulnerabilities

```bash
# Audit dependencies
yarn audit

# Fix automatically (if possible)
yarn audit fix
```

### Critical Packages

Monitor these for security updates:

- `better-auth` - Authentication
- `stripe` - Payments
- `drizzle-orm` - Database

## Dependency Tree

```
gitportrait
├── Frontend (React SPA)
│   ├── react, react-dom
│   ├── react-router-dom
│   ├── zustand (state)
│   ├── swr (data fetching)
│   ├── tailwindcss, daisyui (styling)
│   └── framer-motion (animation)
│
├── Backend (Hono Worker)
│   ├── hono
│   ├── better-auth
│   ├── drizzle-orm
│   └── stripe
│
└── Build (Vite + Wrangler)
    ├── vite, @vitejs/plugin-react
    ├── wrangler
    └── typescript
```

## Known Issues

### React 19 + Framer Motion

- Some React 19 features may have compatibility issues
- Solution: Use `motion` package directly if needed

### Tailwind 4 + DaisyUI

- Ensure DaisyUI version supports Tailwind 4
- Use `@plugin "daisyui"` syntax in CSS

## Related Documentation

- [Development Guide](../guides/development.md)
- [Deployment Guide](../guides/deployment.md)
- [Troubleshooting](./troubleshooting.md)
