import Link from 'next/link';
import { ArrowRight, CalendarClock, ShieldCheck, Sparkles, TrendingUp } from 'lucide-react';

const features = [
  {
    icon: TrendingUp,
    title: 'Legal Trend Aggregation',
    description:
      'Pulls once from Hacker News, GitHub, Dev.to, Lobste.rs, and official engineering RSS feeds—zero LinkedIn scraping.',
  },
  {
    icon: Sparkles,
    title: 'Hybrid Zero-Cost Visuals',
    description:
      'Crisp 1200×627 Satori branded PNG cards by default, with optional Cloudflare Workers AI (FLUX.1 Schnell) overlays.',
  },
  {
    icon: CalendarClock,
    title: 'Auto or Manual Approval',
    description:
      'IANA timezone + DST scheduling with deterministic jitter, email approval previews, or hands-off auto-publish.',
  },
  {
    icon: ShieldCheck,
    title: '60-Day Token Watchdog',
    description:
      'AES-256-GCM encrypted OAuth tokens, automated 7d/3d/1d reconnect alerts, and atomic double-post protection.',
  },
];

export default function HomePage() {
  return (
    <main className="min-h-screen bg-[#090e11] text-white">
      <div className="mx-auto max-w-6xl px-6 py-20">
        <header className="flex items-center justify-between pb-16">
          <div className="flex items-center gap-2.5 text-xl font-bold tracking-tight">
            <span className="h-3 w-3 rounded-full bg-[#C1FF72] shadow-[0_0_12px_rgba(193,255,114,0.8)]" />
            <span>LinkPulse</span>
          </div>
          <Link
            href="/dashboard"
            className="rounded-lg border border-white/15 bg-[#111a1e] px-4 py-2 text-sm font-medium text-white transition hover:border-[#C1FF72]/60 hover:text-[#C1FF72]"
          >
            Open Dashboard
          </Link>
        </header>

        <section className="max-w-3xl space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#C1FF72]/30 bg-[#111a1e] px-3.5 py-1 text-xs font-mono text-[#C1FF72]">
            MIT Open Source · $0 Stack · No Credit Card Required
          </div>
          <h1 className="text-4xl font-extrabold leading-tight tracking-tight sm:text-6xl">
            Turn trending tech news into{' '}
            <span className="bg-gradient-to-r from-[#C1FF72] to-[#20c997] bg-clip-text text-transparent">
              scheduled LinkedIn posts
            </span>
          </h1>
          <p className="text-lg leading-relaxed text-slate-300">
            Multi-tenant, self-hostable LinkedIn publishing powered by Neon Postgres, Upstash QStash,
            Gemini Flash, Satori branded cards, and Supabase Storage.
          </p>
          <div className="flex flex-wrap gap-4 pt-2">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 rounded-xl bg-[#C1FF72] px-6 py-3.5 font-bold text-[#090e11] transition hover:bg-[#d2ff8e]"
            >
              Launch Dashboard <ArrowRight className="h-4 w-4" />
            </Link>
            <a
              href="/api/trends"
              className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#111a1e] px-6 py-3.5 font-semibold text-white transition hover:border-[#20c997]/60"
            >
              Preview Live Trends JSON
            </a>
          </div>
        </section>

        <section className="mt-20 grid gap-6 sm:grid-cols-2">
          {features.map((item) => (
            <div
              key={item.title}
              className="rounded-2xl border border-white/10 bg-[#111a1e]/80 p-6 transition hover:border-[#C1FF72]/30"
            >
              <item.icon className="mb-4 h-6 w-6 text-[#C1FF72]" />
              <h2 className="mb-2 text-lg font-bold">{item.title}</h2>
              <p className="text-sm leading-relaxed text-slate-400">{item.description}</p>
            </div>
          ))}
        </section>
      </div>
    </main>
  );
}
