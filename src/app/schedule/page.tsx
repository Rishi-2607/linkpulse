'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import AppShell from '@/components/AppShell';
import ConfirmDialog from '@/components/ConfirmDialog';
import { useToast } from '@/components/ToastProvider';
import { CalendarClock, Plus, Trash2 } from 'lucide-react';
import { POST_FORMAT_LIST, POST_FORMAT_META, type ImageMode, type PostFormat } from '@/lib/post-formats';
import { TREND_CATEGORIES, getCategoryLabel } from '@/lib/trends/categories';

interface ScheduleRow {
  id: string;
  label: string;
  daysOfWeek: number[];
  localTime: string;
  timezone: string;
  leadTimeMinutes: number;
  nicheFilterOverride?: string[] | null;
  postFormatOverride?: PostFormat | null;
  imageModeOverride?: ImageMode | null;
  approvalModeOverride?: 'MANUAL' | 'AUTO' | null;
  enabled: boolean;
  nextRunAtUtc: string;
}

const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function SchedulePage() {
  const toast = useToast();
  const [rows, setRows] = useState<ScheduleRow[]>([]);
  const [label, setLabel] = useState('Morning Tech Insight');
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([1, 3, 5]);
  const [localTime, setLocalTime] = useState('09:30');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [leadTimeMinutes, setLeadTimeMinutes] = useState(60);
  const [nicheOverride, setNicheOverride] = useState('');
  const [formatOverride, setFormatOverride] = useState<string>('');
  const [imageOverride, setImageOverride] = useState<string>('');
  const [reviewOverride, setReviewOverride] = useState<string>('');
  const [approvalMode, setApprovalMode] = useState<'MANUAL' | 'AUTO' | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ScheduleRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function loadSchedules() {
    const res = await fetch('/api/schedules');
    if (res.status === 401) {
      setMsg('Sign in via /login to manage schedules.');
      return;
    }
    const data = (await res.json()) as { schedules?: ScheduleRow[] };
    setRows(data.schedules ?? []);
  }

  useEffect(() => {
    void loadSchedules();
    fetch('/api/preferences')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { preferences?: { approvalMode?: 'MANUAL' | 'AUTO' } } | null) => {
        if (d?.preferences?.approvalMode) setApprovalMode(d.preferences.approvalMode);
      })
      .catch(() => {});
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (detected) setTimezone(detected);
  }, []);

  async function addSchedule() {
    setMsg(null);
    try {
      const res = await fetch('/api/schedules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          label,
          daysOfWeek,
          localTime,
          timezone,
          leadTimeMinutes,
          nicheFilterOverride: nicheOverride ? [nicheOverride] : null,
          postFormatOverride: formatOverride || null,
          imageModeOverride: imageOverride || null,
          approvalModeOverride: reviewOverride || null,
        }),
      });
      if (!res.ok) {
        toast.error('Could not create schedule', { message: 'Check fields and sign-in status.' });
        return;
      }
      toast.success('Schedule created', {
        message: `${label} at ${localTime} (${timezone}). Next UTC slot computed automatically.`,
      });
      await loadSchedules();
    } catch {
      toast.error('Network error while creating schedule.');
    }
  }

  async function toggleEnabled(row: ScheduleRow) {
    setMsg(null);
    try {
      const res = await fetch('/api/schedules', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: row.id, enabled: !row.enabled }),
      });
      if (!res.ok) {
        toast.error('Failed to update schedule.');
        return;
      }
      toast.success(row.enabled ? 'Schedule paused' : 'Schedule enabled', {
        message: row.label,
      });
      await loadSchedules();
    } catch {
      toast.error('Network error while updating schedule.');
    }
  }

  async function confirmRemoveSchedule() {
    if (!pendingDelete) return;
    setDeleting(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/schedules?id=${encodeURIComponent(pendingDelete.id)}`, { method: 'DELETE' });
      if (!res.ok) {
        toast.error('Failed to delete schedule.');
        return;
      }
      toast.success('Schedule deleted', { message: pendingDelete.label });
      await loadSchedules();
    } catch {
      toast.error('Network error while deleting schedule.');
    } finally {
      setDeleting(false);
      setPendingDelete(null);
    }
  }

  return (
    <AppShell
      title="Schedule Builder"
      subtitle="IANA timezone and DST-aware recurring slots with deterministic jitter and early draft lead time."
    >
      {approvalMode && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-700">
          <span>
            Current mode:{' '}
            <strong className={approvalMode === 'AUTO' ? 'text-emerald-700' : 'text-[#2563eb]'}>
              {approvalMode === 'AUTO' ? 'Auto-Publish' : 'Manual Approval'}
            </strong>
            {' '}· LinkedIn login handles publishing automatically.
          </span>
          <Link href="/settings" className="font-semibold text-[#2563eb] hover:underline">
            Change in Settings →
          </Link>
        </div>
      )}

      {msg && (
        <div className="mb-5 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-slate-800">
          {msg}
        </div>
      )}

      <div className="card-elevated mb-8 rounded-2xl p-6">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Plus className="h-4 w-4 text-[#2563eb]" /> New Recurring Slot
        </h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Schedule name"
            className="rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
          />
          <input
            type="time"
            value={localTime}
            onChange={(e) => setLocalTime(e.target.value)}
            className="rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
          />
          <input
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            placeholder="Asia/Kolkata"
            className="rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
          />
          <select
            value={leadTimeMinutes}
            onChange={(e) => setLeadTimeMinutes(Number(e.target.value))}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm"
          >
            <option value={30}>Generate 30m early</option>
            <option value={60}>Generate 60m early</option>
            <option value={120}>Generate 120m early</option>
          </select>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <select
            value={nicheOverride}
            onChange={(e) => setNicheOverride(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm"
          >
            <option value="">Category: Use Default Niches</option>
            {TREND_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                Category: {c.label}
              </option>
            ))}
          </select>
          <select
            value={formatOverride}
            onChange={(e) => setFormatOverride(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm"
          >
            <option value="">Format: Use Default</option>
            {POST_FORMAT_LIST.map((fmt) => (
              <option key={fmt.key} value={fmt.key}>
                Format: {fmt.label}
              </option>
            ))}
          </select>
          <select
            value={imageOverride}
            onChange={(e) => setImageOverride(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm"
          >
            <option value="">Visual: Use Default</option>
            <option value="HYBRID">Visual: AI Visual + Card</option>
            <option value="AI_IMAGE">Visual: AI Visual Only</option>
            <option value="CARD">Visual: Branded Card</option>
            <option value="TEXT_ONLY">Visual: Text Only</option>
          </select>
          <select
            value={reviewOverride}
            onChange={(e) => setReviewOverride(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm"
          >
            <option value="">Mode: Use Global Setting</option>
            <option value="MANUAL">Mode: Preview Draft First</option>
            <option value="AUTO">Mode: Auto-Publish</option>
          </select>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap gap-2">
            {DAY_LABELS.map((d, idx) => {
              const id = idx + 1;
              const active = daysOfWeek.includes(id);
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() =>
                    setDaysOfWeek((prev) =>
                      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
                    )
                  }
                  className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold ${
                    active
                      ? 'border-[#2563eb] bg-[#eff6ff] text-[#2563eb]'
                      : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  {d}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            disabled={daysOfWeek.length === 0}
            onClick={addSchedule}
            className="rounded-full bg-[#2563eb] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#1d4ed8] disabled:opacity-40"
          >
            Save Schedule
          </button>
        </div>
      </div>

      <div className="space-y-3">
        {rows.length === 0 ? (
          <div className="card-elevated rounded-2xl p-8 text-center text-sm text-slate-500">
            No schedules configured yet. Add your first recurring slot above.
          </div>
        ) : (
          rows.map((row) => (
            <div key={row.id} className="card-elevated flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
              <div>
                <p className="flex items-center gap-2 font-bold text-slate-900">
                  <CalendarClock className="h-4 w-4 text-[#2563eb]" />
                  {row.label}
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  {row.daysOfWeek.map((d) => DAY_LABELS[d - 1]).join(', ')} at{' '}
                  <span className="font-mono font-semibold">{row.localTime}</span> ({row.timezone}) · Lead: {row.leadTimeMinutes}m
                </p>
                <p className="mt-1 font-mono text-xs text-slate-400">
                  Next run (UTC): {new Date(row.nextRunAtUtc).toUTCString()}
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] font-semibold">
                  {row.nicheFilterOverride?.length ? (
                    <span className="rounded-full bg-sky-50 px-2 py-0.5 text-sky-700">
                      {row.nicheFilterOverride.map(getCategoryLabel).join(', ')}
                    </span>
                  ) : null}
                  {row.postFormatOverride && (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">
                      {POST_FORMAT_META[row.postFormatOverride]?.label}
                    </span>
                  )}
                  {row.imageModeOverride && (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">
                      {row.imageModeOverride.replace('_', ' ')}
                    </span>
                  )}
                  {row.approvalModeOverride && (
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700">
                      {row.approvalModeOverride === 'AUTO' ? 'Auto-Publish' : 'Preview Draft'}
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleEnabled(row)}
                  className={`rounded-full px-4 py-1.5 text-xs font-semibold ${
                    row.enabled ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {row.enabled ? 'Enabled' : 'Paused'}
                </button>
                <button
                  type="button"
                  aria-label="Delete schedule"
                  onClick={() => setPendingDelete(row)}
                  className="rounded-full border border-slate-200 p-2 text-slate-500 hover:text-rose-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      <ConfirmDialog
        open={pendingDelete !== null}
        tone="danger"
        title="Delete this schedule?"
        description={`Stop recurring posts for "${pendingDelete?.label ?? 'this schedule'}"? Existing drafts in your queue will not be removed.`}
        confirmLabel="Delete Schedule"
        busy={deleting}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => confirmRemoveSchedule()}
      />
    </AppShell>
  );
}
