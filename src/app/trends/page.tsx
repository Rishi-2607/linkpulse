'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import AppShell from '@/components/AppShell';
import { ExternalLink, Link2, Sparkles } from 'lucide-react';

interface TrendItem {
  canonicalUrl: string;
  title: string;
  summary: string;
  sources: Array<{ name: string }>;
  nicheTags: string[];
  score: number;
}

export default function TrendsPage() {
  const [topics, setTopics] = useState<TrendItem[]>([]);
  const [niche, setNiche] = useState('ALL');
  const [customUrl, setCustomUrl] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [queuedOk, setQueuedOk] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/trends')
      .then((r) => r.json())
      .then((d: { topics?: TrendItem[] }) => setTopics(d.topics ?? []))
      .catch(() => setMsg('Could not reach upstream trend feeds right now.'))
      .finally(() => setLoading(false));
  }, []);

  const filtered =
    niche === 'ALL' ? topics : topics.filter((t) => t.nicheTags.includes(niche));

  async function draftFromCustom(title: string, url: string, summary = '') {
    setMsg(null);
    setQueuedOk(false);
    const res = await fetch('/api/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ customTopic: { title, url, summary } }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (res.status === 401) {
      setMsg('Sign in with LinkedIn via /login to draft posts from trending topics.');
    } else if (!res.ok) {
      setMsg(data.error ?? 'Failed to enqueue draft.');
    } else {
      setQueuedOk(true);
      setMsg('Draft queued! Open Approval Queue to review it shortly.');
      setCustomTitle('');
      setCustomUrl('');
    }
  }

  const niches = ['ALL', 'nextjs', 'react', 'ai-ml', 'web-dev', 'backend', 'devops', 'open-source', 'security'];

  return (
    <AppShell
      title="Trend Explorer"
      subtitle="Legal, multi-source public tech trends scored by velocity, recency, and cross-source momentum."
    >
      {/* Custom Topic Input */}
      <div className="card-elevated mb-6 rounded-2xl p-5">
        <p className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Link2 className="h-4 w-4 text-[#2563eb]" /> Paste a custom article URL or LinkedIn topic
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <input
            placeholder="Short topic headline"
            value={customTitle}
            onChange={(e) => setCustomTitle(e.target.value)}
            className="rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-[#2563eb]"
          />
          <input
            placeholder="https://example.com/article"
            value={customUrl}
            onChange={(e) => setCustomUrl(e.target.value)}
            className="rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-[#2563eb]"
          />
          <button
            type="button"
            disabled={!customTitle.trim() || !customUrl.trim()}
            onClick={() => draftFromCustom(customTitle.trim(), customUrl.trim())}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-[#2563eb] px-5 py-2 text-sm font-semibold text-white hover:bg-[#1d4ed8] disabled:opacity-40"
          >
            <Sparkles className="h-4 w-4" /> Draft Post
          </button>
        </div>
      </div>

      {msg && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-slate-800">
          <span>{msg}</span>
          {queuedOk && (
            <Link href="/queue" className="font-semibold text-[#2563eb] hover:underline">
              Open Approval Queue →
            </Link>
          )}
        </div>
      )}

      {/* Niche Filters */}
      <div className="mb-5 flex flex-wrap gap-2">
        {niches.map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => setNiche(n)}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
              niche === n
                ? 'border-[#2563eb] bg-[#eff6ff] text-[#2563eb]'
                : 'border-slate-200 bg-white text-slate-600'
            }`}
          >
            {n}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="card-elevated rounded-2xl p-8 text-sm text-slate-500">Fetching live tech trends...</div>
      ) : filtered.length === 0 ? (
        <div className="card-elevated rounded-2xl p-8 text-center text-sm text-slate-500">
          No trends matched this niche filter right now.
        </div>
      ) : (
        <div className="grid gap-4">
          {filtered.map((t) => (
            <article key={t.canonicalUrl} className="card-elevated rounded-2xl p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <a
                    href={t.canonicalUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-base font-bold text-slate-900 hover:text-[#2563eb]"
                  >
                    {t.title} <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  </a>
                  {t.summary && (
                    <p className="mt-1.5 text-sm text-slate-600">{t.summary}</p>
                  )}
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono font-semibold text-[#2563eb]">Score {t.score}</span>
                    <span>•</span>
                    <span>{t.sources.map((s) => s.name).join(' · ')}</span>
                    <span>•</span>
                    {t.nicheTags.map((tag) => (
                      <span key={tag} className="rounded-full bg-sky-50 px-2 py-0.5 text-[#0284c7]">
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => draftFromCustom(t.title, t.canonicalUrl, t.summary)}
                  className="shrink-0 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-800 transition hover:border-[#2563eb] hover:text-[#2563eb]"
                >
                  Draft Post
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </AppShell>
  );
}
