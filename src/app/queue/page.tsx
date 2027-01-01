'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import AppShell from '@/components/AppShell';
import PostComposerModal from '@/components/PostComposerModal';
import ConfirmDialog from '@/components/ConfirmDialog';
import PublishStatusModal, { type PublishModalPhase } from '@/components/PublishStatusModal';
import { useToast } from '@/components/ToastProvider';
import {
  Check,
  ImagePlus,
  Loader2,
  PenSquare,
  RefreshCw,
  Send,
  SkipForward,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  POST_FORMAT_LIST,
  POST_FORMAT_META,
  type ImageMode,
  type PostFormat,
} from '@/lib/post-formats';
import { uploadPostImage } from '@/lib/client-image';

interface JobItem {
  id: string;
  status: string;
  topicKind?: 'TRENDING' | 'CUSTOM';
  postFormatRequested?: PostFormat;
  postFormatUsed?: PostFormat | null;
  imageModeUsed?: ImageMode | null;
  aiProviderUsed?: string | null;
  content: string | null;
  altText: string | null;
  cardHeadline: string | null;
  cardSubtext: string | null;
  imageUrl: string | null;
  hasCustomMedia?: boolean;
  sourceTitleSnapshot: string | null;
  sourceUrlSnapshot: string | null;
  scheduledForUtc: string;
  publishedAt?: string | null;
  isDryRun?: boolean;
  permalink?: string | null;
  updatedAt?: string;
  qualityIssues: string[];
  lastError: string | null;
}

interface PublishModalState {
  open: boolean;
  jobId: string | null;
  headline: string;
  imageModeLabel: string | null;
  characterCount: number;
  phase: PublishModalPhase;
  permalink: string | null;
  publishedAt: string | null;
  errorMessage: string | null;
  slowNotice: boolean;
}

const INITIAL_PUBLISH_MODAL: PublishModalState = {
  open: false,
  jobId: null,
  headline: '',
  imageModeLabel: null,
  characterCount: 0,
  phase: 'confirm',
  permalink: null,
  publishedAt: null,
  errorMessage: null,
  slowNotice: false,
};

