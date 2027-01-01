'use client';

import { useEffect, useId, useRef } from 'react';
import { AlertTriangle, HelpCircle, Loader2, Trash2 } from 'lucide-react';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warning' | 'primary';
  busy?: boolean;
  children?: React.ReactNode;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export default function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'primary',
  busy = false,
  children,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const isDestructive = tone === 'danger' || tone === 'warning';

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

  // Light-dismiss fallback for browsers without native closedby support
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || busy) return;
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
        dialog.close('cancel');
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, [busy]);

  const iconStyle =
    tone === 'danger'
      ? { bg: 'bg-rose-50', color: 'text-rose-600', Icon: Trash2, btn: 'bg-rose-600 hover:bg-rose-700' }
      : tone === 'warning'
        ? { bg: 'bg-amber-50', color: 'text-amber-600', Icon: AlertTriangle, btn: 'bg-amber-600 hover:bg-amber-700' }
        : { bg: 'bg-sky-50', color: 'text-[#2563eb]', Icon: HelpCircle, btn: 'bg-[#2563eb] hover:bg-[#1d4ed8]' };

  const Icon = iconStyle.Icon;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: busy ? 'none' : 'any' } as Record<string, string>)}
      className="lp-dialog"
      onCancel={(e) => {
        if (busy) {
          e.preventDefault();
          return;
        }
        onCancel();
      }}
      onClose={() => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        const val = dialog.returnValue;
        dialog.returnValue = '';
        if (val !== 'confirm' && open) {
          onCancel();
        }
      }}
    >
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
        <div className="flex items-start gap-4">
          <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${iconStyle.bg}`}>
            <Icon className={`h-5 w-5 ${iconStyle.color}`} aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h1 id={titleId} className="text-lg font-extrabold tracking-tight text-slate-900">
              {title}
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{description}</p>
            {children && <div className="mt-3">{children}</div>}
          </div>
        </div>

        <div className="mt-6 flex flex-wrap justify-end gap-2.5">
          <button
            type="button"
            disabled={busy}
            autoFocus={isDestructive}
            onClick={() => {
              dialogRef.current?.close('cancel');
            }}
            className="rounded-full border border-slate-200 bg-white px-5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            autoFocus={!isDestructive}
            onClick={() => void onConfirm()}
            className={`inline-flex items-center gap-2 rounded-full px-5 py-2 text-xs font-bold text-white shadow-xs transition disabled:opacity-60 ${iconStyle.btn}`}
          >
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
