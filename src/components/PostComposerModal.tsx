'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ImagePlus,
  Loader2,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  IMAGE_MODE_LIST,
  POST_FORMAT_LIST,
  type ImageMode,
  type PostFormat,
} from '@/lib/post-formats';
import { TREND_CATEGORIES } from '@/lib/trends/categories';
import { uploadPostImage } from '@/lib/client-image';

export interface ComposerInitialTrend {
  title: string;
  summary: string;
  url: string;
  sourceName?: string;
  nicheTags?: string[];
}

export interface PostComposerModalProps {
  open: boolean;
  initialTab: 'TRENDING' | 'CUSTOM';
  initialTrend?: ComposerInitialTrend | null;
  defaultPostFormat?: PostFormat;
  defaultImageMode?: ImageMode;
  defaultReviewMode?: 'MANUAL' | 'AUTO';
  defaultCategories?: string[];
  onClose: () => void;
  onSuccess: (result: { jobId: string; reviewMode: 'MANUAL' | 'AUTO' }) => void;
}

const EMPTY_CATEGORIES: string[] = [];

export default function PostComposerModal({
  open,
  initialTab,
  initialTrend,
  defaultPostFormat = 'RANDOM',
  defaultImageMode = 'AI_IMAGE',
  defaultReviewMode = 'MANUAL',
  defaultCategories = EMPTY_CATEGORIES,
  onClose,
  onSuccess,
}: PostComposerModalProps) {
  const [tab, setTab] = useState<'TRENDING' | 'CUSTOM'>(initialTab);
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [notes, setNotes] = useState('');
  const [url, setUrl] = useState('');
  const [categories, setCategories] = useState<string[]>([]);
  const [postFormat, setPostFormat] = useState<PostFormat>(defaultPostFormat);
  const [imageMode, setImageMode] = useState<ImageMode>(defaultImageMode);
  const [reviewMode, setReviewMode] = useState<'MANUAL' | 'AUTO'>(defaultReviewMode);

  const [mediaId, setMediaId] = useState<string | null>(null);
  const [mediaPreviewUrl, setMediaPreviewUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) return;

    setError(null);
    setTab(initialTrend ? 'TRENDING' : initialTab);
    setPostFormat(defaultPostFormat);
    setImageMode(defaultImageMode);
    setReviewMode(defaultReviewMode);
    setMediaId(null);
    setMediaPreviewUrl(null);

    if (initialTrend) {
      setTitle(initialTrend.title);
      setSummary(initialTrend.summary);
      setNotes('');
      setUrl(initialTrend.url);
      setCategories(initialTrend.nicheTags?.filter((t) => t !== 'tech') ?? []);
    } else {
      setTitle('');
      setSummary('');
      setNotes('');
      setUrl('');
      setCategories(defaultCategories);
    }
  }, [open, initialTab, initialTrend, defaultPostFormat, defaultImageMode, defaultReviewMode, defaultCategories]);

  if (!open) return null;

  function toggleCategory(id: string) {
    setCategories((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 4 ? [...prev, id] : prev,
    );
  }

  async function handleFileSelect(file: File | undefined) {
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const uploaded = await uploadPostImage(file);
      setMediaId(uploaded.mediaId);
      setMediaPreviewUrl(uploaded.url);
      setImageMode('CUSTOM_UPLOAD');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function handleSubmit() {
    setError(null);
    if (!title.trim() || title.trim().length < 3) {
      setError('Please enter a topic title (at least 3 characters).');
      return;
    }
    if (tab === 'CUSTOM' && imageMode === 'CUSTOM_UPLOAD' && !mediaId) {
      setError('Upload an image or switch to another visual option.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topicKind: tab,
          postFormat,
          imageMode,
          mediaId: imageMode === 'CUSTOM_UPLOAD' ? mediaId : null,
          reviewMode,
          categories,
          customTopic: {
            title: title.trim(),
            summary: summary.trim(),
            notes: notes.trim() || undefined,
            url: url.trim() || undefined,
            categories,
            sourceName: tab === 'TRENDING' ? initialTrend?.sourceName ?? 'Trending' : undefined,
          },
        }),
      });

      const data = (await res.json().catch(() => ({}))) as { jobId?: string; error?: unknown };
      if (res.status === 401) {
        setError('Sign in with LinkedIn via /login first to generate posts.');
        return;
      }
      if (!res.ok || !data.jobId) {
        setError(typeof data.error === 'string' ? data.error : 'Could not queue post generation.');
        return;
      }

      onSuccess({ jobId: data.jobId, reviewMode });
      onClose();
    } catch {
      setError('Network error while creating post job.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-lg font-extrabold tracking-tight text-slate-900">
              {tab === 'CUSTOM' ? 'Create Custom Topic Post' : 'Draft Post from Trend'}
            </h2>
            <p className="text-xs text-slate-500">
              Choose format, visual style (or upload your own image), and whether to review first.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close composer"
            className="rounded-full border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 hover:text-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {/* Source Switcher */}
          <div className="inline-flex rounded-full border border-slate-200 bg-slate-50 p-1">
            <button
              type="button"
              onClick={() => setTab('TRENDING')}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                tab === 'TRENDING' ? 'bg-white text-[#2563eb] shadow-xs' : 'text-slate-600'
              }`}
            >
              Trending Topic
            </button>
            <button
              type="button"
              onClick={() => setTab('CUSTOM')}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                tab === 'CUSTOM' ? 'bg-white text-[#2563eb] shadow-xs' : 'text-slate-600'
              }`}
            >
              Custom Topic
            </button>
          </div>

          {/* Topic Details */}
          <div className="space-y-3.5">
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                {tab === 'CUSTOM' ? 'Topic Headline *' : 'Selected Trend Title'}
              </label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  tab === 'CUSTOM'
                    ? 'e.g., I built LinkPulse — an open-source LinkedIn tech post scheduler'
                    : 'Topic headline'
                }
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-[#2563eb] focus:bg-white"
              />
            </div>

            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                {tab === 'CUSTOM'
                  ? 'Key Points, Story & Context (used for both post + image)'
                  : 'Summary / Extra Angle (optional)'}
              </label>
              <textarea
                rows={tab === 'CUSTOM' ? 4 : 2}
                value={tab === 'CUSTOM' ? notes : summary}
                onChange={(e) =>
                  tab === 'CUSTOM' ? setNotes(e.target.value) : setSummary(e.target.value)
                }
                placeholder={
                  tab === 'CUSTOM'
                    ? 'Share what you built, tech stack (Next.js, Neon, QStash, Gemini), why it matters, and lessons learned...'
                    : 'Short context from the trending source'
                }
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-2.5 text-sm leading-relaxed text-slate-900 outline-none focus:border-[#2563eb] focus:bg-white"
              />
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {tab === 'CUSTOM' ? 'Reference URL (Optional)' : 'Source URL'}
                </label>
                <input
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://github.com/you/project (optional)"
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-[#2563eb] focus:bg-white"
                />
              </div>
              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Category Tags (max 4)
                </label>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {TREND_CATEGORIES.map((cat) => {
                    const active = categories.includes(cat.id);
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => toggleCategory(cat.id)}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                          active
                            ? 'border-[#2563eb] bg-[#eff6ff] text-[#2563eb]'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        {cat.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* 5 Post Formats + Random */}
          <div>
            <p className="mb-2.5 text-xs font-bold uppercase tracking-wider text-slate-500">
              Post Format
            </p>
            <div className="grid gap-2.5 sm:grid-cols-3">
              {POST_FORMAT_LIST.map((fmt) => {
                const active = postFormat === fmt.key;
                return (
                  <button
                    key={fmt.key}
                    type="button"
                    onClick={() => setPostFormat(fmt.key)}
                    className={`rounded-2xl border p-3 text-left transition ${
                      active
                        ? 'border-[#2563eb] bg-[#eff6ff] shadow-xs'
                        : 'border-slate-200 bg-white hover:border-sky-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900">{fmt.label}</span>
                      {active && <Check className="h-4 w-4 text-[#2563eb]" />}
                    </div>
                    <p className="mt-1 text-[11px] leading-snug text-slate-600">
                      {fmt.description}
                    </p>
                    <p className="mt-1.5 font-mono text-[10px] font-semibold text-slate-400">
                      {fmt.targetLength}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Visual Mode + Optional Upload */}
          <div>
            <p className="mb-2.5 text-xs font-bold uppercase tracking-wider text-slate-500">
              Visual / Image
            </p>
            <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
              {IMAGE_MODE_LIST.map((mode) => {
                const active = imageMode === mode.key;
                return (
                  <button
                    key={mode.key}
                    type="button"
                    onClick={() => setImageMode(mode.key)}
                    className={`rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                      active
                        ? 'border-[#2563eb] bg-[#eff6ff] text-[#2563eb]'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <span className="block font-bold">{mode.label}</span>
                    <span className="mt-0.5 block text-[10px] leading-tight text-slate-500">
                      {mode.description}
                    </span>
                  </button>
                );
              })}
            </div>

            {(imageMode === 'CUSTOM_UPLOAD' || mediaPreviewUrl) && (
              <div className="mt-3 rounded-2xl border border-dashed border-sky-300 bg-sky-50/50 p-4">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => void handleFileSelect(e.target.files?.[0])}
                />
                {mediaPreviewUrl ? (
                  <div className="flex flex-wrap items-center gap-4">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={mediaPreviewUrl}
                      alt="Uploaded post image preview"
                      className="h-24 w-44 rounded-xl border border-slate-200 object-cover"
                    />
                    <div className="flex flex-col gap-2">
                      <span className="text-xs font-semibold text-emerald-700">
                        Custom image attached
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => fileRef.current?.click()}
                          className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700"
                        >
                          Replace
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMediaId(null);
                            setMediaPreviewUrl(null);
                            setImageMode('HYBRID');
                          }}
                          className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-white px-3 py-1 text-xs font-semibold text-rose-600"
                        >
                          <Trash2 className="h-3 w-3" /> Remove
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileRef.current?.click()}
                    className="flex w-full flex-col items-center justify-center gap-2 py-4 text-sm font-medium text-slate-700"
                  >
                    {uploading ? (
                      <Loader2 className="h-6 w-6 animate-spin text-[#2563eb]" />
                    ) : (
                      <ImagePlus className="h-6 w-6 text-[#2563eb]" />
                    )}
                    <span>{uploading ? 'Uploading image...' : 'Click to upload PNG, JPEG, or WebP (≤ 5 MB)'}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Review vs Auto-Publish */}
          <div>
            <p className="mb-2.5 text-xs font-bold uppercase tracking-wider text-slate-500">
              After Generation
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setReviewMode('MANUAL')}
                className={`rounded-2xl border p-3.5 text-left transition ${
                  reviewMode === 'MANUAL'
                    ? 'border-[#2563eb] bg-[#eff6ff]'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <p className="text-sm font-bold text-slate-900">Preview Draft First</p>
                <p className="mt-0.5 text-xs text-slate-600">
                  Save to Approval Queue so you can edit text, swap or regenerate the image before posting.
                </p>
              </button>
              <button
                type="button"
                onClick={() => setReviewMode('AUTO')}
                className={`rounded-2xl border p-3.5 text-left transition ${
                  reviewMode === 'AUTO'
                    ? 'border-emerald-500 bg-emerald-50'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <p className="text-sm font-bold text-slate-900">Auto-Publish Directly</p>
                <p className="mt-0.5 text-xs text-slate-600">
                  Skip manual review and publish automatically if all safety checks pass.
                </p>
              </button>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-slate-200 bg-white px-5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={submitting || uploading}
            onClick={() => void handleSubmit()}
            className={`inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition disabled:opacity-50 ${
              reviewMode === 'AUTO'
                ? 'bg-emerald-600 hover:bg-emerald-700'
                : 'bg-[#2563eb] hover:bg-[#1d4ed8]'
            }`}
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : reviewMode === 'AUTO' ? (
              <Send className="h-4 w-4" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            {submitting
              ? 'Generating...'
              : reviewMode === 'AUTO'
                ? 'Generate & Auto-Publish'
                : 'Generate Draft'}
          </button>
        </div>
      </div>
    </div>
  );
}