export default function QueuePage() {
  const toast = useToast();
  const [jobs, setJobs] = useState<JobItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editorText, setEditorText] = useState('');
  const [headlineText, setHeadlineText] = useState('');
  const [subtextText, setSubtextText] = useState('');
  const [altText, setAltText] = useState('');
  const [regenFormat, setRegenFormat] = useState<PostFormat>('RANDOM');
  const [regenImageMode, setRegenImageMode] = useState<'AI_IMAGE' | 'HYBRID' | 'CARD'>('AI_IMAGE');
  const [isDirty, setIsDirty] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [publishModal, setPublishModal] = useState<PublishModalState>(INITIAL_PUBLISH_MODAL);
  const [confirmState, setConfirmState] = useState<'skip' | 'text_only' | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const publishPollRef = useRef<number | null>(null);
  const bgPublishJobRef = useRef<{ id: string; headline: string } | null>(null);

  function stopPublishPoll() {
    if (publishPollRef.current !== null) {
      window.clearInterval(publishPollRef.current);
      publishPollRef.current = null;
    }
  }

  useEffect(() => {
    return () => stopPublishPoll();
  }, []);

  function syncEditor(job: JobItem) {
    setEditorText(job.content ?? '');
    setHeadlineText(job.cardHeadline ?? '');
    setSubtextText(job.cardSubtext ?? '');
    setAltText(job.altText ?? '');
    if (job.postFormatUsed) setRegenFormat(job.postFormatUsed);
    setIsDirty(false);
  }

  const loadJobs = useCallback(async (silent = false, forceSelectId?: string) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch('/api/jobs');
      if (res.status === 401) {
        setMessage('Sign in with LinkedIn via /login to manage your approval queue.');
        setJobs([]);
        return;
      }
      if (!res.ok) {
        if (!silent) {
          setMessage('Failed to load jobs.');
          toast.error('Failed to load approval queue.');
        }
        return;
      }
      const data = (await res.json()) as { jobs?: JobItem[] };
      const list = data.jobs ?? [];
      setJobs(list);
      const targetId = forceSelectId ?? selectedId;
      const first = list.find((j) => j.id === targetId) ?? list[0];
      if (first) {
        const switchedJob = first.id !== selectedId || Boolean(forceSelectId);
        // Always sync freshly generated content when switching jobs OR when user has no unsaved edits
        if (!silent || switchedJob || !isDirty) {
          setSelectedId(first.id);
          syncEditor(first);
        }
      }
    } catch {
      if (!silent) {
        setMessage('Could not load jobs.');
        toast.error('Network error loading approval queue.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [selectedId, isDirty, toast]);

  useEffect(() => {
    void loadJobs();
  }, []);

  const hasInFlight = jobs.some(
    (j) => j.status === 'SCHEDULED' || j.status === 'GENERATING' || j.status === 'PUBLISHING',
  );
  useEffect(() => {
    if (!hasInFlight) return;
    const timer = window.setInterval(() => {
      void loadJobs(true);
    }, 1500);
    return () => window.clearInterval(timer);
  }, [hasInFlight, loadJobs]);

  const active = jobs.find((j) => j.id === selectedId) ?? null;

  function openPublishModal() {
    if (!active) return;
    setPublishModal({
      open: true,
      jobId: active.id,
      headline: active.cardHeadline ?? active.sourceTitleSnapshot ?? 'LinkedIn post',
      imageModeLabel: active.imageModeUsed ? active.imageModeUsed.replace('_', ' ') : 'CARD',
      characterCount: (isDirty ? editorText : active.content ?? '').length,
      phase: 'confirm',
      permalink: null,
      publishedAt: null,
      errorMessage: null,
      slowNotice: false,
    });
  }

  function startPublishPolling(jobId: string, headline: string) {
    stopPublishPoll();
    const startedAt = Date.now();
    let inFlightCheck = false;

    const pollOnce = async () => {
      if (inFlightCheck) return;
      inFlightCheck = true;
      try {
        const res = await fetch(`/api/jobs/${jobId}`);
        if (!res.ok) return;
        const data = (await res.json()) as { job?: JobItem };
        const job = data.job;
        if (!job) return;

        const isBackground = bgPublishJobRef.current?.id === jobId;

        if (job.status === 'PUBLISHED') {
          stopPublishPoll();
          bgPublishJobRef.current = null;
          void loadJobs(true, jobId);

          if (isBackground) {
            if (job.isDryRun) {
              toast.info('Dry-run publish complete', {
                message: headline,
                action: { label: 'View Posted History', href: '/history' },
                durationMs: 7000,
              });
            } else {
              toast.success('Post published successfully!', {
                message: headline,
                action: job.permalink
                  ? { label: 'View on LinkedIn', href: job.permalink, external: true }
                  : { label: 'View Posted History', href: '/history' },
                durationMs: 9000,
              });
            }
          } else {
            setPublishModal((prev) => ({
              ...prev,
              open: true,
              phase: job.isDryRun ? 'dry_run' : 'success',
              permalink: job.permalink ?? null,
              publishedAt: job.publishedAt ?? new Date().toISOString(),
              errorMessage: null,
              slowNotice: false,
            }));
          }
          return;
        }

        if (job.status === 'PAUSED_AUTH_EXPIRED') {
          stopPublishPoll();
          bgPublishJobRef.current = null;
          void loadJobs(true, jobId);
          const errMsg = job.lastError ?? 'Your LinkedIn token expired or was revoked.';
          if (isBackground) {
            toast.warning('LinkedIn connection expired', {
              message: errMsg,
              action: { label: 'Reconnect LinkedIn', href: '/login?linkedin=1&next=/queue' },
            });
          } else {
            setPublishModal((prev) => ({
              ...prev,
              open: true,
              phase: 'auth_expired',
              errorMessage: errMsg,
              slowNotice: false,
            }));
          }
          return;
        }

        if (job.status === 'AMBIGUOUS_TIMEOUT') {
          stopPublishPoll();
          bgPublishJobRef.current = null;
          void loadJobs(true, jobId);
          const errMsg =
            job.lastError ??
            'LinkedIn timed out after receiving the request. Check your profile before retrying.';
          if (isBackground) {
            toast.warning('Publish verification needed', {
              message: errMsg,
              action: { label: 'Check Posted History', href: '/history' },
            });
          } else {
            setPublishModal((prev) => ({
              ...prev,
              open: true,
              phase: 'ambiguous_timeout',
              errorMessage: errMsg,
              slowNotice: false,
            }));
          }
          return;
        }

        if (job.status === 'FAILED_PERMANENT' || job.status === 'SKIPPED') {
          stopPublishPoll();
          bgPublishJobRef.current = null;
          void loadJobs(true, jobId);
          const errMsg = job.lastError ?? 'Publishing failed. Please review and try again.';
          if (isBackground) {
            toast.error('Post publish failed', {
              message: errMsg,
              action: { label: 'View Posted History', href: '/history' },
            });
          } else {
            setPublishModal((prev) => ({
              ...prev,
              open: true,
              phase: 'error',
              errorMessage: errMsg,
              slowNotice: false,
            }));
          }
          return;
        }

        // Still APPROVED / PUBLISHING
        const elapsedMs = Date.now() - startedAt;
        if (!isBackground && elapsedMs >= 15000) {
          setPublishModal((prev) => (prev.phase === 'publishing' ? { ...prev, slowNotice: true } : prev));
        }
        if (elapsedMs >= 120000) {
          stopPublishPoll();
          bgPublishJobRef.current = null;
          if (!isBackground) {
            setPublishModal((prev) => ({
              ...prev,
              phase: 'ambiguous_timeout',
              errorMessage:
                'Still waiting for LinkedIn confirmation. Check Posted History in a moment before retrying.',
              slowNotice: false,
            }));
          }
        }
      } catch {
        // Keep polling through transient network glitches
      } finally {
        inFlightCheck = false;
      }
    };

    void pollOnce();
    publishPollRef.current = window.setInterval(() => {
      void pollOnce();
    }, 1200);
  }

  async function executePublishNow(saveFirst: boolean) {
    const jobId = publishModal.jobId ?? active?.id;
    if (!jobId) return;

    const headline = publishModal.headline;
    bgPublishJobRef.current = null;
    setPublishModal((prev) => ({
      ...prev,
      phase: 'publishing',
      errorMessage: null,
      slowNotice: false,
    }));
    setBusyAction('publish_now');

    try {
      if (saveFirst && active && active.id === jobId) {
        const editRes = await fetch(`/api/jobs/${jobId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'edit',
            content: editorText,
            cardHeadline: headlineText || undefined,
            cardSubtext: subtextText || undefined,
            altText: altText || undefined,
          }),
        });
        if (!editRes.ok) {
          const editData = (await editRes.json().catch(() => ({}))) as { error?: string };
          setPublishModal((prev) => ({
            ...prev,
            phase: 'error',
            errorMessage: editData.error ?? 'Could not save your edits before publishing.',
          }));
          return;
        }
        setIsDirty(false);
      }

      const res = await fetch(`/api/jobs/${jobId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'publish_now' }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setPublishModal((prev) => ({
          ...prev,
          phase: 'error',
          errorMessage: data.error ?? 'Could not queue this post for LinkedIn publishing.',
        }));
        return;
      }

      void loadJobs(true, jobId);
      startPublishPolling(jobId, headline);
    } catch {
      setPublishModal((prev) => ({
        ...prev,
        phase: 'error',
        errorMessage: 'Network error while dispatching post to LinkedIn.',
      }));
    } finally {
      setBusyAction(null);
    }
  }

  async function runAction(
    action:
      | 'edit'
      | 'approve'
      | 'skip'
      | 'regenerate_image'
      | 'regenerate_draft'
      | 'remove_media'
      | 'set_image_mode',
    extra?: Record<string, unknown>,
  ) {
    if (!active) return;
    setMessage(null);
    setBusyAction(action);
    try {
      const payload =
        action === 'edit'
          ? {
              action,
              content: editorText,
              cardHeadline: headlineText || undefined,
              cardSubtext: subtextText || undefined,
              altText: altText || undefined,
            }
          : action === 'regenerate_image'
            ? {
                action,
                imageMode: regenImageMode,
                content: editorText || undefined,
              }
            : action === 'regenerate_draft'
              ? {
                  action,
                  postFormat: regenFormat,
                }
              : { action, ...extra };

      const res = await fetch(`/api/jobs/${active.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; imageSource?: string };
      if (!res.ok) {
        const errText = data.error ?? 'Action failed — please try again.';
        toast.error('Action failed', { message: errText });
        return;
      }

      const successLabels: Record<string, { title: string; message?: string; action?: { label: string; href: string } }> = {
        edit: { title: 'Edits saved' },
        approve: {
          title: 'Approved for scheduled publishing',
          message: `Scheduled for ${new Date(active.scheduledForUtc).toLocaleString()}.`,
          action: { label: 'View Schedule', href: '/schedule' },
        },
        skip: { title: 'Draft skipped' },
        regenerate_image: {
          title: 'Visual regenerated',
          message: `Built from your current post (${data.imageSource ?? regenImageMode}).`,
        },
        regenerate_draft: {
          title: 'Re-drafting post...',
          message: `Generating in ${POST_FORMAT_META[regenFormat].label} format.`,
        },
        remove_media: { title: 'Removed uploaded image' },
        set_image_mode: {
          title: extra?.imageMode === 'TEXT_ONLY' ? 'Switched to text-only post' : 'Updated visual mode',
        },
      };
      const meta = successLabels[action] ?? { title: `Updated draft (${action}).` };
      toast.success(meta.title, { message: meta.message, action: meta.action });
      await loadJobs(false, active.id);
    } catch {
      toast.error('Network error — please try again.');
    } finally {
      setBusyAction(null);
      setConfirmState(null);
    }
  }

  async function handleSwapUpload(file: File | undefined) {
    if (!active || !file) return;
    setBusyAction('upload');
    setMessage(null);
    try {
      const uploaded = await uploadPostImage(file);
      const res = await fetch(`/api/jobs/${active.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'attach_media', mediaId: uploaded.mediaId }),
      });
      if (!res.ok) {
        toast.error('Could not attach uploaded image to draft.');
        return;
      }
      toast.success('Custom image attached to this draft!');
      await loadJobs(false, active.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setBusyAction(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function generateQuickDraft() {
    setMessage(null);
    setBusyAction('quick_draft');
    try {
      const res = await fetch('/api/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; jobId?: string };
      if (!res.ok) {
        toast.error(data.error ?? 'Failed to enqueue draft.');
        return;
      }
      toast.info('Draft queued from top trend', { message: 'Auto-refreshing as soon as it is ready.' });
      await loadJobs(false, data.jobId);
    } catch {
      toast.error('Network error queueing draft.');
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <AppShell
      title="Approval Queue"
      subtitle="Preview, edit commentary, swap or regenerate images from your content, switch post formats, and approve or publish."
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-medium text-slate-600">
          {jobs.length} post(s) in queue
        </p>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => setComposerOpen(true)}
            className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-800 shadow-xs transition hover:border-[#2563eb] hover:text-[#2563eb]"
          >
            <PenSquare className="h-3.5 w-3.5" /> + Custom Topic Post
          </button>
          <button
            type="button"
            disabled={busyAction === 'quick_draft'}
            onClick={() => void generateQuickDraft()}
            className="inline-flex items-center gap-2 rounded-full bg-[#2563eb] px-5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#1d4ed8] disabled:opacity-60"
          >
            {busyAction === 'quick_draft' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            Quick Draft from Trend
          </button>
        </div>
      </div>

      {message && (
        <div className="mb-5 rounded-2xl border border-sky-200 bg-sky-50 px-5 py-3 text-sm font-medium text-slate-800">
          {message}
        </div>
      )}

      {loading ? (
        <div className="card-elevated rounded-3xl p-8 text-sm text-slate-500">Loading queue...</div>
      ) : !active ? (
        <div className="card-elevated rounded-3xl p-12 text-center text-sm text-slate-500">
          Queue is empty. Click <strong>+ Custom Topic Post</strong>, <strong>Quick Draft from Trend</strong>, or pick a story in <strong>Trend Explorer</strong>.
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Job Selector */}
          <div className="space-y-2.5 lg:col-span-4">
            {jobs.map((job) => {
              const isSelected = job.id === active.id;
              const fmtLabel = job.postFormatUsed
                ? POST_FORMAT_META[job.postFormatUsed]?.shortLabel
                : null;
              return (
                <button
                  key={job.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(job.id);
                    syncEditor(job);
                  }}
                  className={`w-full rounded-2xl border p-4 text-left transition ${
                    isSelected
                      ? 'border-[#2563eb] bg-[#eff6ff] shadow-xs'
                      : 'border-slate-200 bg-white hover:border-sky-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-bold leading-snug text-slate-900 line-clamp-2">
                      {job.cardHeadline ?? job.sourceTitleSnapshot ?? 'Generating draft...'}
                    </span>
                    <span className="shrink-0 rounded-full bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-slate-600">
                      {job.status}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px] font-semibold">
                    <span
                      className={`rounded-full px-2 py-0.5 ${
                        job.topicKind === 'CUSTOM'
                          ? 'bg-violet-100 text-violet-700'
                          : 'bg-sky-100 text-sky-700'
                      }`}
                    >
                      {job.topicKind === 'CUSTOM' ? 'Custom' : 'Trending'}
                    </span>
                    {fmtLabel && (
                      <span className="rounded-full bg-white px-2 py-0.5 text-slate-600">
                        {fmtLabel}
                      </span>
                    )}
                    {job.imageModeUsed && (
                      <span className="rounded-full bg-white px-2 py-0.5 text-slate-500">
                        {job.imageModeUsed.replace('_', ' ')}
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 font-mono text-[11px] text-slate-400">
                    {new Date(job.scheduledForUtc).toLocaleString()}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Editor + Visual Controls */}
          <div className="card-elevated space-y-5 rounded-3xl p-6 lg:col-span-8">
            {/* Top Status Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                <span
                  className={`rounded-full px-2.5 py-1 ${
                    active.topicKind === 'CUSTOM'
                      ? 'bg-violet-100 text-violet-700'
                      : 'bg-sky-100 text-sky-700'
                  }`}
                >
                  {active.topicKind === 'CUSTOM' ? 'Custom Topic' : 'Trending Topic'}
                </span>
                {active.postFormatUsed && (
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">
                    Format: {POST_FORMAT_META[active.postFormatUsed]?.label}
                  </span>
                )}
                {active.aiProviderUsed && (
                  <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-700">
                    AI: {active.aiProviderUsed}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={regenFormat}
                  onChange={(e) => setRegenFormat(e.target.value as PostFormat)}
                  aria-label="Select format to re-draft"
                  className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
                >
                  {POST_FORMAT_LIST.map((fmt) => (
                    <option key={fmt.key} value={fmt.key}>
                      {fmt.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void runAction('regenerate_draft')}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#2563eb] hover:text-[#2563eb] disabled:opacity-50"
                >
                  {busyAction === 'regenerate_draft' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  Re-draft
                </button>
              </div>
            </div>

            {/* Post Text Editor */}
            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-600">
                <span>Post Commentary (Plain Text)</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void runAction('regenerate_draft')}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#eff6ff] px-3 py-1 text-[11px] font-bold text-[#2563eb] transition hover:bg-[#dbeafe] disabled:opacity-50"
                  >
                    {busyAction === 'regenerate_draft' ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3 w-3" />
                    )}
                    Regenerate Content
                  </button>
                  <span className={editorText.length > 3000 ? 'text-rose-600' : 'text-slate-400'}>
                    {editorText.length} / 3000
                  </span>
                </div>
              </div>
              <textarea
                rows={10}
                value={editorText}
                placeholder={
                  active.status === 'SCHEDULED' || active.status === 'GENERATING'
                    ? 'Generating LinkedIn post content...'
                    : 'No content yet — click Regenerate Content above or type your own post.'
                }
                onChange={(e) => {
                  setEditorText(e.target.value);
                  setIsDirty(true);
                }}
                className="w-full rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-sm leading-relaxed text-slate-900 outline-none focus:border-[#2563eb] focus:bg-white"
              />
            </div>

            {active.qualityIssues.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <strong>Guardrail notes:</strong> {active.qualityIssues.join(' · ')}
              </div>
            )}

            {/* Visual Preview & Controls */}
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Post Visual ({active.imageModeUsed ?? 'CARD'})
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => void handleSwapUpload(e.target.files?.[0])}
                  />
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#2563eb]"
                  >
                    <ImagePlus className="h-3.5 w-3.5" /> Upload / Replace
                  </button>
                  <select
                    value={regenImageMode}
                    onChange={(e) =>
                      setRegenImageMode(e.target.value as 'AI_IMAGE' | 'HYBRID' | 'CARD')
                    }
                    aria-label="Visual generation mode"
                    className="rounded-full border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700"
                  >
                    <option value="AI_IMAGE">Clean Visual (No Text)</option>
                    <option value="HYBRID">Visual + Text Overlay</option>
                    <option value="CARD">Branded Text Card</option>
                  </select>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void runAction('regenerate_image')}
                    className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#2563eb] disabled:opacity-50"
                  >
                    {busyAction === 'regenerate_image' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    Regen Image
                  </button>
                  {active.imageUrl && (
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => setConfirmState('text_only')}
                      className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Text Only
                    </button>
                  )}
                </div>
              </div>

              {active.imageUrl ? (
                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-900">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`${active.imageUrl}${active.imageUrl.includes('?') ? '&' : '?'}v=${encodeURIComponent(active.updatedAt ?? active.cardHeadline ?? '')}`}
                    alt={altText || active.altText || 'Generated LinkedIn visual'}
                    className="h-auto w-full object-cover"
                  />
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-8 text-center text-xs text-slate-500">
                  Text-only post — no image will be attached. Upload an image or click <strong>Regen Image</strong> to add one.
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  value={headlineText}
                  onChange={(e) => {
                    setHeadlineText(e.target.value);
                    setIsDirty(true);
                  }}
                  placeholder="Card headline"
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-[#2563eb]"
                />
                <input
                  value={altText}
                  onChange={(e) => {
                    setAltText(e.target.value);
                    setIsDirty(true);
                  }}
                  placeholder="Accessible alt text"
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-[#2563eb]"
                />
              </div>
            </div>

            {/* Bottom Action Bar */}
            <div className="flex flex-wrap items-center gap-2.5 border-t border-slate-100 pt-4">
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
                disabled={!editorText.trim() || busyAction !== null}
                onClick={() => void runAction('edit')}
                className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:border-[#2563eb] disabled:opacity-40"
              >
                Save Edits
              </button>
              <button
                type="button"
                disabled={!active.content || busyAction !== null}
                onClick={() => void runAction('approve')}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#2563eb] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1d4ed8] disabled:opacity-40"
              >
                <Check className="h-3.5 w-3.5" /> Approve for Schedule
              </button>
              <button
                type="button"
                disabled={!active.content || busyAction !== null}
                onClick={openPublishModal}
                className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" /> Publish Now
              </button>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => setConfirmState('skip')}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-500 hover:text-rose-600"
              >
                <SkipForward className="h-3.5 w-3.5" /> Skip
              </button>
            </div>
          </div>
        </div>
      )}

      <PostComposerModal
        open={composerOpen}
        initialTab="CUSTOM"
        onClose={() => setComposerOpen(false)}
        onSuccess={({ jobId, reviewMode }) => {
          toast.success(
            reviewMode === 'AUTO'
              ? 'Custom post queued for generation & auto-publish'
              : 'Custom draft queued',
            {
              message:
                reviewMode === 'AUTO'
                  ? 'We will notify you when it finishes publishing.'
                  : 'Auto-refreshing queue as soon as your draft is ready.',
            },
          );
          void loadJobs(false, jobId);
        }}
      />

      <PublishStatusModal
        open={publishModal.open}
        phase={publishModal.phase}
        headline={publishModal.headline}
        imageModeLabel={publishModal.imageModeLabel}
        characterCount={publishModal.characterCount}
        isDirty={isDirty}
        permalink={publishModal.permalink}
        publishedAt={publishModal.publishedAt}
        errorMessage={publishModal.errorMessage}
        slowNotice={publishModal.slowNotice}
        onConfirmPublish={(saveFirst) => void executePublishNow(saveFirst)}
        onContinueInBackground={() => {
          if (publishModal.jobId) {
            bgPublishJobRef.current = {
              id: publishModal.jobId,
              headline: publishModal.headline,
            };
          }
          setPublishModal((prev) => ({ ...prev, open: false }));
          toast.info('Publishing in background', {
            message: 'You will get a notification as soon as LinkedIn confirms.',
          });
        }}
        onRetry={() => {
          setPublishModal((prev) => ({ ...prev, phase: 'confirm', errorMessage: null }));
        }}
        onClose={() => {
          if (publishModal.phase !== 'publishing') {
            stopPublishPoll();
            setPublishModal(INITIAL_PUBLISH_MODAL);
          }
        }}
      />

      <ConfirmDialog
        open={confirmState === 'skip'}
        tone="warning"
        title="Skip this draft?"
        description="This post will be marked as skipped and will not be published. You can still find and re-draft it later in Posted History."
        confirmLabel="Skip Draft"
        busy={busyAction === 'skip'}
        onCancel={() => setConfirmState(null)}
        onConfirm={() => runAction('skip')}
      />

      <ConfirmDialog
        open={confirmState === 'text_only'}
        tone="danger"
        title="Switch to text-only post?"
        description="This will remove the attached image from this draft and publish commentary only. You can upload or regenerate a visual again afterward."
        confirmLabel="Remove Image"
        busy={busyAction === 'set_image_mode'}
        onCancel={() => setConfirmState(null)}
        onConfirm={() => runAction('set_image_mode', { imageMode: 'TEXT_ONLY' })}
      />
    </AppShell>
  );
}
