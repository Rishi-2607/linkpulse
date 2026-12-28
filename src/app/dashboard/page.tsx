import Link from 'next/link';
import { aggregateTrendingTopics } from '@/lib/trends';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const topics = await aggregateTrendingTopics().catch(() => []);

  return (
    <main className="min-h-screen bg-[#090e11] text-white">
      <div className="mx-auto max-w-6xl px-6 py-12">
        <header className="mb-10 flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-6">
          <div>
            <Link href="/" className="text-sm font-mono text-[#C1FF72]">
              ← LinkPulse
            </Link>
            <h1 className="mt-1 text-3xl font-extrabold">Dashboard</h1>
            <p className="text-sm text-slate-400">
              Live trending tech pool ready for draft generation and scheduled publishing.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <span className="rounded-full border border-[#20c997]/40 bg-[#111a1e] px-3 py-1.5 text-xs font-mono text-[#20c997]">
              Mode: Manual Approval / Auto
            </span>
            <span className="rounded-full border border-[#C1FF72]/40 bg-[#111a1e] px-3 py-1.5 text-xs font-mono text-[#C1FF72]">
              Visual: Satori Card + FLUX Hybrid
            </span>
          </div>
        </header>

        <section className="grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-white/10 bg-[#111a1e] p-5">
            <p className="text-xs uppercase tracking-wider text-slate-400">Database</p>
            <p className="mt-2 text-lg font-bold text-[#C1FF72]">Neon Postgres</p>
            <p className="text-xs text-slate-400">Serverless · Zero credit card</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#111a1e] p-5">
            <p className="text-xs uppercase tracking-wider text-slate-400">Scheduler</p>
            <p className="mt-2 text-lg font-bold text-[#20c997]">Upstash QStash</p>
            <p className="text-xs text-slate-400">1,000 msgs/day · Signed webhooks</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#111a1e] p-5">
            <p className="text-xs uppercase tracking-wider text-slate-400">Storage</p>
            <p className="mt-2 text-lg font-bold text-white">Supabase Storage</p>
            <p className="text-xs text-slate-400">1 GB free · 7-day auto cleanup</p>
          </div>
        </section>

        <section className="mt-10">
          <h2 className="mb-4 text-xl font-bold">
            Live Tech Trend Pool ({topics.length})
          </h2>
          {topics.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-[#111a1e] p-6 text-sm text-slate-400">
              No topics fetched right now (offline or upstream rate limit). Run{' '}
              <code className="text-[#C1FF72]">GET /api/trends</code> once connected to inspect live feeds.
            </div>
          ) : (
            <div className="grid gap-3">
              {topics.slice(0, 12).map((topic) => (
                <article
                  key={topic.canonicalUrl}
                  className="rounded-xl border border-white/10 bg-[#111a1e] p-4 transition hover:border-[#C1FF72]/40"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <a
                      href={topic.canonicalUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="font-semibold text-white hover:text-[#C1FF72]"
                    >
                      {topic.title}
                    </a>
                    <span className="rounded bg-[#090e11] px-2 py-0.5 text-xs font-mono text-[#C1FF72]">
                      Score {topic.score}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-400">
                    <span>{topic.sources.map((s) => s.name).join(' · ')}</span>
                    <span>•</span>
                    <span className="text-[#20c997]">{topic.nicheTags.join(', ')}</span>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
