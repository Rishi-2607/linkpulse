'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import AppShell from '@/components/AppShell';
import { useToast } from '@/components/ToastProvider';
import PostComposerModal, {
  type ComposerInitialTrend,
} from '@/components/PostComposerModal';
import {
  ArrowUpRight,
  Flame,
  PenSquare,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import { TREND_CATEGORIES, getCategoryLabel } from '@/lib/trends/categories';
import type { ImageMode, PostFormat } from '@/lib/post-formats';

interface TrendItem {
  canonicalUrl: string;
  title: string;
  summary: string;
  sources: Array<{ name: string; url?: string; rawScore?: number }>;
  sourceCount: number;
  nicheTags: string[];
  matchedKeywords?: string[];
  score: number;
  publishedAt?: string;
}

function sourceBadgeStyle(name: string): string {
  const lower = name.toLowerCase();
  if (lower.includes('hacker')) return 'bg-orange-50 text-orange-700 border-orange-200';
  if (lower.includes('github')) return 'bg-slate-900 text-white border-slate-900';
  if (lower.includes('dev.to')) return 'bg-indigo-50 text-indigo-700 border-indigo-200';
  if (lower.includes('lobste')) return 'bg-rose-50 text-rose-700 border-rose-200';
  return 'bg-sky-50 text-sky-700 border-sky-200';
}

function formatRelativeTime(iso?: string): string {
  if (!iso) return 'Recent';
  const diffMs = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diffMs) || diffMs < 0) return 'Just now';
  const mins = Math.floor(diffMs / 60000);
  if (mins < 60) return `${Math.max(1, mins)}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export default function TrendsPage() {
  const toast = useToast();
  const [topics, setTopics] = useState<TrendItem[]>([]);
  const [categoryCounts, setCategoryCounts] = useState<Record<string, number>>({});
  const [sourcesAvailable, setSourcesAvailable] = useState<string[]>([]);
  const [niche, setNiche] = useState('ALL');
  const [sourceFilter, setSourceFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState<'score' | 'newest' | 'sources'>('score');
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [defaultPostFormat, setDefaultPostFormat] = useState<PostFormat>('RANDOM');
  const [defaultImageMode, setDefaultImageMode] = useState<ImageMode>('AI_IMAGE');
  const [defaultReviewMode, setDefaultReviewMode] = useState<'MANUAL' | 'AUTO'>('MANUAL');
  const [userNiches, setUserNiches] = useState<string[]>([]);

  const [composerOpen, setComposerOpen] = useState(false);
  const [composerTab, setComposerTab] = useState<'TRENDING' | 'CUSTOM'>('TRENDING');
  const [selectedTrend, setSelectedTrend] = useState<ComposerInitialTrend | null>(null);

  const [msg, setMsg] = useState<string | null>(null);
  const [queuedMode, setQueuedMode] = useState<'MANUAL' | 'AUTO' | null>(null);

  // Load user preferences for defaults
  useEffect(() => {
    fetch('/api/preferences')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { preferences?: { defaultPostFormat?: PostFormat; imageMode?: ImageMode; approvalMode?: 'MANUAL' | 'AUTO'; niches?: string[] } } | null) => {
        const p = d?.preferences;
        if (!p) return;
        if (p.defaultPostFormat) setDefaultPostFormat(p.defaultPostFormat);
        if (p.imageMode) setDefaultImageMode(p.imageMode);
        if (p.approvalMode) setDefaultReviewMode(p.approvalMode);
        if (p.niches?.length) setUserNiches(p.niches);
      })
      .catch(() => {});
  }, []);

  const fetchTrends = useCallback(
    async (opts?: { refresh?: boolean }) => {
      if (opts?.refresh) setRefreshing(true);
      else setLoading(true);
      try {
        const qs = new URLSearchParams({
          niche,
          source: sourceFilter,
          sort: sortBy,
        });
        if (query.trim()) qs.set('q', query.trim());
        if (opts?.refresh) qs.set('refresh', '1');

        const res = await fetch(`/api/trends?${qs.toString()}`);
        const data = (await res.json()) as {
          topics?: TrendItem[];
          categoryCounts?: Record<string, number>;
          sourcesAvailable?: string[];
          error?: string;
        };
        if (!res.ok) {
          const errText = data.error ?? 'Could not reach upstream trend feeds right now.';
          setMsg(errText);
          toast.error('Trend refresh failed', { message: errText });
          return;
        }
        setTopics(data.topics ?? []);
        if (data.categoryCounts) setCategoryCounts(data.categoryCounts);
        if (data.sourcesAvailable) setSourcesAvailable(data.sourcesAvailable);
        if (opts?.refresh) {
          toast.success('Trends refreshed', {
            message: `Loaded ${(data.topics ?? []).length} stories.`,
          });
        }
      } catch {
        const errText = 'Could not reach upstream trend feeds right now.';
        setMsg(errText);
        toast.error(errText);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [niche, sourceFilter, sortBy, query, toast],
  );

  useEffect(() => {
    void fetchTrends();
  }, [fetchTrends]);

  function openTrendComposer(t: TrendItem) {
    setSelectedTrend({
      title: t.title,
      summary: t.summary,
      url: t.canonicalUrl,
      sourceName: t.sources[0]?.name,
      nicheTags: t.nicheTags,
    });
    setComposerTab('TRENDING');
    setComposerOpen(true);
  }

  function openCustomComposer() {
    setSelectedTrend(null);
    setComposerTab('CUSTOM');
    setComposerOpen(true);
  }

  const featured = topics[0] ?? null;
  const gridTopics = featured ? topics.slice(1) : [];

  return (
    <AppShell
      title="Trend Explorer"
      subtitle="Pick a category for accurate multi-source filtering, or create a custom topic post with your own story and images."
    >
      {/* Top Action & Filter Surface */}
      <div className="card-elevated mb-6 space-y-4 rounded-3xl p-5 sm:p-6">
        {/* Row 1: Category Selector */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setNiche('ALL')}
              className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-bold transition ${
                niche === 'ALL'
                  ? 'border-[#2563eb] bg-[#2563eb] text-white shadow-xs'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-sky-300'
              }`}
            >
              All Topics
              {categoryCounts.ALL !== undefined && (
                <span className={`font-mono text-[11px] ${niche === 'ALL' ? 'text-sky-100' : 'text-slate-400'}`}>
                  {categoryCounts.ALL}
                </span>
              )}
            </button>
            {TREND_CATEGORIES.map((cat) => {
              const active = niche === cat.id;
              const count = categoryCounts[cat.id];
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setNiche(cat.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold transition ${
                    active
                      ? 'border-[#2563eb] bg-[#eff6ff] text-[#2563eb]'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-sky-300'
                  }`}
                >
                  {cat.label}
                  {count !== undefined && count > 0 && (
                    <span className={`font-mono text-[10px] ${active ? 'text-[#2563eb]' : 'text-slate-400'}`}>
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={openCustomComposer}
            className="inline-flex shrink-0 items-center gap-2 rounded-full bg-slate-900 px-5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#2563eb]"
          >
            <PenSquare className="h-3.5 w-3.5" /> + Custom Topic Post
          </button>
        </div>

        {/* Row 2: Search, Source, Sort & Refresh */}
        <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-slate-400" />
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') setQuery(searchInput);
              }}
              placeholder="Search topics, repos, frameworks, keywords..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-10 pr-4 text-sm outline-none transition focus:border-[#2563eb] focus:bg-white"
            />
          </div>

          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            aria-label="Filter by source"
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-[#2563eb]"
          >
            <option value="ALL">All Sources</option>
            {sourcesAvailable.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'score' | 'newest' | 'sources')}
            aria-label="Sort trends"
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-[#2563eb]"
          >
            <option value="score">Top Trending</option>
            <option value="newest">Newest First</option>
            <option value="sources">Multi-Source Verified</option>
          </select>

          <button
            type="button"
            disabled={refreshing}
            onClick={() => void fetchTrends({ refresh: true })}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:border-[#2563eb] hover:text-[#2563eb] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {msg && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-200 bg-sky-50 px-5 py-3.5 text-sm font-medium text-slate-800">
          <span>{msg}</span>
          {queuedMode === 'MANUAL' && (
            <Link href="/queue" className="font-bold text-[#2563eb] hover:underline">
              Open Approval Queue →
            </Link>
          )}
          {queuedMode === 'AUTO' && (
            <Link href="/history" className="font-bold text-emerald-700 hover:underline">
              View Posted History →
            </Link>
          )}
        </div>
      )}

      {/* Results Area */}
      {loading ? (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="card-elevated h-56 animate-pulse rounded-3xl p-6">
              <div className="h-5 w-28 rounded-full bg-slate-100" />
              <div className="mt-4 h-6 w-full rounded-lg bg-slate-100" />
              <div className="mt-2 h-6 w-3/4 rounded-lg bg-slate-100" />
              <div className="mt-4 h-4 w-full rounded bg-slate-100" />
              <div className="mt-2 h-4 w-2/3 rounded bg-slate-100" />
            </div>
          ))}
        </div>
      ) : topics.length === 0 ? (
        <div className="card-elevated rounded-3xl p-12 text-center">
          <p className="text-lg font-bold text-slate-900">No stories matched this exact filter</p>
          <p className="mt-1.5 text-sm text-slate-600">
            Try switching categories, clearing the search box, or creating a custom topic post directly.
          </p>
          <div className="mt-5 flex justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                setNiche('ALL');
                setSourceFilter('ALL');
                setSearchInput('');
                setQuery('');
              }}
              className="rounded-full border border-slate-200 bg-white px-5 py-2 text-xs font-semibold text-slate-700 hover:border-[#2563eb]"
            >
              Reset Filters
            </button>
            <button
              type="button"
              onClick={openCustomComposer}
              className="rounded-full bg-[#2563eb] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1d4ed8]"
            >
              + Create Custom Post
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Featured #1 Lead Story */}
          {featured && (
            <article className="relative overflow-hidden rounded-3xl border border-sky-200 bg-gradient-to-br from-white via-[#f5faff] to-[#e9f4ff] p-6 shadow-sm sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-800">
                    <Flame className="h-3.5 w-3.5" /> Top Pick
                  </span>
                  {featured.sources.map((s) => (
                    <span
                      key={s.name}
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${sourceBadgeStyle(s.name)}`}
                    >
                      {s.name}
                    </span>
                  ))}
                  <span className="text-xs font-medium text-slate-500">
                    {formatRelativeTime(featured.publishedAt)}
                  </span>
                </div>
                <span className="rounded-full bg-white px-3.5 py-1 font-mono text-xs font-bold text-[#2563eb] shadow-xs">
                  Score {featured.score}
                </span>
              </div>

              <div className="mt-4 grid gap-6 lg:grid-cols-[1fr_auto] lg:items-end">
                <div className="min-w-0">
                  <a
                    href={featured.canonicalUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xl font-extrabold leading-snug tracking-tight text-slate-900 transition hover:text-[#2563eb] sm:text-2xl"
                  >
                    {featured.title}
                  </a>
                  {featured.summary && (
                    <p className="mt-2.5 max-w-3xl text-sm leading-relaxed text-slate-600 sm:text-[15px]">
                      {featured.summary}
                    </p>
                  )}
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    {featured.nicheTags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full border border-sky-200 bg-white px-3 py-1 text-xs font-semibold text-[#0284c7]"
                      >
                        {getCategoryLabel(tag)}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <a
                    href={featured.canonicalUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:border-slate-400"
                  >
                    Read Source <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => openTrendComposer(featured)}
                    className="inline-flex items-center gap-2 rounded-full bg-[#2563eb] px-6 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#1d4ed8]"
                  >
                    <Sparkles className="h-3.5 w-3.5" /> Draft Post
                  </button>
                </div>
              </div>
            </article>
          )}

          {/* Responsive Wide 2/3-Column Editorial Grid */}
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {gridTopics.map((t) => (
              <article
                key={t.canonicalUrl}
                className="card-elevated group flex h-full flex-col rounded-3xl p-6 transition hover:-translate-y-0.5 hover:border-sky-300"
              >
                {/* Top Meta Row */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {t.sources.slice(0, 2).map((s) => (
                      <span
                        key={s.name}
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${sourceBadgeStyle(s.name)}`}
                      >
                        {s.name}
                      </span>
                    ))}
                    <span className="text-[11px] font-medium text-slate-400">
                      {formatRelativeTime(t.publishedAt)}
                    </span>
                  </div>
                  <span className="shrink-0 rounded-full bg-[#eff6ff] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#2563eb]">
                    {t.score}
                  </span>
                </div>

                {/* Title */}
                <a
                  href={t.canonicalUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-3.5 text-[17px] font-bold leading-snug tracking-tight text-slate-900 transition group-hover:text-[#2563eb] line-clamp-3"
                >
                  {t.title}
                </a>

                {/* Summary */}
                {t.summary && (
                  <p className="mt-2.5 text-sm leading-relaxed text-slate-600 line-clamp-3">
                    {t.summary}
                  </p>
                )}

                {/* Niche Pills */}
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {t.nicheTags.slice(0, 3).map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700"
                    >
                      {getCategoryLabel(tag)}
                    </span>
                  ))}
                  {t.sourceCount > 1 && (
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                      {t.sourceCount} sources
                    </span>
                  )}
                </div>

                {/* Action Footer pinned to bottom */}
                <div className="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 pt-4 mt-5">
                  <a
                    href={t.canonicalUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 transition hover:text-slate-900"
                  >
                    Source <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => openTrendComposer(t)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#2563eb] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#1d4ed8]"
                  >
                    <Sparkles className="h-3.5 w-3.5" /> Draft Post
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      <PostComposerModal
        open={composerOpen}
        initialTab={composerTab}
        initialTrend={selectedTrend}
        defaultPostFormat={defaultPostFormat}
        defaultImageMode={defaultImageMode}
        defaultReviewMode={defaultReviewMode}
        defaultCategories={userNiches}
        onClose={() => setComposerOpen(false)}
        onSuccess={({ reviewMode }) => {
          setQueuedMode(reviewMode);
          const message =
            reviewMode === 'AUTO'
              ? 'Post queued for generation and automatic publishing! Check Posted History shortly.'
              : 'Draft queued! Open Approval Queue to preview, edit, or tweak the image.';
          setMsg(message);
          toast.success(
            reviewMode === 'AUTO' ? 'Post queued for auto-publish' : 'Draft queued',
            {
              message:
                reviewMode === 'AUTO'
                  ? 'We will notify you when LinkedIn confirms publishing.'
                  : 'Open Approval Queue to preview, edit, or publish.',
              action:
                reviewMode === 'AUTO'
                  ? { label: 'View Posted History', href: '/history' }
                  : { label: 'Open Approval Queue', href: '/queue' },
              durationMs: 7000,
            },
          );
        }}
      />
    </AppShell>
  );
}
