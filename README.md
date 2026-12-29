# LinkPulse

> Free, open-source, multi-tenant **LinkedIn content & visual scheduler** powered by legal public tech trends, **Neon Postgres**, **Upstash QStash**, **Satori** branded cards, and optional **Cloudflare Workers AI (`FLUX.1 Schnell`)** — built to run at **\$0/month with no credit card required**.

## Key Features
- **Legal Tech Trend Aggregation (Zero LinkedIn Scraping):** Fetch once, serve all users from Hacker News (Algolia), GitHub Trending repos, Dev.to, Lobste.rs, and official engineering RSS feeds, with URL/title deduplication and velocity decay scoring.
- **Hybrid Zero-Cost Visual Engine:**
  - **Branded Cards (Default):** Crisp 1200×627 PNG cards rendered via **Satori + resvg** — zero API quota, zero garbled text.
  - **Hybrid AI Background:** Optional **Cloudflare Workers AI (`FLUX.1 Schnell`)** background + Satori typography overlay (Pollinations.ai fallback).
  - **Custom Upload / Text-Only Fallback:** Graceful degradation if external APIs are down.
- **Dual Publishing Modes:** Per-user toggle between **`MANUAL` (Human Approval)** (default; skips safely if missed) and **`AUTO` (Auto-Publish)** (auto-falls back to approval if a quality/safety check flags a draft).
- **Idempotent Multi-Tenant Scheduling:** IANA timezone + DST-aware scheduling, deterministic jitter, two-phase draft lead time, Upstash QStash signature verification, atomic DB publish locks, and `AMBIGUOUS_TIMEOUT` protection to prevent duplicate LinkedIn posts.
- **60-Day LinkedIn Token Watchdog:** Self-serve LinkedIn `w_member_social` tokens have no refresh token — LinkPulse encrypts tokens with **AES-256-GCM**, notifies at 7d/3d/1d before expiry, and pauses schedules cleanly instead of silently failing.
- **BYOK (Bring Your Own Key):** External users can supply their own free Gemini/Groq/Cloudflare keys so shared instances scale at \$0.

## Zero-Credit-Card Free Stack
- **App / API:** Next.js App Router (TypeScript) + Tailwind CSS (Vercel Hobby / Docker self-host)
- **Database:** Neon Postgres + Drizzle ORM
- **Queue / Scheduler:** Upstash QStash (1,000 msgs/day)
- **Rate Limiting & Circuit Breaker:** Upstash Redis
- **AI Text:** Google Gemini Flash → Groq → Cloudflare Workers AI
- **AI Images:** Satori + resvg (default) & Cloudflare Workers AI `FLUX.1 Schnell`
- **Object Storage:** Supabase Storage (1 GB free, 7-day auto-cleanup TTL)
- **Email:** Resend (3,000/mo, 100/day)

## Quick Start
```bash
npm install
cp .env.example .env.local
# Fill in DATABASE_URL, AUTH_SECRET, ENCRYPTION_KEY_V1, LINKEDIN_*, QSTASH_*, GEMINI_API_KEY
npm run db:push
npm run dev
```

Run tests and typechecks:
```bash
npm run typecheck
npm test
```

## Self-Hosting & LinkedIn Setup
1. Create an app in the [LinkedIn Developer Portal](https://www.linkedin.com/developers/).
2. Enable two self-serve products:
   - **Sign In with LinkedIn using OpenID Connect** (`openid`, `profile`, `email`)
   - **Share on LinkedIn** (`w_member_social`)
3. Add your redirect URI (`https://your-domain/api/linkedin/callback`).
4. Keep `LINKEDIN_DRY_RUN=true` until you verify your first draft and test post.
5. Configure QStash schedules (33 msgs/day baseline out of 1,000 free):
   - `POST /api/internal/trends-ingest` (`0 */3 * * *` — 8 msgs/day, HN + GitHub)
   - `POST /api/internal/scheduler-tick` (`0 * * * *` — 24 msgs/day, keeps Neon idle burn low)
   - `POST /api/internal/token-watchdog` (`0 4 * * *` — 1 msg/day)

*(Zero Supabase Storage bucket and zero `storage-cleanup` cron needed — Satori renders PNG cards in memory inside `post-publish` and `/api/jobs/[id]/card-preview`.)*

## Lean v1 Safety Gate (Fail-Closed)
Every auto-generated draft must pass all 6 deterministic checks in `src/lib/gate.ts` before transitioning to `APPROVED` — any failure fails closed to `SKIPPED`:
1. Valid Zod schema + plain text (no raw Markdown)
2. Length `<= 3000` characters
3. Zero banned cliché phrases + emoji cap (`<= 4`)
4. Source grounding (includes canonical HN/GitHub URL, zero foreign invented URLs)
5. Niche match + no repeat topic in last 30 days
6. Daily cap (`<= 1 post/day`)

## Pages Included
- `/` — Blue-sky marketing landing page with 3D fanned dashboard cards, source marquee, count-up stats, and capabilities carousel
- `/login` & `/onboarding` — Auth.js v5 login (GitHub OAuth) & 4-step setup wizard with live brand card preview
- `/dashboard` — Token watchdog status, KPIs, Recent Posted History mini-feed, and live trend pool
- `/queue` — Draft review/edit & manual trigger controls
- `/history` — Complete searchable Posted History with CSV export, LinkedIn permalinks, re-draft, timeout resolve, and on-demand in-memory Satori card previews
- `/trends`, `/schedule`, `/settings`, `/privacy`, `/terms`

## License
MIT
