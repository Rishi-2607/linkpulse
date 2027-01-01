'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import AppShell from '@/components/AppShell';
import { useToast } from '@/components/ToastProvider';
import { CheckCircle2, ArrowRight, ArrowLeft } from 'lucide-react';
import { POST_FORMAT_LIST, type ImageMode, type PostFormat } from '@/lib/post-formats';
import { ALL_NICHE_IDS } from '@/lib/trends/categories';

const ALL_NICHES = ALL_NICHE_IDS;
const DAYS = [
  { id: 1, label: 'Mon' },
  { id: 2, label: 'Tue' },
  { id: 3, label: 'Wed' },
  { id: 4, label: 'Thu' },
  { id: 5, label: 'Fri' },
  { id: 6, label: 'Sat' },
  { id: 7, label: 'Sun' },
];

export default function OnboardingPage() {
  const toast = useToast();
  const [step, setStep] = useState(1);
  const [niches, setNiches] = useState<string[]>(['nextjs', 'react', 'ai-ml']);
  const [tone, setTone] = useState('insightful builder');
  const [handle, setHandle] = useState('@yourhandle');
  const [accent, setAccent] = useState('#38BDF8');
  const [imageMode, setImageMode] = useState<ImageMode>('AI_IMAGE');
  const [defaultPostFormat, setDefaultPostFormat] = useState<PostFormat>('RANDOM');
  const [approvalMode, setApprovalMode] = useState<'MANUAL' | 'AUTO'>('MANUAL');
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([1, 3, 5]);
  const [localTime, setLocalTime] = useState('09:30');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [liStatus, setLiStatus] = useState<{ connected: boolean; displayName: string | null; daysLeft: number | null } | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (detected) setTimezone(detected);

    fetch('/api/linkedin/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { connected: boolean; displayName: string | null; daysLeft: number | null } | null) => {
        if (d) setLiStatus(d);
      })
      .catch(() => {});

    fetch('/api/preferences')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { preferences?: { niches?: string[]; tone?: string; imageMode?: ImageMode; defaultPostFormat?: PostFormat; approvalMode?: 'MANUAL' | 'AUTO'; brandTheme?: { handle?: string; accent?: string } } } | null) => {
        const p = d?.preferences;
        if (!p) return;
        if (p.niches?.length) setNiches(p.niches);
        if (p.tone) setTone(p.tone);
        if (p.imageMode) setImageMode(p.imageMode);
        if (p.defaultPostFormat) setDefaultPostFormat(p.defaultPostFormat);
        if (p.approvalMode) setApprovalMode(p.approvalMode);
        if (p.brandTheme?.handle) setHandle(p.brandTheme.handle);
        if (p.brandTheme?.accent) setAccent(p.brandTheme.accent);
      })
      .catch(() => {});
  }, []);

  const toggleItem = <T,>(list: T[], item: T): T[] =>
    list.includes(item) ? list.filter((i) => i !== item) : [...list, item];

  async function saveSetup() {
    setSaving(true);
    setStatusMsg(null);
    try {
      const prefRes = await fetch('/api/preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          niches,
          tone,
          imageMode,
          defaultPostFormat,
          approvalMode,
          brandTheme: {
            background: '#0F172A',
            surface: '#1E293B',
            accent,
            textPrimary: '#FFFFFF',
            textMuted: '#CBD5E1',
            handle,
          },
        }),
      });

      const schedRes = await fetch('/api/schedules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          label: 'Primary Tech Post',
          daysOfWeek,
          localTime,
          timezone,
          leadTimeMinutes: 60,
          enabled: true,
        }),
      });

      if (prefRes.status === 401 || schedRes.status === 401) {
        const text = 'Sign in first on /login to persist preferences and schedules.';
        setStatusMsg(text);
        toast.warning('Sign in required', { message: text, action: { label: 'Go to Login', href: '/login' } });
      } else if (!prefRes.ok || !schedRes.ok) {
        const text = 'Could not save setup—verify database env vars and retry.';
        setStatusMsg(text);
        toast.error('Setup failed', { message: text });
      } else {
        const text = 'Workspace configured! Head to Dashboard or Queue to generate your first draft.';
        setStatusMsg(text);
        toast.success('Workspace configured!', {
          message: 'Your preferences and schedule are saved.',
          action: { label: 'Open Queue', href: '/queue' },
        });
      }
    } catch {
      const text = 'Network error while saving setup.';
      setStatusMsg(text);
      toast.error(text);
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell
      title="Setup Wizard"
      subtitle="Configure LinkedIn, niches, visual card branding, and publishing mode in 4 quick steps."
    >
      <div className="mb-6 flex items-center gap-2">
        {[1, 2, 3, 4].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => setStep(n)}
            className={`flex h-9 flex-1 items-center justify-center rounded-full text-xs font-semibold transition ${
              step === n
                ? 'bg-[#2563eb] text-white'
                : step > n
                  ? 'bg-sky-100 text-[#2563eb]'
                  : 'bg-white text-slate-500 border border-slate-200'
            }`}
          >
            Step {n}
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="card-elevated rounded-2xl p-6 lg:col-span-3">
          {step === 1 && (
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-slate-900">1. LinkedIn Status</h2>
              {liStatus?.connected ? (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                  <p className="flex items-center gap-2 font-semibold">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    Already connected as {liStatus.displayName ?? 'LinkedIn Member'}
                  </p>
                  <p className="mt-1 text-xs text-emerald-800">
                    Token active ({liStatus.daysLeft ?? 0}d left). Your LinkedIn login already authorizes auto/manual publishing — no second connection needed.
                  </p>
                </div>
              ) : (
                <>
                  <p className="text-sm text-slate-600">
                    Sign in once with LinkedIn to authorize both workspace access and publishing (<code className="font-mono">w_member_social</code>).
                  </p>
                  <Link
                    href="/login?linkedin=1&next=/onboarding"
                    className="inline-flex items-center gap-2 rounded-full bg-[#0A66C2] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#004182]"
                  >
                    Connect LinkedIn <ArrowRight className="h-4 w-4" />
                  </Link>
                </>
              )}
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <h2 className="text-lg font-bold text-slate-900">2. Pick Tech Niches & Voice</h2>
              <div className="flex flex-wrap gap-2">
                {ALL_NICHES.map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setNiches((prev) => toggleItem(prev, n))}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                      niches.includes(n)
                        ? 'border-[#2563eb] bg-[#eff6ff] text-[#2563eb]'
                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">Writing Tone</label>
                <input
                  value={tone}
                  onChange={(e) => setTone(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-[#2563eb]"
                />
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <h2 className="text-lg font-bold text-slate-900">3. Visual Style & Card Brand</h2>
              <div>
                <label className="text-xs font-semibold text-slate-700">Default Post Format</label>
                <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {POST_FORMAT_LIST.map((fmt) => (
                    <button
                      key={fmt.key}
                      type="button"
                      onClick={() => setDefaultPostFormat(fmt.key)}
                      className={`rounded-xl border px-3 py-2 text-left text-xs transition ${
                        defaultPostFormat === fmt.key
                          ? 'border-[#2563eb] bg-[#eff6ff] text-[#2563eb]'
                          : 'border-slate-200 bg-white text-slate-600'
                      }`}
                    >
                      <span className="block font-bold">{fmt.label}</span>
                      <span className="block text-[10px] text-slate-500">{fmt.targetLength}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">Visual Style</label>
                <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(['HYBRID', 'AI_IMAGE', 'CARD', 'TEXT_ONLY'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setImageMode(m)}
                      className={`rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                        imageMode === m
                          ? 'border-[#2563eb] bg-[#eff6ff] text-[#2563eb]'
                          : 'border-slate-200 bg-white text-slate-600'
                      }`}
                    >
                      {m === 'HYBRID'
                        ? 'AI + Card'
                        : m === 'AI_IMAGE'
                          ? 'AI Visual'
                          : m === 'CARD'
                            ? 'Branded Card'
                            : 'Text Only'}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-semibold text-slate-700">Brand Handle</label>
                  <input
                    value={handle}
                    onChange={(e) => setHandle(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-[#2563eb]"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700">Accent Color</label>
                  <input
                    type="color"
                    value={accent}
                    onChange={(e) => setAccent(e.target.value)}
                    className="mt-1.5 h-10 w-full cursor-pointer rounded-xl border border-slate-200 p-1"
                  />
                </div>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-5">
              <h2 className="text-lg font-bold text-slate-900">4. Schedule & Publish Mode</h2>
              <div className="flex flex-wrap gap-2">
                {DAYS.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setDaysOfWeek((prev) => toggleItem(prev, d.id))}
                    className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
                      daysOfWeek.includes(d.id)
                        ? 'border-[#2563eb] bg-[#eff6ff] text-[#2563eb]'
                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-semibold text-slate-700">Local Time</label>
                  <input
                    type="time"
                    value={localTime}
                    onChange={(e) => setLocalTime(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700">IANA Timezone</label>
                  <input
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {(['MANUAL', 'AUTO'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setApprovalMode(mode)}
                    className={`rounded-xl border p-3 text-left text-xs transition ${
                      approvalMode === mode
                        ? 'border-[#2563eb] bg-[#eff6ff]'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <p className="font-bold text-slate-900">
                      {mode === 'MANUAL' ? 'Manual Approval' : 'Auto-Publish'}
                    </p>
                    <p className="mt-1 text-slate-600">
                      {mode === 'MANUAL'
                        ? 'Recommended default. Review before publish.'
                        : 'Publishes automatically unless safety flags fire.'}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {statusMsg && (
            <div className="mt-5 flex items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-slate-800">
              <CheckCircle2 className="h-4 w-4 text-[#2563eb]" />
              {statusMsg}
            </div>
          )}

          <div className="mt-8 flex items-center justify-between border-t border-slate-100 pt-5">
            <button
              type="button"
              disabled={step === 1}
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 disabled:opacity-40"
            >
              <ArrowLeft className="h-4 w-4" /> Back
            </button>
            {step < 4 ? (
              <button
                type="button"
                onClick={() => setStep((s) => Math.min(4, s + 1))}
                className="inline-flex items-center gap-1 rounded-full bg-[#2563eb] px-5 py-2 text-sm font-semibold text-white hover:bg-[#1d4ed8]"
              >
                Next <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={saveSetup}
                className="rounded-full bg-[#2563eb] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#1d4ed8] disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Save & Finish Setup'}
              </button>
            )}
          </div>
        </div>

        {/* Live Card Preview */}
        <div className="card-elevated rounded-2xl p-6 lg:col-span-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Live Brand Card Preview
          </p>
          <div className="mt-4 rounded-2xl bg-[#0f172a] p-6 text-white">
            <span
              className="inline-block rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-wider"
              style={{ backgroundColor: `${accent}26`, color: accent }}
            >
              {niches[0] ?? 'tech'}
            </span>
            <p className="mt-4 text-lg font-bold leading-snug">
              Next.js releases faster compiler updates
            </p>
            <p className="mt-2 text-xs text-slate-300">
              Grounded summary generated strictly from verified release notes.
            </p>
            <div className="mt-6 flex items-center justify-between border-t border-white/10 pt-3 text-xs">
              <span className="font-semibold" style={{ color: accent }}>
                {handle || '@yourhandle'}
              </span>
              <span className="text-slate-400">LinkPulse</span>
            </div>
          </div>
          <Link href="/dashboard" className="mt-5 inline-block text-xs font-semibold text-[#2563eb] hover:underline">
            Skip straight to Dashboard →
          </Link>
        </div>
      </div>
    </AppShell>
  );
}
