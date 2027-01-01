'use client';

import { useEffect, useState } from 'react';
import AppShell from '@/components/AppShell';
import ConfirmDialog from '@/components/ConfirmDialog';
import { useToast } from '@/components/ToastProvider';
import {
  Copy,
  Download,
  ExternalLink,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { POST_FORMAT_META, type PostFormat } from '@/lib/post-formats';

interface HistoryItem {
  id: string;
  status: string;
  isDryRun: boolean;
  topicKind?: 'TRENDING' | 'CUSTOM';
  postFormatUsed?: PostFormat | null;
  cardHeadline: string | null;
  content: string | null;
  altText: string | null;
  imageUrl: string | null;
  hasStoredBlob: boolean;
  linkedinPostUrn: string | null;
  permalink: string | null;
  publishModeSnapshot: string;
  sourceTitleSnapshot: string | null;
  sourceUrlSnapshot: string | null;
  sourceNamesSnapshot: string[];
  nicheTagsSnapshot: string[];
  aiProviderUsed: string | null;
  imageModeUsed: string | null;
  lastError: string | null;
  scheduledForUtc: string;
  publishedAt: string | null;
  createdAt: string;
}

const FILTER_CHIPS = [
  { key: 'ALL', label: 'All' },
  { key: 'PUBLISHED', label: 'Published' },
  { key: 'DRY_RUN', label: 'Dry Run' },
  { key: 'AWAITING_APPROVAL', label: 'Awaiting Approval' },
  { key: 'SKIPPED', label: 'Skipped' },
  { key: 'FAILED', label: 'Failed / Timeout' },
];

function badgeClass(status: string, isDryRun: boolean): string {
  if (isDryRun) return 'bg-sky-50 text-sky-700 border-sky-200';
  if (status === 'PUBLISHED') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (status === 'AWAITING_APPROVAL' || status === 'APPROVED') {
    return 'bg-amber-50 text-amber-700 border-amber-200';
  }
  if (status === 'FAILED_PERMANENT' || status === 'AMBIGUOUS_TIMEOUT' || status === 'PAUSED_AUTH_EXPIRED') {
    return 'bg-rose-50 text-rose-700 border-rose-200';
  }
  return 'bg-slate-100 text-slate-600 border-slate-200';
}

export default function HistoryPage() {
  const toast = useToast();
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [query, setQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [pendingConfirm, setPendingConfirm] = useState<{
    type: 'delete' | 'resolve_published';
    item: HistoryItem;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  async function loadHistory(activeFilter = statusFilter, search = query) {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ status: activeFilter });
      if (search.trim()) qs.set('q', search.trim());
      const res = await fetch(`/api/history?${qs.toString()}`);
      if (res.status === 401) {
        setMsg('Sign in with LinkedIn via /login to view your full posted history.');
        setItems([]);
        return;
      }
      if (!res.ok) {
        setMsg('Failed to load posted history.');
        toast.error('Failed to load posted history.');
        return;
      }
      const data = (await res.json()) as { items?: HistoryItem[] };
      setItems(data.items ?? []);
    } catch {
      setMsg('Failed to load posted history.');
      toast.error('Network error loading posted history.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadHistory(statusFilter, query);
  }, [statusFilter]);

  async function handleAction(id: string, action: 'repost' | 'resolve_published') {
    try {
      const res = await fetch(`/api/jobs/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      if (res.ok) {
        if (action === 'repost') {
          toast.success('Cloned into Approval Queue', {
            message: 'Ready to edit and re-publish.',
            action: { label: 'Open Queue', href: '/queue' },
          });
        } else {
          toast.success('Marked post as published.');
        }
        await loadHistory();
      } else {
        toast.error('Action failed — please try again.');
      }
    } catch {
      toast.error('Network error — please try again.');
    }
  }

  async function handleDelete(id: string) {
    try {
      const res = await fetch(`/api/jobs/${id}`, { method: 'DELETE' });
      if (res.ok) {
        toast.success('Removed entry from history.');
        await loadHistory();
      } else {
        toast.error('Could not delete entry.');
      }
    } catch {
      toast.error('Network error while deleting entry.');
    }
  }

  async function confirmPendingAction() {
    if (!pendingConfirm) return;
    setConfirmBusy(true);
    try {
      if (pendingConfirm.type === 'delete') {
        await handleDelete(pendingConfirm.item.id);
      } else {
        await handleAction(pendingConfirm.item.id, 'resolve_published');
      }
    } finally {
      setConfirmBusy(false);
      setPendingConfirm(null);
    }
  }

  return (
    <AppShell
      title="Posted History"
      subtitle="Complete searchable archive of published, dry-run, skipped, and failed LinkedIn posts—with on-demand card previews even after 7-day blob cleanup."
    >
      {/* Search + Export */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void loadHistory(statusFilter, query);
            }}
            placeholder="Search headline, post text, or source..."
            className="w-full rounded-full border border-slate-200 bg-white py-2 pl-10 pr-4 text-sm outline-none focus:border-[#2563eb]"
          />
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void loadHistory(statusFilter, query)}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:border-[#2563eb]"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
          <a
            href={`/api/history?status=${encodeURIComponent(statusFilter)}&format=csv`}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#2563eb] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1d4ed8]"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </a>
        </div>
      </div>

      {/* Status Filter Chips */}
      <div className="mb-6 flex flex-wrap gap-2">
        {FILTER_CHIPS.map((chip) => (
          <button
            key={chip.key}
            type="button"
            onClick={() => setStatusFilter(chip.key)}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
              statusFilter === chip.key
                ? 'border-[#2563eb] bg-[#eff6ff] text-[#2563eb]'
                : 'border-slate-200 bg-white text-slate-600'
            }`}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {msg && (
        <div className="mb-5 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-slate-800">
          {msg}
        </div>
      )}

      {loading ? (
        <div className="card-elevated rounded-2xl p-8 text-sm text-slate-500">
          Loading posted history...
        </div>
      ) : items.length === 0 ? (
        <div className="card-elevated rounded-2xl p-10 text-center text-sm text-slate-500">
          No posts match this filter yet. Once drafts are generated or published, every entry appears here permanently.
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((item) => {
            const expanded = expandedId === item.id;
            return (
              <article key={item.id} className="card-elevated rounded-2xl p-5">
                <div className="grid gap-5 md:grid-cols-[200px_1fr]">
                  {/* Thumbnail (uses live Supabase blob or on-demand Satori re-render!) */}
                  <div className="overflow-hidden rounded-xl border border-slate-200 bg-[#0f172a]">
                    {item.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.imageUrl}
                        alt={item.altText ?? 'Post card thumbnail'}
                        className="aspect-[1200/627] h-auto w-full object-cover"
                      />
                    ) : (
                      <div className="flex aspect-[1200/627] items-center justify-center text-xs text-slate-400">
                        Text Only
                      </div>
                    )}
                  </div>

                  {/* Metadata & Content */}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-base font-bold text-slate-900">
                        {item.cardHeadline ?? item.sourceTitleSnapshot ?? 'Untitled post'}
                      </h2>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold ${badgeClass(item.status, item.isDryRun)}`}
                      >
                        {item.isDryRun ? 'DRY_RUN' : item.status}
                      </span>
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                      <span>
                        {new Date(item.publishedAt ?? item.scheduledForUtc).toLocaleString()}
                      </span>
                      {item.topicKind && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            item.topicKind === 'CUSTOM'
                              ? 'bg-violet-50 text-violet-700'
                              : 'bg-sky-50 text-sky-700'
                          }`}
                        >
                          {item.topicKind === 'CUSTOM' ? 'Custom' : 'Trending'}
                        </span>
                      )}
                      {item.postFormatUsed && (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                          {POST_FORMAT_META[item.postFormatUsed]?.shortLabel}
                        </span>
                      )}
                      <span>Mode: {item.publishModeSnapshot}</span>
                      {item.aiProviderUsed && <span>AI: {item.aiProviderUsed}</span>}
                      {item.imageModeUsed && <span>Visual: {item.imageModeUsed}</span>}
                      {!item.hasStoredBlob && item.imageUrl && (
                        <span className="text-[#0284c7]">Re-rendered preview</span>
                      )}
                    </div>

                    {item.content && (
                      <div className="mt-3">
                        <p className={`whitespace-pre-line text-sm text-slate-700 ${expanded ? '' : 'line-clamp-3'}`}>
                          {item.content}
                        </p>
                        <button
                          type="button"
                          onClick={() => setExpandedId(expanded ? null : item.id)}
                          className="mt-1 text-xs font-semibold text-[#2563eb] hover:underline"
                        >
                          {expanded ? 'Show less' : 'Expand full post'}
                        </button>
                      </div>
                    )}

                    {item.lastError && (
                      <p className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                        {item.lastError}
                      </p>
                    )}

                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                      {item.permalink && (
                        <a
                          href={item.permalink}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                        >
                          View on LinkedIn <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      {item.sourceUrlSnapshot && (
                        <a
                          href={item.sourceUrlSnapshot}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-full border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:border-[#2563eb]"
                        >
                          Source
                        </a>
                      )}
                      {item.content && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(item.content ?? '');
                              toast.success('Copied post text to clipboard.');
                            } catch {
                              toast.error('Could not copy to clipboard.');
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-[#2563eb]"
                        >
                          <Copy className="h-3 w-3" /> Copy
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleAction(item.id, 'repost')}
                        className="rounded-full border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-[#2563eb]"
                      >
                        Re-draft
                      </button>
                      {item.status === 'AMBIGUOUS_TIMEOUT' && (
                        <button
                          type="button"
                          onClick={() => setPendingConfirm({ type: 'resolve_published', item })}
                          className="rounded-full bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-600"
                        >
                          Mark Published
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label="Delete from history"
                        onClick={() => setPendingConfirm({ type: 'delete', item })}
                        className="ml-auto rounded-full border border-slate-200 p-1.5 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={pendingConfirm !== null}
        tone={pendingConfirm?.type === 'delete' ? 'danger' : 'warning'}
        title={
          pendingConfirm?.type === 'delete'
            ? 'Delete entry from history?'
            : 'Mark this post as published?'
        }
        description={
          pendingConfirm?.type === 'delete'
            ? `This will permanently remove "${pendingConfirm.item.cardHeadline ?? pendingConfirm.item.sourceTitleSnapshot ?? 'this post'}" from your Posted History archive.`
            : 'Confirm that you verified this post is already live on your LinkedIn profile before marking it published.'
        }
        confirmLabel={pendingConfirm?.type === 'delete' ? 'Delete Entry' : 'Mark Published'}
        busy={confirmBusy}
        onCancel={() => setPendingConfirm(null)}
        onConfirm={() => confirmPendingAction()}
      />
    </AppShell>
  );
}
