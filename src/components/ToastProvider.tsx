'use client';

import Link from 'next/link';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Info,
  X,
  XCircle,
} from 'lucide-react';

export type ToastTone = 'success' | 'error' | 'warning' | 'info';

export interface ToastAction {
  label: string;
  href?: string;
  external?: boolean;
  onClick?: () => void;
}

export interface ToastOptions {
  title: string;
  message?: string;
  tone?: ToastTone;
  action?: ToastAction;
  persistent?: boolean;
  durationMs?: number;
}

interface ToastEntry extends ToastOptions {
  id: string;
  tone: ToastTone;
}

interface ToastApi {
  show: (options: ToastOptions) => string;
  success: (title: string, opts?: Omit<ToastOptions, 'title' | 'tone'>) => string;
  error: (title: string, opts?: Omit<ToastOptions, 'title' | 'tone'>) => string;
  warning: (title: string, opts?: Omit<ToastOptions, 'title' | 'tone'>) => string;
  info: (title: string, opts?: Omit<ToastOptions, 'title' | 'tone'>) => string;
  dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

function announce(message: string, hasActions: boolean, liveEl: HTMLDivElement | null) {
  const fullText = hasActions ? `${message} Actions available.` : message;
  const doc = typeof document !== 'undefined' ? (document as Document & { ariaNotify?: (msg: string, opts?: { priority?: string }) => void }) : null;
  if (doc && typeof doc.ariaNotify === 'function') {
    doc.ariaNotify(fullText, { priority: 'normal' });
    return;
  }
  if (liveEl) {
    liveEl.textContent = '';
    window.requestAnimationFrame(() => {
      liveEl.textContent = fullText;
    });
  }
}

function isModalDialogOpen(): boolean {
  if (typeof document === 'undefined') return false;
  return Boolean(document.querySelector('dialog:modal'));
}

const TONE_STYLES: Record<ToastTone, { border: string; iconBg: string; iconColor: string; Icon: typeof CheckCircle2 }> = {
  success: {
    border: 'border-emerald-200',
    iconBg: 'bg-emerald-50',
    iconColor: 'text-emerald-600',
    Icon: CheckCircle2,
  },
  error: {
    border: 'border-rose-200',
    iconBg: 'bg-rose-50',
    iconColor: 'text-rose-600',
    Icon: XCircle,
  },
  warning: {
    border: 'border-amber-200',
    iconBg: 'bg-amber-50',
    iconColor: 'text-amber-600',
    Icon: AlertTriangle,
  },
  info: {
    border: 'border-sky-200',
    iconBg: 'bg-sky-50',
    iconColor: 'text-[#2563eb]',
    Icon: Info,
  },
};

function ToastCard({
  entry,
  onDismiss,
  registerRef,
}: {
  entry: ToastEntry;
  onDismiss: (id: string, fromUser: boolean) => void;
  registerRef: (id: string, el: HTMLButtonElement | null) => void;
}) {
  const style = TONE_STYLES[entry.tone];
  const Icon = style.Icon;
  const pausedRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const remainingRef = useRef<number>(entry.durationMs ?? (entry.tone === 'error' || entry.tone === 'warning' ? 0 : 5000));
  const startedAtRef = useRef<number>(Date.now());
  const persistent = entry.persistent ?? (entry.tone === 'error' || entry.tone === 'warning');

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const scheduleDismiss = useCallback(() => {
    if (persistent || remainingRef.current <= 0 || pausedRef.current) return;
    clearTimer();
    startedAtRef.current = Date.now();
    timerRef.current = window.setTimeout(() => {
      onDismiss(entry.id, false);
    }, remainingRef.current);
  }, [clearTimer, entry.id, onDismiss, persistent]);

  useEffect(() => {
    scheduleDismiss();
    return clearTimer;
  }, [scheduleDismiss, clearTimer]);

  const pause = () => {
    if (persistent || pausedRef.current) return;
    pausedRef.current = true;
    const elapsed = Date.now() - startedAtRef.current;
    remainingRef.current = Math.max(0, remainingRef.current - elapsed);
    clearTimer();
  };

  const resume = () => {
    if (persistent || !pausedRef.current) return;
    pausedRef.current = false;
    scheduleDismiss();
  };

  return (
    <div
      className={`lp-toast-item flex items-start gap-3 rounded-2xl border bg-white p-4 shadow-xl shadow-slate-900/10 ${style.border}`}
      onMouseEnter={pause}
      onMouseLeave={resume}
      onFocusCapture={pause}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          resume();
        }
      }}
    >
      <div className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${style.iconBg}`}>
        <Icon className={`h-4 w-4 ${style.iconColor}`} aria-hidden="true" />
      </div>

      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold leading-snug text-slate-900 break-words">{entry.title}</p>
        {entry.message && (
          <p className="mt-0.5 text-xs leading-relaxed text-slate-600 break-words">{entry.message}</p>
        )}
        {entry.action && (
          <div className="mt-2">
            {entry.action.href ? (
              entry.action.external ? (
                <a
                  href={entry.action.href}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => onDismiss(entry.id, true)}
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#2563eb] hover:underline"
                >
                  {entry.action.label} <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              ) : (
                <Link
                  href={entry.action.href}
                  onClick={() => onDismiss(entry.id, true)}
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#2563eb] hover:underline"
                >
                  {entry.action.label} →
                </Link>
              )
            ) : (
              <button
                type="button"
                onClick={() => {
                  entry.action?.onClick?.();
                  onDismiss(entry.id, true);
                }}
                className="text-xs font-bold text-[#2563eb] hover:underline"
              >
                {entry.action.label}
              </button>
            )}
          </div>
        )}
      </div>

      <button
        ref={(el) => registerRef(entry.id, el)}
        type="button"
        onClick={() => onDismiss(entry.id, true)}
        aria-label="Dismiss notification"
        className="shrink-0 rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563eb]"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastEntry[]>([]);
  const [suppressed, setSuppressed] = useState(false);
  const regionRef = useRef<HTMLDivElement>(null);
  const liveRef = useRef<HTMLDivElement>(null);
  const closeBtnRefs = useRef<Map<string, HTMLButtonElement | null>>(new Map());
  const priorFocusRef = useRef<HTMLElement | null>(null);
  const pendingAnnouncementsRef = useRef<Array<{ text: string; hasActions: boolean }>>([]);

  // Keep toast region suppressed while a native modal dialog is open
  useEffect(() => {
    const syncModalState = () => {
      setSuppressed(isModalDialogOpen());
    };
    const observer = new MutationObserver(syncModalState);
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ['open'],
      subtree: true,
      childList: true,
    });
    syncModalState();
    return () => observer.disconnect();
  }, []);

  // Open/close native popover="manual" region to match visible toast queue
  useEffect(() => {
    const el = regionRef.current as (HTMLDivElement & { showPopover?: () => void; hidePopover?: () => void }) | null;
    if (!el) return;
    const shouldShow = toasts.length > 0 && !suppressed;
    try {
      if (shouldShow) {
        if (typeof el.showPopover === 'function') {
          if (!el.matches(':popover-open')) el.showPopover();
        } else {
          el.classList.add(':popover-open');
        }
        // Flush any announcements that waited for a modal dialog to close
        while (pendingAnnouncementsRef.current.length > 0) {
          const item = pendingAnnouncementsRef.current.shift();
          if (item) announce(item.text, item.hasActions, liveRef.current);
        }
      } else if (typeof el.hidePopover === 'function') {
        if (el.matches(':popover-open')) el.hidePopover();
      } else {
        el.classList.remove(':popover-open');
      }
    } catch {
      // Fallback safely if popover state transition throws during unmount
    }
  }, [toasts.length, suppressed]);

  const dismiss = useCallback((id: string, fromUser = false) => {
    setToasts((prev) => {
      const idx = prev.findIndex((t) => t.id === id);
      if (idx === -1) return prev;
      const next = prev.filter((t) => t.id !== id);
      if (fromUser && typeof document !== 'undefined') {
        const activeBtn = closeBtnRefs.current.get(id);
        const hadFocus = activeBtn && document.activeElement === activeBtn;
        if (hadFocus) {
          const fallbackToast = next[idx] ?? next[idx - 1];
          window.requestAnimationFrame(() => {
            if (fallbackToast) {
              closeBtnRefs.current.get(fallbackToast.id)?.focus();
            } else if (priorFocusRef.current?.isConnected) {
              priorFocusRef.current.focus();
            }
          });
        }
      }
      return next;
    });
    closeBtnRefs.current.delete(id);
  }, []);

  const show = useCallback((options: ToastOptions): string => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const entry: ToastEntry = {
      ...options,
      id,
      tone: options.tone ?? 'info',
    };

    if (typeof document !== 'undefined') {
      const active = document.activeElement as HTMLElement | null;
      if (active && !regionRef.current?.contains(active)) {
        priorFocusRef.current = active;
      }
    }

    setToasts((prev) => [...prev.slice(-4), entry]);

    const spoken = entry.message ? `${entry.title}. ${entry.message}` : entry.title;
    if (isModalDialogOpen()) {
      pendingAnnouncementsRef.current.push({ text: spoken, hasActions: Boolean(entry.action) });
    } else {
      announce(spoken, Boolean(entry.action), liveRef.current);
    }

    return id;
  }, []);

  const api = useMemo<ToastApi>(
    () => ({
      show,
      success: (title, opts) => show({ ...opts, title, tone: 'success' }),
      error: (title, opts) => show({ ...opts, title, tone: 'error', persistent: opts?.persistent ?? true }),
      warning: (title, opts) => show({ ...opts, title, tone: 'warning', persistent: opts?.persistent ?? true }),
      info: (title, opts) => show({ ...opts, title, tone: 'info' }),
      dismiss: (id) => dismiss(id, false),
    }),
    [show, dismiss],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}

      {/* Pre-populated screen reader announcement fallback for browsers without ariaNotify() */}
      <p className="lp-sr-only">Notifications</p>
      <div ref={liveRef} aria-live="polite" aria-atomic="true" className="lp-sr-only" />

      <div
        ref={regionRef}
        role="region"
        aria-label="Notifications"
        {...({ popover: 'manual' } as Record<string, string>)}
        className="lp-toast-region"
      >
        {!suppressed &&
          toasts.map((entry) => (
            <ToastCard
              key={entry.id}
              entry={entry}
              onDismiss={dismiss}
              registerRef={(id, el) => {
                if (el) closeBtnRefs.current.set(id, el);
                else closeBtnRefs.current.delete(id);
              }}
            />
          ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return ctx;
}
