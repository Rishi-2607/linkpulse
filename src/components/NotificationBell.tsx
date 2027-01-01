'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  CheckCircle2,
  Info,
  X,
} from 'lucide-react';
import { useToast } from '@/components/ToastProvider';

interface NotificationRow {
  id: string;
  kind: 'APPROVAL_NEEDED' | 'PUBLISHED' | 'TOKEN_EXPIRING' | 'ERROR' | string;
  title: string;
  message: string;
  href: string | null;
  readAt: string | null;
  createdAt: string;
}

function formatTimeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diff) || diff < 0) return 'Just now';
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function NotificationBell({ compact = false }: { compact?: boolean }) {
  const toast = useToast();
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [open, setOpen] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [markingRead, setMarkingRead] = useState(false);
  const initializedRef = useRef(false);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const containerRef = useRef<HTMLDivElement>(null);

  const loadNotifications = useCallback(async () => {
    if (!enabled) return;
    try {
      const res = await fetch('/api/notifications');
      if (res.status === 401) {
        setEnabled(false);
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as { notifications?: NotificationRow[] };
      const list = data.notifications ?? [];

      if (initializedRef.current) {
        for (const n of list) {
          if (!n.readAt && !seenIdsRef.current.has(n.id)) {
            if (n.kind === 'PUBLISHED') {
              toast.success(n.title, {
                message: n.message,
                action: { label: 'View Posted History', href: n.href ?? '/history' },
                durationMs: 7000,
              });
            } else if (n.kind === 'ERROR') {
              toast.error(n.title, {
                message: n.message,
                action: n.href ? { label: 'Review', href: n.href } : undefined,
              });
            } else if (n.kind === 'TOKEN_EXPIRING') {
              toast.warning(n.title, {
                message: n.message,
                action: { label: 'Reconnect', href: n.href ?? '/settings' },
              });
            } else {
              toast.info(n.title, {
                message: n.message,
                action: n.href ? { label: 'Open', href: n.href } : undefined,
              });
            }
          }
        }
      }

      for (const n of list) seenIdsRef.current.add(n.id);
      initializedRef.current = true;
      setItems(list);
    } catch {
      // Ignore transient polling failures
    }
  }, [enabled, toast]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  // Lightweight background polling while tab is visible so auto-publish events pop action toasts
  useEffect(() => {
    if (!enabled) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadNotifications();
      }
    }, 30000);
    return () => window.clearInterval(timer);
  }, [enabled, loadNotifications]);

  // Close popover panel on outside click or Escape
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const unreadCount = items.filter((n) => !n.readAt).length;

  async function markAllRead() {
    setMarkingRead(true);
    try {
      const res = await fetch('/api/notifications', { method: 'PATCH' });
      if (res.ok) {
        setItems((prev) => prev.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })));
        toast.success('All notifications marked as read.');
      } else {
        toast.error('Could not mark notifications as read.');
      }
    } catch {
      toast.error('Network error updating notifications.');
    } finally {
      setMarkingRead(false);
    }
  }

  function renderIcon(kind: string) {
    if (kind === 'PUBLISHED') return <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />;
    if (kind === 'ERROR') return <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />;
    if (kind === 'TOKEN_EXPIRING') return <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />;
    return <Info className="h-4 w-4 shrink-0 text-[#2563eb]" aria-hidden="true" />;
  }

  if (!enabled) return null;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void loadNotifications();
        }}
        aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
        aria-expanded={open}
        className={`relative inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:border-[#2563eb] hover:text-[#2563eb] ${
          compact ? 'p-2' : 'h-8 w-8'
        }`}
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-[10px] font-bold text-white shadow-xs">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="region"
          aria-label="Recent notifications"
          className={`absolute z-40 mt-2 w-80 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl ${
            compact ? 'right-0 top-full' : 'left-0 top-full'
          }`}
        >
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <p className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
              Notifications
            </p>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  type="button"
                  disabled={markingRead}
                  onClick={() => void markAllRead()}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2563eb] hover:underline disabled:opacity-50"
                >
                  <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" /> Mark read
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close notifications"
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="max-h-80 overflow-y-auto">
            {items.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-slate-500">
                No notifications yet. Published posts and action alerts appear here.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {items.map((n) => (
                  <li key={n.id} className={n.readAt ? 'bg-white' : 'bg-sky-50/50'}>
                    <Link
                      href={n.href ?? '/history'}
                      onClick={() => setOpen(false)}
                      className="flex items-start gap-3 px-4 py-3 transition hover:bg-slate-50"
                    >
                      <div className="mt-0.5">{renderIcon(n.kind)}</div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-slate-900 line-clamp-1">{n.title}</p>
                        <p className="mt-0.5 text-[11px] leading-snug text-slate-600 line-clamp-2">
                          {n.message}
                        </p>
                        <p className="mt-1 font-mono text-[10px] text-slate-400">
                          {formatTimeAgo(n.createdAt)}
                        </p>
                      </div>
                      {!n.readAt && (
                        <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#2563eb]" />
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
