# GitPortrait

[![CI](https://github.com/tower1229/gitportrait-v2/actions/workflows/ci.yml/badge.svg)](https://github.com/tower1229/gitportrait-v2/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

[简体中文](README.md) | English

Turn any GitHub user's contribution history into a cinematic poster and AI character reading—featuring shareable locked backgrounds, free self-portrait generation for signed-in owners, and a Cloudflare R2 wallpaper gallery.

Live demo: <https://gitportrait.refined-x.workers.dev>

> Note: The web UI is intentionally streamlined for Simplified Chinese (`zh-CN`), while the codebase, documentation, and Cloudflare Workers deployment templates are designed for global open-source self-hosting.

## Architecture Overview (Lean v4)

- **L1 Hardcore GitHub Data**: Two GitHub GraphQL queries fetch user identity, top repositories, language breakdown, 1-year contribution calendar, and multi-year totals, cached for 24h in Cloudflare KV (with an optional owner-only private contribution toggle).
- **L2 AI Character Reading**: Single-pass `role-card-v2.1` SSE streaming powered primarily by OpenAI `gpt-6.2-sol` (`reasoning_effort: low`), with automatic fallback to DeepSeek Flash (`thinking: disabled`) on quota/rate-limit/upstream errors, cached for 7 days in KV.
- **L3 Cinematic Self-Portrait**: Available exclusively to signed-in account owners (account age ≥ 7 days with activity), protected by per-user limits and global UTC daily caps, persisted in Cloudflare R2 + D1.
- **Poster Canvas**: Native client-side HTML5 Canvas compositing 4 curated metrics, a frosted contribution bar calendar, character copy, and adaptive framing. Share links lock background and metrics statelessly via `?w=<id>&m=...`, and signed-in owners persist defaults in both `localStorage` and KV.
- **R2 Wallpaper Gallery**: `/wallpapers.json` and `/static/wall/*` are served Worker-first from R2 with immutable caching, automated weekly refills via GitHub Actions, and 4 built-in fallback wallpapers (`alpine`, `skyline`, `temple`, `signal`) in `src/client/assets/`.

Further reading (in Chinese):
- [Architecture Guide](docs/architecture.md)
- [R2 Wallpaper Gallery & Automation](docs/wallpapers.md)

## OAuth Least-Privilege & Privacy

- **Minimal default scopes**: GitHub OAuth sign-in requests only `read:user` and `user:email` by default—sufficient for identity verification, saving poster preferences, and generating your own portrait.
- **Incremental private-repo authorization**: The `repo` scope is requested only when you explicitly opt in to include private repository contributions in Settings. You can disable it anytime or revoke the OAuth app in GitHub.
- **Encryption at rest**: OAuth tokens are encrypted with Web Crypto AES-GCM before being stored in D1 (a dedicated `TOKEN_ENCRYPTION_KEY` is strongly recommended in production).

## Self-Hosting on Cloudflare Workers

Prerequisites: Node.js `>=22.12.0` (Node `24` recommended, see `.nvmrc`) and a Cloudflare account with Workers, KV, D1, and R2 enabled.

### 1. Create Config & Cloudflare Resources

```bash
git clone https://github.com/tower1229/gitportrait-v2.git
cd gitportrait-v2
npm install
cp wrangler.example.jsonc wrangler.jsonc
```

Provision your own Cloudflare resources and replace all `<YOUR_...>` placeholders (including `vars.APP_URL`) in `wrangler.jsonc`:

```bash
npx wrangler kv namespace create KV
npx wrangler kv namespace create KV --preview
npx wrangler d1 create gitportrait-db
npx wrangler r2 bucket create gitportrait-images
npx wrangler r2 bucket create gitportrait-images-preview
```

### 2. Initialize D1 Database

For a fresh self-hosted deployment, apply the clean, idempotent Lean v4 6-table baseline schema in `drizzle/bootstrap.sql`:

```bash
npx wrangler d1 execute <YOUR_D1_DATABASE_NAME> --remote --file=drizzle/bootstrap.sql
```

> Existing deployments tracking full historical migrations can continue running `npm run db:push-remote`. Never edit or renumber historical files in `drizzle/migrations/`.

### 3. Configure GitHub OAuth & Secrets

Create a GitHub OAuth App with the Authorization callback URL:

```text
https://<YOUR_WORKER_DOMAIN>/api/auth/callback/github
```

Set production secrets via `wrangler secret put` (see [`.env.example`](.env.example) for all options):

```bash
npx wrangler secret put GITHUB_TOKENS           # Required: comma-separated GitHub PATs for public profile fetches
npx wrangler secret put BETTER_AUTH_SECRET      # Required for auth: Better Auth session secret
npx wrangler secret put TOKEN_ENCRYPTION_KEY    # Recommended: dedicated master key for OAuth token encryption
npx wrangler secret put GITHUB_ID               # Required for auth: GitHub OAuth Client ID
npx wrangler secret put GITHUB_SECRET           # Required for auth: GitHub OAuth Client Secret
npx wrangler secret put OPENAI_API_KEY          # Optional: primary AI character reading model
npx wrangler secret put DEEPSEEK_API_KEY        # Optional: fallback AI character reading model
npx wrangler secret put GEMINI_API_KEY          # Optional: portrait generation (Gemini -> OpenRouter -> AI Gateway)
npx wrangler secret put REFRESH_CACHE_TOKEN     # Optional: Bearer token for R2 wallpaper & portrait cleanup admin APIs
```

Optional build-time variable:
- `VITE_CONTACT_EMAIL`: Custom contact email displayed on the Privacy Policy / Terms of Service pages (e.g. `VITE_CONTACT_EMAIL=admin@example.com npm run deploy`).

### 4. Build & Deploy

```bash
npm run deploy
```

## Local Development

1. Install dependencies and create local secrets:

```bash
npm install
cp .env.example .dev.vars
```

2. Fill in the minimal variables in `.dev.vars`:
   - **Public profiles & posters only**: `GITHUB_TOKENS`
   - **AI character reading**: add `OPENAI_API_KEY` and/or `DEEPSEEK_API_KEY`
   - **Sign-in, private repo toggle, preferences & self-portrait**: add `GITHUB_ID`, `GITHUB_SECRET`, `BETTER_AUTH_SECRET` (and set `APP_URL=http://localhost:3000`)

3. Initialize local D1 and run dev servers:

```bash
npm run db:push
# Or use the clean baseline: npx wrangler d1 execute github-card-db --local --file=drizzle/bootstrap.sql
npm run build && npm run dev
```

Useful scripts:

```bash
npm run typecheck        # TypeScript check (src/, tests, scripts/)
npm run lint             # ESLint (0 error / 0 warning)
npm test                 # Vitest unit tests
npm run test:coverage    # Coverage report
npm run test:wallpapers  # Wallpaper pipeline tests
npm run build            # Build client (dist/client) & worker (dist/worker/index.js)
npm run deploy           # Build & deploy to Cloudflare Workers
```

## CI Gates

`.github/workflows/ci.yml` runs on Node `24` for every push to `main` and Pull Request:

`npm ci` → `npm run typecheck` → `npm run lint` → `npm test` → Local empty-DB D1 migration smoke test → `npm run build`

## Wallpaper Operations

Wallpaper scripts read the target deployment URL from `--app-url`, `WALLPAPERS_APP_URL` / `APP_URL`, or `.dev.vars`:

```bash
APP_URL=https://<YOUR_WORKER_DOMAIN> npm run wallpapers:sync -- status
npm run wallpapers:import -- <dir> --app-url https://<YOUR_WORKER_DOMAIN>
npm run wallpapers:auto -- --dry-run
```

## Quota Kill Switches

`wrangler.jsonc` defaults to `DAILY_AI_TEXT_LIMIT=1000`, `DAILY_PORTRAIT_LIMIT=40`, and `USER_PORTRAIT_LIMIT=2`. Setting any limit to `0` immediately disables the corresponding AI feature while keeping GitHub profile cards and posters fully operational.

## License & Community

- License: [MIT License](LICENSE)
- Contributing: [CONTRIBUTING.md](CONTRIBUTING.md)
- Security Policy: [SECURITY.md](SECURITY.md)
- Code of Conduct: [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)
