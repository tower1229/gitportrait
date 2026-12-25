<div align="center">
  <img src="public/favicon/favicon.svg" width="48" height="48" alt="GitPortrait" />
  <h1>GitPortrait</h1>
  <p>Turn any GitHub profile and its contribution history into a 1:1.28 movie-style character poster.</p>
  <p>
    <a href="https://gitportrait.refined-x.workers.dev">Live demo</a> ·
    <a href="#self-hosting">Self-hosting</a> ·
    <a href="docs/architecture.md">Architecture</a> ·
    <a href="README.md">简体中文</a>
  </p>
  <p>
    <a href="https://github.com/tower1229/gitportrait/actions/workflows/ci.yml"><img src="https://github.com/tower1229/gitportrait/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT" /></a>
  </p>
</div>

<table align="center">
  <tr>
    <td align="center" width="33%">
      <a href="https://gitportrait.refined-x.workers.dev/p/antfu">
        <img src="docs/assets/poster-antfu.jpg" alt="GitPortrait poster for Anthony Fu" width="100%" />
      </a>
      <br />
      <sub><strong>Anthony Fu</strong> · <code>@antfu</code></sub>
    </td>
    <td align="center" width="33%">
      <a href="https://gitportrait.refined-x.workers.dev/p/yyx990803">
        <img src="docs/assets/poster-yyx990803.jpg" alt="GitPortrait poster for Evan You" width="100%" />
      </a>
      <br />
      <sub><strong>Evan You</strong> · <code>@yyx990803</code></sub>
    </td>
    <td align="center" width="33%">
      <a href="https://gitportrait.refined-x.workers.dev/p/tower1229">
        <img src="docs/assets/poster-tower1229.jpg" alt="GitPortrait poster for tower1229" width="100%" />
      </a>
      <br />
      <sub><strong>🦄9527</strong> · <code>@tower1229</code></sub>
    </td>
  </tr>
</table>

<p align="center">
  <sub>Click any poster to open the live page, or look up your own GitHub handle at <a href="https://gitportrait.refined-x.workers.dev">gitportrait.refined-x.workers.dev</a>.</sub>
</p>

> Note: The web UI is in Simplified Chinese (`zh-CN`), while the codebase, config templates, and Cloudflare Workers deployment setup work anywhere.

## What it does

GitHub contribution graphs are useful, but dry to share. GitPortrait pulls a user's public activity and turns it into a poster you can save or link directly:

1. **Public GitHub snapshot**: Two GraphQL queries fetch multi-year totals, the past 365 days of activity, language share, pinned and flagship repos, longest streak, peak day, and four-dimension scores. Cached in Cloudflare KV for 24 hours.
2. **Character reading**: Looks at repos, languages, and commit habits, pairs the profile with a fitting film or literature character, and lists three repo-backed reasons. Streamed over SSE and cached in KV for 7 days.
3. **1:1.28 poster rendering**: Drawn client-side with native HTML5 Canvas 2D and exported as `1800 × 2304` PNG. Whenever a wallpaper or portrait cover is painted, it scores luminance and dual-layout framing (`normal` vs `split` with upward lift) so subjects are never bisected or covered by headlines. The lower darkroom area pairs a luminous glass contribution chart (with subtle in-pillar sparks on live previews), 4 selectable metrics, and an archival film colophon footer with a built-in, zero-dependency scannable QR seal snapped to crisp device pixels on export. Both copied share links and the poster QR seal encode the exact WYSIWYG parameters (`?w=<id>&m=...` or `?bg=portrait&p=<id>&av=portrait`) so scanning opens the exact background, portrait, and metrics shown on the poster.
4. **Optional owner features**: GitHub OAuth defaults to `read:user` and `user:email` only. Signing in syncs your default poster settings to KV and lets you generate free `3:4` cinematic portrait stills (for accounts at least 7 days old with activity). Stills can be used directly as the poster cover with multi-frame switching, full-size textless download, and role-separated archival in the Deep Archive, while the small badge keeps your GitHub avatar by default (switchable anytime). Including private repo counts uses incremental `repo` authorization that you can turn on or off anytime in Settings; tokens are encrypted with AES-GCM before entering D1.

<p align="center">
  <img src="docs/assets/preview-premiere.jpg" alt="GitPortrait profile share page with framed poster and darkroom console" width="100%" />
  <br />
  <sub>Profile share page: double-matted poster stage, in-pillar sparks, still/wallpaper film console, and curatorial header.</sub>
</p>

<p align="center">
  <img src="docs/assets/preview-archive.jpg" alt="GitPortrait deep archive 01-07 darkroom folio and still dossier" width="84%" />
  <br />
  <sub>Deep archive (01 — 07): long-form reading, role & still dossier, repo-backed traits, 4-dimension scores, language share, and 52-week heatmap.</sub>
</p>

## Stack

No Tailwind and no component library. Everything runs on Cloudflare Workers with static assets, KV, D1, and R2 in one place:

| Layer | Implementation |
| --- | --- |
| Runtime & storage | Cloudflare Workers, KV (profile/reading/preference cache), D1 (users & portrait records), R2 (portraits & wallpaper gallery) |
| Server & auth | Hono + Better Auth (minimal GitHub OAuth scopes, incremental `repo` opt-in, AES-GCM token encryption) |
| Client & canvas | React 19 + Vite 8 + native Canvas 2D, Simplified Chinese UI |
| AI fallback chain | Character reading: OpenAI `gpt-6.2-sol` (`reasoning_effort: low`), falling back to DeepSeek Flash (`thinking: disabled`). Portraits: Gemini → OpenRouter → AI Gateway, with global UTC daily caps and per-user limits |
| Wallpaper gallery | Worker-first R2 proxy for `/wallpapers.json` and `/static/wall/*`, 4 built-in fallback images under `src/client/assets/`, weekly GitHub Actions refill |

