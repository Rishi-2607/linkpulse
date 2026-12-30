'use client';

import { useEffect, useState } from 'react';
import AppShell from '@/components/AppShell';
import { Check, Send, SkipForward, Sparkles } from 'lucide-react';

interface JobItem {
  id: string;
  status: string;
  content: string | null;
  altText: string | null;
  cardHeadline: string | null;
  cardSubtext: string | null;
  imageUrl: string | null;
  sourceTitleSnapshot: string | null;
  sourceUrlSnapshot: string | null;
  scheduledForUtc: string;
  qualityIssues: string[];
  lastError: string | null;
}

export default function QueuePage() {
  const [jobs, setJobs] = useState<JobItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editorText, setEditorText] = useState('');
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);

  async function loadJobs(silent = false) {
    if (!silent) setLoading(true);
    try {
      const res = await fetch('/api/jobs');
      if (res.status === 401) {
        setMessage('Sign in with LinkedIn via /login to manage your approval queue.');
        setJobs([]);
        return;
      }
      if (!res.ok) {
        setMessage('Failed to load jobs.');
        return;
      }
      const data = (await res.json()) as { jobs?: JobItem[] };
      const list = data.jobs ?? [];
      setJobs(list);
      const first = list.find((j) => j.id === selectedId) ?? list[0];
      if (first) {
        setSelectedId((prev) => prev ?? first.id);
        setEditorText((prev) => (silent && prev ? prev : first.content ?? ''));
      }
    } catch {
      setMessage('Could not load jobs.');
    } finally {
      if (!silent) setLoading(false);
    }
  }

  useEffect(() => {
    void loadJobs();
  }, []);

  const hasInFlight = jobs.some((j) => j.status === 'SCHEDULED' || j.status === 'GENERATING');
  useEffect(() => {
    if (!hasInFlight) return;
    const timer = window.setInterval(() => {
      void loadJobs(true);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [hasInFlight]);

  const active = jobs.find((j) => j.id === selectedId) ?? null;

  async function generateDraftNow() {
    setMessage(null);
    const res = await fetch('/api/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string; jobId?: string };
    if (!res.ok) {
      setMessage(data.error ?? 'Failed to enqueue draft.');
      return;
    }
    setMessage('Draft queued! Auto-refreshing until generation completes...');
    await loadJobs();
  }

  async function runAction(action: 'edit' | 'approve' | 'publish_now' | 'skip') {
    if (!active) return;
    setMessage(null);
    const res = await fetch(`/api/jobs/${active.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        action === 'edit' ? { action, content: editorText } : { action },
      ),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setMessage(data.error ?? 'Action failed—please try again.');
      return;
    }
    setMessage(`Updated draft (${action}).`);
    await loadJobs();
  }

  return (
    <AppShell
      title="Approval Queue"
      subtitle="Review, edit, approve, publish immediately, or skip scheduled LinkedIn drafts."
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          {jobs.length} draft(s) in queue
        </p>
        <button
          type="button"
          onClick={generateDraftNow}
          className="inline-flex items-center gap-2 rounded-full bg-[#2563eb] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1d4ed8]"
        >
          <Sparkles className="h-4 w-4" /> Generate Draft Now
        </button>
      </div>

      {message && (
        <div className="mb-5 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-slate-800">
          {message}
        </div>
      )}

      {loading ? (
        <div className="card-elevated rounded-2xl p-8 text-sm text-slate-500">Loading queue...</div>
      ) : !active ? (
        <div className="card-elevated rounded-2xl p-10 text-center text-sm text-slate-500">
          Queue is empty. Click <strong>Generate Draft Now</strong> or pick a story inside <strong>Trends</strong>.
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-5">
          {/* Job Selector */}
          <div className="space-y-2 lg:col-span-2">
            {jobs.map((job) => (
              <button
                key={job.id}
                type="button"
                onClick={() => {
                  setSelectedId(job.id);
                  setEditorText(job.content ?? '');
                }}
                className={`w-full rounded-2xl border p-4 text-left transition ${
                  job.id === active.id
                    ? 'border-[#2563eb] bg-[#eff6ff]'
                    : 'border-slate-200 bg-white hover:border-sky-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-bold text-slate-900">
                    {job.cardHeadline ?? 'Generating draft...'}
                  </span>
                  <span className="shrink-0 rounded-full bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                    {job.status}
                  </span>
                </div>
                <p className="mt-1 font-mono text-xs text-slate-500">
                  {new Date(job.scheduledForUtc).toLocaleString()}
                </p>
              </button>
            ))}
          </div>

          {/* Editor + LinkedIn Preview */}
          <div className="card-elevated space-y-5 rounded-2xl p-6 lg:col-span-3">
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-slate-600">
                <span>Post Commentary (Plain Text)</span>
                <span className={editorText.length > 3000 ? 'text-rose-600' : 'text-slate-400'}>
                  {editorText.length} / 3000
                </span>
              </div>
              <textarea
                rows={9}
                value={editorText}
                onChange={(e) => setEditorText(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm leading-relaxed text-slate-900 outline-none focus:border-[#2563eb] focus:bg-white"
              />
            </div>

            {active.qualityIssues.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <strong>Quality guardrails:</strong> {active.qualityIssues.join(' · ')}
              </div>
            )}

            {active.imageUrl && (
              <div className="overflow-hidden rounded-2xl border border-slate-200">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={active.imageUrl}
                  alt={active.altText ?? 'Generated LinkedIn visual'}
                  className="h-auto w-full object-cover"
                />
              </div>
            )}

            <div className="flex flex-wrap gap-2.5 border-t border-slate-100 pt-4">
              {active.sourceUrlSnapshot && (
                <a
                  href={active.sourceUrlSnapshot}
                  target="_blank"
                  rel="noreferrer"
                  className="mr-auto self-center text-xs font-semibold text-[#2563eb] hover:underline"
                >
                  Source: {active.sourceTitleSnapshot ?? 'Link'} ↗
                </a>
              )}
              <button
                type="button"
                disabled={!editorText.trim()}
                onClick={() => runAction('edit')}
                className="rounded-full border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:border-[#2563eb] disabled:opacity-40"
              >
                Save Edits
              </button>
              <button
                type="button"
                disabled={!active.content}
                onClick={() => runAction('approve')}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#2563eb] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1d4ed8] disabled:opacity-40"
              >
                <Check className="h-3.5 w-3.5" /> Approve for Schedule
              </button>
              <button
                type="button"
                disabled={!active.content}
                onClick={() => runAction('publish_now')}
                className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" /> Publish Now
              </button>
              <button
                type="button"
                onClick={() => runAction('skip')}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-500 hover:text-rose-600"
              >
                <SkipForward className="h-3.5 w-3.5" /> Skip
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
