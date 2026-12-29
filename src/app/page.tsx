import Link from 'next/link';
import { ArrowRight, Check, ExternalLink, History, ShieldCheck, Sparkles, TrendingUp } from 'lucide-react';
import {
  CapabilitiesCarousel,
  LandingNavbar,
  StatsStrip,
  WorkflowSlider,
} from '@/components/LandingInteractive';

const TREND_SOURCES = [
  'Hacker News',
  'GitHub Trending',
  'Dev.to',
  'Lobste.rs',
  'Next.js Blog',
  'Vercel Engineering',
  'Cloudflare Blog',
  'arXiv cs.AI',
];

const SAMPLE_POSTS = [
  {
    tag: 'Next.js',
    title: 'How incremental bundling cuts local dev rebuild times',
    excerpt:
      'A grounded takeaway sourced from official release notes—formatted cleanly as plain text with a crisp 1200×627 Satori card.',
    source: 'Vercel Blog · 92 score',
  },
  {
    tag: 'AI / ML',
    title: 'Why structured JSON outputs beat regex post-processing',
    excerpt:
      'Zod-validated draft generation prevents malformed hashtags, cliché filler phrases, and unverified claims before publish.',
    source: 'Hacker News · 88 score',
  },
  {
    tag: 'Open Source',
    title: 'Self-hosting reliable cron jobs without paying for queues',
    excerpt:
      'Batching schedules every 15 minutes keeps QStash under 106 msgs/day while delivering minute-accurate delayed publishing.',
    source: 'GitHub · 84 score',
  },
];

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#f8fafc] text-[#0f172a]">
      <LandingNavbar />

      {/* Blue-Sky Hero with 3 Fanned 3D Dashboard Cards */}
      <section className="hero-sky-bg overflow-hidden pb-20 pt-16 sm:pt-24">
        <div className="mx-auto max-w-6xl px-4 text-center sm:px-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-sky-200 bg-white/80 px-4 py-1.5 text-xs font-semibold text-[#2563eb] shadow-xs backdrop-blur">
            <Sparkles className="h-3.5 w-3.5" />
            100% Free · MIT Open Source · No Credit Card Required
          </div>

          <h1 className="mx-auto mt-6 max-w-4xl text-4xl font-extrabold leading-[1.08] tracking-tight text-slate-900 sm:text-6xl">
            Turn trending tech news into{' '}
            <span className="bg-gradient-to-r from-[#2563eb] to-[#0ea5e9] bg-clip-text text-transparent">
              scheduled LinkedIn posts
            </span>
          </h1>

          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg">
            LinkPulse aggregates legal public tech trends, crafts grounded posts with branded PNG
            visuals, tracks your complete <strong>posted history</strong>, and publishes on your schedule.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 rounded-full bg-[#2563eb] px-7 py-3.5 text-sm font-semibold text-white shadow-lg shadow-blue-500/20 transition hover:bg-[#1d4ed8]"
            >
              Launch LinkPulse <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/history"
              className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-6 py-3.5 text-sm font-semibold text-slate-800 shadow-xs transition hover:border-[#2563eb] hover:text-[#2563eb]"
            >
              <History className="h-4 w-4" /> View Posted History
            </Link>
          </div>

          {/* Fanned 3D Dashboard Cards */}
          <div className="mx-auto mt-16 grid max-w-5xl items-center gap-5 md:grid-cols-3 md:gap-0">
            {/* Left Tilted Card */}
            <div className="card-elevated rounded-2xl p-5 text-left transition duration-300 md:-mr-5 md:-rotate-6 md:hover:-rotate-2">
              <div className="flex items-center justify-between text-xs font-mono text-slate-500">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#2563eb]">
                  <TrendingUp className="h-3.5 w-3.5" /> Trend Radar
                </span>
                <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[#0284c7]">94 pts</span>
              </div>
              <p className="mt-3 text-sm font-bold text-slate-900">
                Next.js compiler speed improvements announced
              </p>
              <p className="mt-2 text-xs text-slate-500">HN · GitHub · Vercel Blog</p>
            </div>

            {/* Center Elevated Card */}
            <div className="card-elevated relative z-10 rounded-3xl border-sky-200 p-6 text-left shadow-xl shadow-sky-900/10 md:-translate-y-4">
              <div className="rounded-2xl bg-[#0f172a] p-5 text-white">
                <span className="inline-block rounded-full bg-sky-400/20 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-sky-300">
                  Satori Card · 1200×627
                </span>
                <p className="mt-3 text-base font-bold leading-snug">
                  Why structured JSON beats fragile AI post prompts
                </p>
                <p className="mt-2 text-xs text-slate-300">@linkpulse · Verified source grounded</p>
              </div>
              <div className="mt-4 flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-600">
                  <ShieldCheck className="h-3.5 w-3.5" /> Ready to approve
                </span>
                <span className="font-mono text-slate-500">09:30 IST</span>
              </div>
            </div>

            {/* Right Tilted Card */}
            <div className="card-elevated rounded-2xl p-5 text-left transition duration-300 md:-ml-5 md:rotate-6 md:hover:rotate-2">
              <div className="flex items-center justify-between text-xs font-mono text-slate-500">
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-600">
                  <History className="h-3.5 w-3.5" /> Posted History
                </span>
                <span>Live</span>
              </div>
              <ul className="mt-3 space-y-2 text-xs">
                <li className="flex justify-between text-slate-700">
                  <span>PostgreSQL tips</span>
                  <span className="font-mono text-emerald-600">Published</span>
                </li>
                <li className="flex justify-between text-slate-700">
                  <span>AI agents guide</span>
                  <span className="font-mono text-sky-600">Dry Run</span>
                </li>
                <li className="flex justify-between text-slate-700">
                  <span>Cloudflare AI</span>
                  <span className="font-mono text-emerald-600">Published</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Logo Marquee */}
      <section className="overflow-hidden border-y border-slate-200/70 bg-white py-6">
        <div className="animate-marquee items-center gap-10 px-6">
          {[...TREND_SOURCES, ...TREND_SOURCES].map((source, idx) => (
            <span
              key={`${source}-${idx}`}
              className="whitespace-nowrap text-sm font-semibold tracking-tight text-slate-400"
            >
              {source}
            </span>
          ))}
        </div>
      </section>

      <StatsStrip />
      <CapabilitiesCarousel />

      {/* Dual Comparison Cards (Free Cloud vs Self-Hosted MIT) */}
      <section id="open-source" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="mb-10 text-center">
          <span className="rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-[#2563eb]">
            Always Free Architecture
          </span>
          <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Two ways to run LinkPulse at $0
          </h2>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          <div className="card-elevated flex flex-col justify-between rounded-3xl p-8">
            <div>
              <p className="text-sm font-semibold text-[#2563eb]">Hosted Free Beta</p>
              <p className="mt-2 text-4xl font-extrabold text-slate-900">$0</p>
              <p className="mt-2 text-sm text-slate-600">
                Sign in with GitHub or Google, connect LinkedIn, and bring your own free AI key when you scale.
              </p>
              <ul className="mt-6 space-y-3 text-sm text-slate-700">
                {['No credit card required', 'Manual Approval & Auto-Publish modes', 'Complete Posted History & CSV export', '60-day LinkedIn token watchdog'].map((item) => (
                  <li key={item} className="flex items-center gap-2.5">
                    <Check className="h-4 w-4 text-[#2563eb]" /> {item}
                  </li>
                ))}
              </ul>
            </div>
            <Link
              href="/login"
              className="mt-8 inline-flex items-center justify-center rounded-full bg-[#2563eb] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#1d4ed8]"
            >
              Start Free
            </Link>
          </div>

          <div className="card-elevated flex flex-col justify-between rounded-3xl border-sky-200 bg-gradient-to-br from-[#f0f7ff] to-white p-8">
            <div>
              <p className="text-sm font-semibold text-[#0284c7]">Self-Host / Fork</p>
              <p className="mt-2 text-4xl font-extrabold text-slate-900">MIT</p>
              <p className="mt-2 text-sm text-slate-600">
                Deploy your own isolated instance on Vercel Hobby, Neon Postgres, Upstash QStash, and Supabase Storage.
              </p>
              <ul className="mt-6 space-y-3 text-sm text-slate-700">
                {['Full source code on GitHub', 'Dedicated LinkedIn Developer App quota', 'Zero shared AI rate limits', 'AES-256-GCM encrypted token storage'].map((item) => (
                  <li key={item} className="flex items-center gap-2.5">
                    <Check className="h-4 w-4 text-[#0284c7]" /> {item}
                  </li>
                ))}
              </ul>
            </div>
            <a
              href="https://github.com/Rishi-2607/linkpulse"
              target="_blank"
              rel="noreferrer"
              className="mt-8 inline-flex items-center justify-center gap-2 rounded-full border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-slate-900 transition hover:border-[#2563eb] hover:text-[#2563eb]"
            >
              View on GitHub <ExternalLink className="h-4 w-4" />
            </a>
          </div>
        </div>
      </section>

      <WorkflowSlider />

      {/* Sample Generated Posts Grid */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="mb-8 flex items-end justify-between gap-4">
          <div>
            <span className="rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-[#2563eb]">
              Sample Output
            </span>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
              Grounded posts, never AI fluff
            </h2>
          </div>
          <Link href="/trends" className="text-sm font-semibold text-[#2563eb] hover:underline">
            Explore live trends →
          </Link>
        </div>
        <div className="grid gap-5 md:grid-cols-3">
          {SAMPLE_POSTS.map((post) => (
            <article key={post.title} className="card-elevated rounded-2xl p-6">
              <span className="rounded-full bg-sky-50 px-2.5 py-1 text-xs font-semibold text-[#2563eb]">
                {post.tag}
              </span>
              <h3 className="mt-4 text-lg font-bold text-slate-900">{post.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{post.excerpt}</p>
              <p className="mt-4 font-mono text-xs text-slate-400">{post.source}</p>
            </article>
          ))}
        </div>
      </section>

      {/* Clean Footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-3">
          <div>
            <p className="text-lg font-bold text-slate-900">LinkPulse</p>
            <p className="mt-2 text-sm text-slate-600">
              Open-source LinkedIn content & visual scheduler built on strictly free, no-credit-card infrastructure.
            </p>
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-900">Product</p>
            <ul className="mt-3 space-y-2 text-sm text-slate-600">
              <li><Link href="/dashboard" className="hover:text-[#2563eb]">Dashboard</Link></li>
              <li><Link href="/queue" className="hover:text-[#2563eb]">Approval Queue</Link></li>
              <li><Link href="/history" className="hover:text-[#2563eb]">Posted History</Link></li>
              <li><Link href="/trends" className="hover:text-[#2563eb]">Trend Explorer</Link></li>
            </ul>
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-900">Compliance & Source</p>
            <ul className="mt-3 space-y-2 text-sm text-slate-600">
              <li><Link href="/privacy" className="hover:text-[#2563eb]">Privacy Policy</Link></li>
              <li><Link href="/terms" className="hover:text-[#2563eb]">Terms of Service</Link></li>
              <li>
                <a
                  href="https://github.com/Rishi-2607/linkpulse"
                  target="_blank"
                  rel="noreferrer"
                  className="hover:text-[#2563eb]"
                >
                  GitHub (MIT License)
                </a>
              </li>
            </ul>
          </div>
        </div>
      </footer>
    </div>
  );
}