More docs (in Chinese):
- [Architecture guide](docs/architecture.md)
- [R2 wallpaper gallery & automation](docs/wallpapers.md)
- [Brand visual guidelines](docs/brand-vi.md)

## Self-hosting

You need Node.js `>=22.12.0` (Node `24` recommended, see `.nvmrc`) and a Cloudflare account with Workers, KV, D1, and R2 enabled.

### 1. Config and Cloudflare resources

```bash
git clone https://github.com/tower1229/gitportrait.git
cd gitportrait
npm install
cp wrangler.example.jsonc wrangler.jsonc
```

Provision your own resources, replace the `<YOUR_...>` placeholders in `wrangler.jsonc`, and set `vars.APP_URL` to your domain:

```bash
npx wrangler kv namespace create KV
npx wrangler kv namespace create KV --preview
npx wrangler d1 create github-card-db
npx wrangler r2 bucket create gitportrait-images
npx wrangler r2 bucket create gitportrait-images-preview
```

### 2. Initialize D1

For a fresh deployment, apply the idempotent 6-table baseline in `drizzle/bootstrap.sql`:

```bash
npx wrangler d1 execute github-card-db --remote --file=drizzle/bootstrap.sql
```

> The default D1 database name is `github-card-db` (matching `wrangler.example.jsonc` and `db:push*` in `package.json`). If you choose a different name, update `database_name` and those scripts to match. If you are upgrading an existing deployment or need full historical migration tracking, use `npm run db:push-remote`. Do not edit or renumber historical files in `drizzle/migrations/`.

### 3. GitHub OAuth and secrets

Create a GitHub OAuth App with the callback URL:

```text
https://<YOUR_WORKER_DOMAIN>/api/auth/callback/github
```

Set production secrets with `wrangler secret put` (see [`.env.example`](.env.example) for the full list):

```bash
npx wrangler secret put GITHUB_TOKENS           # Required: comma-separated GitHub PATs for public profile fetches
npx wrangler secret put BETTER_AUTH_SECRET      # Required for auth: Better Auth session secret
npx wrangler secret put TOKEN_ENCRYPTION_KEY    # Recommended: dedicated master key for OAuth token encryption
npx wrangler secret put GITHUB_ID               # Required for auth: GitHub OAuth Client ID
npx wrangler secret put GITHUB_SECRET           # Required for auth: GitHub OAuth Client Secret
npx wrangler secret put OPENAI_API_KEY          # Optional: primary model for character reading
npx wrangler secret put DEEPSEEK_API_KEY        # Optional: fallback model for character reading
npx wrangler secret put GEMINI_API_KEY          # Optional: portrait generation (Gemini -> OpenRouter -> AI Gateway)
npx wrangler secret put REFRESH_CACHE_TOKEN     # Optional: Bearer token for wallpaper & portrait cleanup admin APIs
```

To customize the contact email on the Privacy / Terms pages, pass `VITE_CONTACT_EMAIL` at deploy time:

```bash
VITE_CONTACT_EMAIL=admin@example.com npm run deploy
```

### 4. Build and deploy

```bash
npm run deploy
```

## Local development

```bash
npm install
cp .env.example .dev.vars
```

Fill in only what you need in `.dev.vars`:
- Public profiles and posters only: `GITHUB_TOKENS`
- Character reading: add `OPENAI_API_KEY` and/or `DEEPSEEK_API_KEY`
- Sign-in, private repo toggle, cloud defaults, and self-portrait: add `GITHUB_ID`, `GITHUB_SECRET`, `BETTER_AUTH_SECRET`, and set `APP_URL=http://localhost:3000`

Initialize local D1 and start the dev server:

```bash
npm run db:push
# Or use the clean baseline: npx wrangler d1 execute github-card-db --local --file=drizzle/bootstrap.sql
npm run build && npm run dev
```

Common scripts:

| Command | Purpose |
| --- | --- |
| `npm run typecheck` | TypeScript check (`src/`, tests, `scripts/`) |
| `npm run lint` | ESLint (0 error / 0 warning) |
| `npm test` | Vitest unit tests |
| `npm run test:coverage` | Coverage report |
| `npm run test:wallpapers` | Wallpaper pipeline tests |
| `npm run build` | Build client (`dist/client`) and worker (`dist/worker/index.js`) |
| `npm run deploy` | Build and deploy to Cloudflare Workers |

CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs on Node `24` for every push to `main` and PR: `npm ci` → `typecheck` → `lint` → `test` → local empty-DB D1 migration smoke test → `build`.

## Operations notes

<details>
<summary>Wallpaper gallery CLI</summary>

Wallpaper scripts read the target domain from `--app-url`, `WALLPAPERS_APP_URL` / `APP_URL`, or `.dev.vars`:

```bash
APP_URL=https://<YOUR_WORKER_DOMAIN> npm run wallpapers:sync -- status
npm run wallpapers:import -- <dir> --app-url https://<YOUR_WORKER_DOMAIN>
npm run wallpapers:auto -- --dry-run
```

See [docs/wallpapers.md](docs/wallpapers.md) for the weekly GitHub Actions setup.

</details>

<details>
<summary>Quotas and kill switches</summary>

Defaults in `wrangler.example.jsonc`:
- `DAILY_AI_TEXT_LIMIT=1000`
- `DAILY_PORTRAIT_LIMIT=40`
- `USER_PORTRAIT_LIMIT=2`

Set any of these to `0` to turn off the matching AI feature immediately while keeping profile cards and posters working.

</details>

## License and community

- [MIT License](LICENSE)
- [CONTRIBUTING.md](CONTRIBUTING.md)
- [SECURITY.md](SECURITY.md)
- [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)
