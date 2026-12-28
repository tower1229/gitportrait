<div align="center">
  <img src="public/favicon/favicon.svg" width="48" height="48" alt="GitPortrait" />
  <h1>GitPortrait</h1>
  <p>Turn any GitHub profile and its contribution history into a 1:1.28 movie-style character poster.</p>
  <p>
    <a href="https://gitportrait.refined-x.workers.dev">Live demo</a> ·
    <a href="#poster-algorithms-and-performance">Algorithms and performance</a> ·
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
2. **Character reading** matches a profile to a character from film or literature using repos, languages, and commit habits. The reading includes evidence from public work, streams over SSE, and stays in KV for 7 days. For a film still, the image model uses cues from one production and scene, including the character's appearance, costume, actions, and surroundings. Your GitHub avatar stays on the poster and is never sent to the image model.
3. **High-resolution posters**. The browser renders a 1:1.28 poster with Canvas 2D and exports a `1800 × 2304` PNG. After generation, the creator’s browser loads MediaPipe Face Landmarker from the same site and saves face bounding boxes in D1. If the page closes or reloads before the result is saved, detection can resume once when the signed-in creator next opens the poster. Visitors can view and export posters without downloading the model. The layout uses the stored boxes and measured headline lines to adjust the crop, type size, and split. Portraits without boxes use brightness and texture analysis. Each poster includes a contribution chart, four selectable metrics, and a QR code that shares the same background, avatar mode, and metrics as the copied link.
4. **Optional owner features**: GitHub OAuth defaults to `read:user` and `user:email` only. Signing in syncs your default poster settings to KV and lets you generate free `3:4` cinematic portrait stills (for accounts at least 7 days old with activity). Stills can be used directly as the poster cover with multi-frame switching, full-size textless download, and role-separated archival in the Deep Archive, while the small badge keeps your GitHub avatar by default (switchable anytime). Including private repo counts uses incremental `repo` authorization that you can turn on or off anytime in Settings; tokens are encrypted with AES-GCM before entering D1.

<p align="center">
  <img src="docs/assets/preview-premiere.jpg" alt="GitPortrait poster, character profile and export controls" width="100%" />
  <br />
  <sub>Poster page with sample data. Open the editor to change the cover, avatar and four metrics. <a href="docs/assets/preview-home.jpg">View the home page</a></sub>
</p>

<p align="center">
  <img src="docs/assets/preview-archive.jpg" alt="GitPortrait archive with film stills, scores, a contribution calendar and projects" width="84%" />
  <br />
  <sub>Scroll down the same page for the character reading, film stills, coding traits, scores, languages, contribution history and projects. The example uses sample data.</sub>
</p>

## Year in review

From December 1 through January 31 (UTC+8), a ticket on the home page, the account menu and profile pages link to a mobile year in review. January shows the previous year. The film follows your public GitHub activity, from long streaks and weekends to projects and the pull requests you reviewed. When available, a sample of public commits shows evenings with activity. Scroll through the highlights and swipe across the timeline to stamp a date on the closing ticket.

At the end, tap “生成年度海报” to preview the `1170 × 2532` PNG with a QR code. Tap “保存图片” or long-press the image to save it. You can also copy the link. Each archived page includes a title, summary and social preview image. The QR code works through November 30 of the following year. At midnight on December 1 (UTC+8), the next season opens and the previous one retires. Five shared illustrations cover all themes. This feature needs no sign-in, private repository access or image generation.

When self-hosting, keep the share domain, the `/year/` route and the current season’s R2 snapshots available throughout the season. The daily job removes retired snapshots in batches. Expiration of the short-lived KV index does not break active links.

## Poster algorithms and performance

