'use client';

import Link from 'next/link';
import { useEffect, useId, useRef } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  History,
  Loader2,
  Send,
  ShieldAlert,
  XCircle,
} from 'lucide-react';

export type PublishModalPhase =
  | 'confirm'
  | 'publishing'
  | 'success'
  | 'dry_run'
  | 'error'
  | 'auth_expired'
  | 'ambiguous_timeout';

export interface PublishStatusModalProps {
  open: boolean;
  phase: PublishModalPhase;
  headline: string;
  imageModeLabel?: string | null;
  characterCount?: number;
  isDirty?: boolean;
  permalink?: string | null;
  publishedAt?: string | null;
  errorMessage?: string | null;
  slowNotice?: boolean;
  onConfirmPublish: (saveFirst: boolean) => void;
  onClose: () => void;
  onContinueInBackground: () => void;
  onRetry?: () => void;
}

export default function PublishStatusModal({
  open,
  phase,
  headline,
  imageModeLabel,
  characterCount,
  isDirty = false,
  permalink,
  publishedAt,
  errorMessage,
  slowNotice = false,
  onConfirmPublish,
  onClose,
  onContinueInBackground,
  onRetry,
}: PublishStatusModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const lockClose = phase === 'publishing';

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.returnValue = '';
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Light-dismiss fallback when closedby is unsupported and modal is not actively publishing
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || lockClose) return;
    if (typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype) {
      return;
    }

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    let pressedOutside = false;
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e) && dialog.open) {
        dialog.close('dismiss');
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, [lockClose]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: lockClose ? 'none' : 'any' } as Record<string, string>)}
      className="lp-dialog"
      onCancel={(e) => {
        if (lockClose) {
          e.preventDefault();
          return;
        }
        onClose();
      }}
      onClose={() => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        dialog.returnValue = '';
        if (open) onClose();
      }}
    >
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl sm:p-7">
        {phase === 'confirm' && (
          <>
            <div className="flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-50">
                <Send className="h-5 w-5 text-emerald-600" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <h1 id={titleId} className="text-lg font-extrabold tracking-tight text-slate-900">
                  Publish this post to LinkedIn?
                </h1>
                <p className="mt-1 text-sm text-slate-600">
                  This will immediately dispatch your post to your connected LinkedIn account.
                </p>
              </div>
            </div>

            <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
              <p className="text-sm font-bold text-slate-900 line-clamp-2">{headline}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-500">
                {imageModeLabel && (
                  <span className="rounded-full bg-white px-2.5 py-0.5 text-slate-700 border border-slate-200">
                    Visual: {imageModeLabel}
                  </span>
                )}
                {typeof characterCount === 'number' && (
                  <span className="font-mono">{characterCount} chars</span>
                )}
              </div>
            </div>

            {isDirty && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                <span>
                  You have unsaved edits in the editor. Click <strong>Save Edits &amp; Publish</strong> to post your latest changes.
                </span>
              </div>
            )}

            <div className="mt-6 flex flex-wrap justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-slate-200 bg-white px-5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => onConfirmPublish(isDirty)}
                className="inline-flex items-center gap-2 rounded-full bg-emerald-600 px-6 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                {isDirty ? 'Save Edits & Publish' : 'Publish to LinkedIn Now'}
              </button>
            </div>
          </>
        )}

        {phase === 'publishing' && (
          <div className="py-3 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-sky-50">
              <Loader2 className="h-7 w-7 animate-spin text-[#2563eb]" aria-hidden="true" />
            </div>
            <h1 id={titleId} className="mt-4 text-xl font-extrabold tracking-tight text-slate-900">
              Publishing to LinkedIn...
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              Sending <span className="font-semibold text-slate-900">{headline}</span> and waiting for confirmation.
            </p>
            {slowNotice && (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-left text-xs text-slate-700">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#2563eb]" aria-hidden="true" />
                <span>
                  LinkedIn or the background queue is taking a little longer than usual. You can stay here or continue in the background—we&apos;ll notify you as soon as it completes.
                </span>
              </div>
            )}
            <div className="mt-6 flex justify-center">
              <button
                type="button"
                onClick={onContinueInBackground}
                className="rounded-full border border-slate-200 bg-white px-5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Continue in Background
              </button>
            </div>
          </div>
        )}

        {phase === 'success' && (
          <div className="py-2 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 ring-8 ring-emerald-50/60">
              <CheckCircle2 className="h-8 w-8 text-emerald-600" aria-hidden="true" />
            </div>
            <h1 id={titleId} className="mt-4 text-xl font-extrabold tracking-tight text-slate-900">
              Post Published Successfully!
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              Your post is now live on LinkedIn.
            </p>
            <div className="mt-4 rounded-2xl border border-emerald-100 bg-emerald-50/60 px-4 py-3 text-left">
              <p className="text-sm font-bold text-slate-900 line-clamp-2">{headline}</p>
              {publishedAt && (
                <p className="mt-1 font-mono text-[11px] text-emerald-800">
                  Published {new Date(publishedAt).toLocaleString()}
                </p>
              )}
            </div>
            <div className="mt-6 flex flex-wrap justify-center gap-2.5">
              {permalink && (
                <a
                  href={permalink}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#0A66C2] px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#004182]"
                >
                  View on LinkedIn <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}
              <Link
                href="/history"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-5 py-2.5 text-xs font-semibold text-slate-700 hover:border-[#2563eb] hover:text-[#2563eb]"
              >
                <History className="h-3.5 w-3.5" aria-hidden="true" /> Posted History
              </Link>
              <button
                type="button"
                autoFocus
                onClick={onClose}
                className="rounded-full bg-slate-900 px-6 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
              >
                Done
              </button>
            </div>
          </div>
        )}

        {phase === 'dry_run' && (
          <div className="py-2 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-sky-50 ring-8 ring-sky-50/60">
              <CheckCircle2 className="h-8 w-8 text-[#2563eb]" aria-hidden="true" />
            </div>
            <h1 id={titleId} className="mt-4 text-xl font-extrabold tracking-tight text-slate-900">
              Dry-Run Publish Complete
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              Safe mode (<code className="font-mono text-xs">LINKEDIN_DRY_RUN</code>) is enabled, so this post was recorded in Posted History without sending it live to LinkedIn.
            </p>
            <div className="mt-4 rounded-2xl border border-sky-100 bg-sky-50/60 px-4 py-3 text-left">
              <p className="text-sm font-bold text-slate-900 line-clamp-2">{headline}</p>
            </div>
            <div className="mt-6 flex flex-wrap justify-center gap-2.5">
              <Link
                href="/history"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-5 py-2.5 text-xs font-semibold text-slate-700 hover:border-[#2563eb]"
              >
                <History className="h-3.5 w-3.5" aria-hidden="true" /> View Posted History
              </Link>
              <button
                type="button"
                autoFocus
                onClick={onClose}
                className="rounded-full bg-[#2563eb] px-6 py-2.5 text-xs font-bold text-white hover:bg-[#1d4ed8]"
              >
                Done
              </button>
            </div>
          </div>
        )}

        {phase === 'auth_expired' && (
          <div className="py-2 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-amber-50">
              <ShieldAlert className="h-8 w-8 text-amber-600" aria-hidden="true" />
            </div>
            <h1 id={titleId} className="mt-4 text-xl font-extrabold tracking-tight text-slate-900">
              LinkedIn Connection Expired
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              {errorMessage ?? 'Your LinkedIn authorization expired or was revoked. Reconnect to publish this post.'}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-slate-200 bg-white px-5 py-2.5 text-xs font-semibold text-slate-700"
              >
                Close
              </button>
              <Link
                href="/login?linkedin=1&next=/queue"
                autoFocus
                onClick={onClose}
                className="rounded-full bg-[#0A66C2] px-6 py-2.5 text-xs font-bold text-white hover:bg-[#004182]"
              >
                Reconnect LinkedIn →
              </Link>
            </div>
          </div>
        )}

        {phase === 'ambiguous_timeout' && (
          <div className="py-2 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-amber-50">
              <AlertTriangle className="h-8 w-8 text-amber-600" aria-hidden="true" />
            </div>
            <h1 id={titleId} className="mt-4 text-xl font-extrabold tracking-tight text-slate-900">
              Verification Needed
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              {errorMessage ??
                'LinkedIn timed out after receiving the request. Check your LinkedIn profile before retrying so you do not post a duplicate.'}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2.5">
              <Link
                href="/history"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 rounded-full bg-amber-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-amber-700"
              >
                <History className="h-3.5 w-3.5" aria-hidden="true" /> Open Posted History
              </Link>
              <button
                type="button"
                autoFocus
                onClick={onClose}
                className="rounded-full border border-slate-200 bg-white px-5 py-2.5 text-xs font-semibold text-slate-700"
              >
                Close
              </button>
            </div>
          </div>
        )}

        {phase === 'error' && (
          <div className="py-2 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-rose-50">
              <XCircle className="h-8 w-8 text-rose-600" aria-hidden="true" />
            </div>
            <h1 id={titleId} className="mt-4 text-xl font-extrabold tracking-tight text-slate-900">
              Could Not Publish Post
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              {errorMessage ?? 'An unexpected error occurred while publishing to LinkedIn.'}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                autoFocus
                onClick={onClose}
                className="rounded-full border border-slate-200 bg-white px-5 py-2.5 text-xs font-semibold text-slate-700"
              >
                Close
              </button>
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-6 py-2.5 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" /> Try Again
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}