| Algorithm | Use in the poster |
| --- | --- |
| [Multiscale brightness gradients](src/client/lib/poster/compose.ts#L26) | Score candidate crops using contours sampled at 1, 4 and 10 px on a thumbnail |
| [Face-aware layout](src/client/lib/poster/portrait-layout.ts#L124) | Choose the crop and split position from face bounds, headroom and headline dimensions |
| [Circular hue histogram](src/client/lib/poster/analyze.ts#L59) | Weight 36 hue bins by chroma and derive background and accent colors from the dominant hue |
| [Brightness percentiles and edge density](src/client/lib/poster/analyze.ts#L105) | Set overlay opacity from the 95th percentile of brightness and the fraction of edge pixels behind the headline |
| [Downsampling and edge padding](src/client/lib/poster/background.ts#L22) | Replicate edge pixels to prevent dark halos when blurring the background |
| [Grapheme segmentation and line breaking](src/client/lib/poster/layout.ts#L87) | Balance headline lines by measured width and enforce Chinese punctuation rules at line breaks |
| [Glyph masks and relative luminance](src/client/lib/poster/legibility.ts#L90) | Check contrast beneath individual stroke pixels and dim highlights with a feathered mask |
| [QR encoding](src/client/lib/poster/qr.ts#L326) | Generate [Reed–Solomon](src/client/lib/poster/qr.ts#L79) error correction codewords and choose the lowest-penalty mask out of eight |

| Automated gallery checks | Selection rules for automatic updates |
| --- | --- |
| [Difference hashing (dHash)](scripts/wallpapers/process-image.ts#L71) | Compare horizontally adjacent pixels in a 9 × 8 grayscale thumbnail to generate a 64-bit fingerprint |
| [Hamming distance](scripts/wallpapers/process-image.ts#L86) | Skip near duplicates that differ by [5 bits or fewer](scripts/wallpapers/refill-candidates.ts#L190) from any image already selected in the same batch |
| [Multiscale saliency analysis](scripts/wallpapers/process-image.ts#L147) | Reuse the poster renderer’s framing algorithm to select a candidate crop from subject contours |
| [Edge density and contrast](src/client/lib/poster/analyze.ts#L105) | Estimate the required background blur from edge density and the fraction of low-contrast pixels behind the headline |
| [Layout comparison](scripts/wallpapers/process-image.ts#L170) | Compare the original crop with a shifted or split layout. Reject images that [still require blur above 0.72 in split mode](scripts/wallpapers/refill-candidates.ts#L193) |
| [Gemini aesthetic scoring](scripts/wallpapers/refill-candidates.ts#L110) (optional) | Rate composition, visual clutter and space for the headline on a 100-point scale. The [default minimum is 72](scripts/wallpapers/auto-refill.ts#L87) |

| Performance optimization | Implementation |
| --- | --- |
| [Font subsetting](public/fonts/) and [WOFF2 compression](src/client/styles/global.css#L1) | 2,926 → 1,754 glyphs per Inter weight · 1.31 MiB → 213 KiB across all four files |
| [Resolution scaling](src/client/components/profile/poster-frame.ts#L20) | Analyze color and brightness at [320 × 410](src/client/lib/poster/analyze.ts#L2), preview at 540 or 720 px wide and redraw at 1800 × 2304 for export |
| [On-demand model loading](src/client/lib/portrait/location.ts#L106) | Load MediaPipe only when the owner generates a portrait or retries detection. Visitors reuse saved face bounds |
| [Offscreen rendering](src/client/lib/poster/preview.worker.ts#L17) | Composite wallpaper backgrounds on an OffscreenCanvas in a Web Worker and transfer the ImageBitmap to the main thread |
| [WeakMap layer caches](src/client/lib/poster/index.ts#L43) | Cache [backgrounds](src/client/lib/poster/background.ts#L286) by image and preview text layers and glyph masks by profile |
| [Strip processing](src/client/lib/poster/legibility.ts#L111) | Scan glyphs in 96-row strips and allocate blur buffers only inside the bounding box of low-contrast areas |
| [Wallpaper prefetching](src/client/lib/poster/prefetch.ts#L29) | Prefetch one image ahead. Pause in hidden tabs, offline, on 2G or when data saver is on |

Code walkthroughs in Chinese · [Portrait framing](docs/canvas-rendering.md#三为了让标题好看把人往下挪一点行吗) · [Text contrast](docs/canvas-rendering.md#四灯光正好穿过一笔字怎么办)

## Stack

No Tailwind and no component library. Everything runs on Cloudflare Workers with static assets, KV, D1, and R2 in one place:

| Layer | Implementation |
| --- | --- |
| Runtime & storage | Cloudflare Workers, KV (profile, reading, preference cache and annual index), D1 (users, portraits, generation locks and daily usage), R2 (annual editions, portraits and wallpaper gallery) |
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

For a fresh deployment, apply the idempotent 8-table baseline in `drizzle/bootstrap.sql`:

```bash
npx wrangler d1 execute github-card-db --remote --file=drizzle/bootstrap.sql
```

If you rename the database, update `database_name`, the `db:push*` scripts in `package.json`, and `github-card-db` in the commands below.

<details>
<summary>Upgrading portrait framing and AI quotas</summary>

Upgrade D1 before deploying the Worker. Choose one path based on how you initialized the database.

- **Wrangler migrations with a complete history** in `d1_migrations` — run `npm run db:push-remote` or `npm run db:push` locally. Do not also apply individual migrations.
- **The previous six-table `bootstrap.sql` baseline** has no migration history. Reapplying the baseline leaves existing tables unchanged, and replaying all migrations attempts to recreate them. Check the portrait table first.

```bash
npx wrangler d1 execute github-card-db --remote --command "PRAGMA table_info(ai_portraits)"
```

Only if that baseline has an `ai_portraits` table without `face_regions`, run the following migration once. Skip it if the column already exists. For local testing, replace `--remote` with `--local` in both commands.

```bash
npx wrangler d1 execute github-card-db --remote --file=drizzle/migrations/0053_add_portrait_face_regions.sql
```

Check the columns again to confirm `face_regions` exists. Existing portraits are preserved with `NULL` coordinates. Do not edit or renumber historical migrations.

For the six-table baseline, also create the daily usage and generation lock tables. Skip this command if you already applied the Wrangler migrations.

```bash
npx wrangler d1 execute github-card-db --remote --file=drizzle/migrations/0054_ai_usage.sql
```

Let in-flight requests finish before switching versions to avoid charging two counters. The first reservation carries over that UTC day's KV usage. Subsequent reservations use D1 and reset at midnight UTC. The `--reset-daily-cap` option of `portrait:reset-quota` also resets site-wide portrait usage for today. Preview with `--dry-run` first.

</details>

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

If you also use EdgeOne Makers, [deploy both targets from GitHub Actions](docs/deployment.md). The workflow defaults to a dry run and verifies the live home and annual assets after publishing.

## Local development

```bash
npm install
cp .env.example .dev.vars
```

Fill in only what you need in `.dev.vars`:
- Public profiles and posters only: `GITHUB_TOKENS`
- The year in review uses the existing D1, KV and R2 bindings. Open `/year/<year>/@octocat` locally to test the current season and its share link. Use the current year in December (UTC+8) and the previous year from January through November.
- Character reading: add `OPENAI_API_KEY` and/or `DEEPSEEK_API_KEY`
- Sign-in, the private repo toggle, and cloud defaults require `GITHUB_ID`, `GITHUB_SECRET`, `BETTER_AUTH_SECRET`, and `APP_URL=http://localhost:3000`.
- To draw a still with Gemini, also set `GEMINI_API_KEY`, sign in to your own account, and finish the character reading.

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

Upgrade the Worker before updating the wallpaper scripts. Replacing a manifest requires its current ETag. On HTTP 409, read the latest manifest and recompute the changes.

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
