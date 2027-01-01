'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import AppShell from '@/components/AppShell';
import ConfirmDialog from '@/components/ConfirmDialog';
import { useToast } from '@/components/ToastProvider';
import { CheckCircle2, KeyRound, ShieldAlert, Trash2 } from 'lucide-react';
import { POST_FORMAT_LIST, type ImageMode, type PostFormat } from '@/lib/post-formats';
import { ALL_NICHE_IDS } from '@/lib/trends/categories';

const ALL_NICHES = ALL_NICHE_IDS;

interface LinkedInStatus {
  connected: boolean;
  displayName: string | null;
  status: string | null;
  daysLeft: number | null;
  scopes: string[];
}

export default function SettingsPage() {
  const toast = useToast();
  const [approvalMode, setApprovalMode] = useState<'MANUAL' | 'AUTO'>('MANUAL');
  const [imageMode, setImageMode] = useState<ImageMode>('AI_IMAGE');
  const [defaultPostFormat, setDefaultPostFormat] = useState<PostFormat>('RANDOM');
  const [visibility, setVisibility] = useState<'CONNECTIONS' | 'PUBLIC'>('CONNECTIONS');
  const [niches, setNiches] = useState<string[]>(['nextjs', 'react', 'ai-ml', 'web-dev']);
  const [tone, setTone] = useState('insightful builder');
  const [bannedText, setBannedText] = useState('');
  const [handle, setHandle] = useState('@linkpulse');
  const [accent, setAccent] = useState('#38BDF8');
  const [liStatus, setLiStatus] = useState<LinkedInStatus | null>(null);
  const [provider, setProvider] = useState<'gemini' | 'groq' | 'cloudflare'>('gemini');
  const [apiKey, setApiKey] = useState('');
  const [accountId, setAccountId] = useState('');
  const [savedCreds, setSavedCreds] = useState<Array<{ provider: string; isValid: boolean }>>([]);
  const [confirmAction, setConfirmAction] = useState<'disconnect_linkedin' | 'delete_account' | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  useEffect(() => {
    fetch('/api/linkedin/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: LinkedInStatus | null) => {
        if (d) setLiStatus(d);
      })
      .catch(() => {});

    fetch('/api/preferences')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { preferences?: { approvalMode: 'MANUAL' | 'AUTO'; imageMode: ImageMode; defaultPostFormat?: PostFormat; visibility: 'CONNECTIONS' | 'PUBLIC'; niches: string[]; tone: string; bannedPhrases: string[]; brandTheme: { handle: string; accent: string } } } | null) => {
        if (!d?.preferences) return;
        setApprovalMode(d.preferences.approvalMode);
        setImageMode(d.preferences.imageMode);
        if (d.preferences.defaultPostFormat) setDefaultPostFormat(d.preferences.defaultPostFormat);
        setVisibility(d.preferences.visibility);
        setNiches(d.preferences.niches ?? ['nextjs', 'react', 'ai-ml', 'web-dev']);
        setTone(d.preferences.tone ?? 'insightful builder');
        setBannedText((d.preferences.bannedPhrases ?? []).join(', '));
        setHandle(d.preferences.brandTheme.handle);
        setAccent(d.preferences.brandTheme.accent);
      })
      .catch(() => {});

    fetch('/api/credentials')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { credentials?: Array<{ provider: string; isValid: boolean }> } | null) => {
        if (d?.credentials) setSavedCreds(d.credentials);
      })
      .catch(() => {});
  }, []);

  async function savePreferences() {
    const bannedPhrases = bannedText
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length >= 2);

    try {
      const res = await fetch('/api/preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          approvalMode,
          imageMode,
          defaultPostFormat,
          visibility,
          niches,
          tone,
          bannedPhrases,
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
      if (res.ok) {
        toast.success('Preferences saved.');
      } else {
        toast.error('Could not save preferences', {
          message: 'Sign in with LinkedIn on /login to save preferences.',
        });
      }
    } catch {
      toast.error('Network error saving preferences.');
    }
  }

  async function saveByok() {
    try {
      const res = await fetch('/api/credentials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider, apiKey, accountId: accountId || undefined }),
      });
      if (res.ok) {
        toast.success(`Saved encrypted ${provider} BYOK key.`);
        setApiKey('');
        const refreshed = await fetch('/api/credentials').then((r) => r.json()) as {
          credentials?: Array<{ provider: string; isValid: boolean }>;
        };
        setSavedCreds(refreshed.credentials ?? []);
      } else {
        toast.error('Failed to save API key', {
          message: 'Check sign-in status and key length.',
        });
      }
    } catch {
      toast.error('Network error saving API key.');
    }
  }

  async function handleConfirmDangerAction() {
    if (!confirmAction) return;
    setConfirmBusy(true);
    try {
      if (confirmAction === 'disconnect_linkedin') {
        const res = await fetch('/api/linkedin/disconnect', { method: 'POST' });
        if (res.ok) {
          toast.warning('LinkedIn disconnected', {
            message: 'All recurring schedules have been paused.',
          });
          setLiStatus((prev) => (prev ? { ...prev, connected: false, status: 'REVOKED' } : prev));
        } else {
          toast.error('Could not disconnect LinkedIn', { message: 'Sign in first.' });
        }
      } else {
        const res = await fetch('/api/account', { method: 'DELETE' });
        if (res.ok) {
          toast.success('Account deleted.');
        } else {
          toast.error('Could not delete account.');
        }
      }
    } catch {
      toast.error('Network error — please try again.');
    } finally {
      setConfirmBusy(false);
      setConfirmAction(null);
    }
  }

  return (
    <AppShell
      title="Settings"
      subtitle="Brand card styling, publishing mode, LinkedIn connection, encrypted BYOK AI keys, and account privacy."
    >

      <div className="space-y-6">
        {/* Preferences & Branding */}
        <section className="card-elevated rounded-2xl p-6">
          <h2 className="text-base font-bold text-slate-900">Publishing & Brand Card</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label className="text-xs font-semibold text-slate-600">Review Mode</label>
              <select
                value={approvalMode}
                onChange={(e) => setApprovalMode(e.target.value as 'MANUAL' | 'AUTO')}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="MANUAL">Preview Draft First</option>
                <option value="AUTO">Auto-Publish</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Default Post Format</label>
              <select
                value={defaultPostFormat}
                onChange={(e) => setDefaultPostFormat(e.target.value as PostFormat)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                {POST_FORMAT_LIST.map((fmt) => (
                  <option key={fmt.key} value={fmt.key}>
                    {fmt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Visual Mode</label>
              <select
                value={imageMode}
                onChange={(e) => setImageMode(e.target.value as ImageMode)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="HYBRID">AI Visual + Card</option>
                <option value="AI_IMAGE">AI Visual Only</option>
                <option value="CARD">Branded Card ($0 quota)</option>
                <option value="TEXT_ONLY">Text Only</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">LinkedIn Visibility</label>
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as 'CONNECTIONS' | 'PUBLIC')}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="CONNECTIONS">Connections Only (Safe)</option>
                <option value="PUBLIC">Public</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Card Handle</label>
              <input
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="mt-4 space-y-4">
            <div>
              <label className="text-xs font-semibold text-slate-600">Tech Niches</label>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {ALL_NICHES.map((n) => {
                  const active = niches.includes(n);
                  return (
                    <button
                      key={n}
                      type="button"
                      onClick={() =>
                        setNiches((prev) =>
                          prev.includes(n) ? prev.filter((x) => x !== n) : [...prev, n],
                        )
                      }
                      className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                        active
                          ? 'border-[#2563eb] bg-[#eff6ff] text-[#2563eb]'
                          : 'border-slate-200 bg-white text-slate-600'
                      }`}
                    >
                      {n}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="text-xs font-semibold text-slate-600">Writing Tone</label>
                <input
                  value={tone}
                  onChange={(e) => setTone(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">Banned Phrases (comma-separated)</label>
                <input
                  value={bannedText}
                  onChange={(e) => setBannedText(e.target.value)}
                  placeholder="game-changer, let's delve in"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
              Card Accent
              <input
                type="color"
                value={accent}
                onChange={(e) => setAccent(e.target.value)}
                className="h-8 w-14 rounded border border-slate-200 p-0.5"
              />
            </label>
            <button
              type="button"
              onClick={savePreferences}
              className="rounded-full bg-[#2563eb] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1d4ed8]"
            >
              Save Preferences
            </button>
          </div>
        </section>

        {/* LinkedIn Connection */}
        <section className="card-elevated rounded-2xl p-6">
          <h2 className="text-base font-bold text-slate-900">LinkedIn Login & Publishing</h2>
          {liStatus?.connected ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                <span>
                  Connected as <strong>{liStatus.displayName ?? 'LinkedIn Member'}</strong> ·{' '}
                  <span className="font-mono">{liStatus.daysLeft ?? 0}d left</span> — used for both login and auto/manual publishing.
                </span>
              </div>
              {(liStatus.daysLeft ?? 0) <= 7 && (
                <Link
                  href="/login?linkedin=1&next=/settings"
                  className="rounded-full bg-amber-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                >
                  Refresh Login
                </Link>
              )}
            </div>
          ) : (
            <p className="mt-1 text-sm text-slate-600">
              Not currently connected. Sign in once with LinkedIn to enable both workspace access and publishing.
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-3">
            {!liStatus?.connected && (
              <Link
                href="/login?linkedin=1&next=/settings"
                className="rounded-full bg-[#0A66C2] px-5 py-2 text-xs font-semibold text-white hover:bg-[#004182]"
              >
                Connect LinkedIn
              </Link>
            )}
            {liStatus?.connected && (
              <button
                type="button"
                onClick={() => setConfirmAction('disconnect_linkedin')}
                className="rounded-full border border-slate-200 px-5 py-2 text-xs font-semibold text-slate-700 hover:border-rose-300 hover:text-rose-600"
              >
                Disconnect LinkedIn
              </button>
            )}
          </div>
        </section>

        {/* BYOK AI Vault */}
        <section className="card-elevated rounded-2xl p-6">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <KeyRound className="h-4 w-4 text-[#2563eb]" /> Bring Your Own AI Key (BYOK)
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Optional: plug in your own free Gemini, Groq, or Cloudflare Workers AI key (AES-256-GCM encrypted) to bypass shared limits.
          </p>
          {savedCreds.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {savedCreds.map((c) => (
                <span key={c.provider} className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                  {c.provider} connected
                </span>
              ))}
            </div>
          )}
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value as 'gemini' | 'groq' | 'cloudflare')}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <option value="gemini">Google Gemini</option>
              <option value="groq">Groq</option>
              <option value="cloudflare">Cloudflare Workers AI</option>
            </select>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="Paste API key"
              className="rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
            />
            {provider === 'cloudflare' && (
              <input
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                placeholder="Cloudflare Account ID"
                className="rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
              />
            )}
          </div>
          <button
            type="button"
            disabled={!apiKey.trim()}
            onClick={saveByok}
            className="mt-4 rounded-full bg-slate-900 px-5 py-2 text-xs font-semibold text-white disabled:opacity-40"
          >
            Encrypt & Save Key
          </button>
        </section>

        {/* Danger Zone */}
        <section className="rounded-2xl border border-rose-200 bg-rose-50/60 p-6">
          <h2 className="flex items-center gap-2 text-base font-bold text-rose-900">
            <ShieldAlert className="h-4 w-4" /> Danger Zone
          </h2>
          <p className="mt-1 text-xs text-rose-800">
            Permanently deletes your account, encrypted LinkedIn token, BYOK keys, schedules, and stored media.
          </p>
          <button
            type="button"
            onClick={() => setConfirmAction('delete_account')}
            className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-5 py-2 text-xs font-semibold text-white hover:bg-rose-700"
          >
            <Trash2 className="h-3.5 w-3.5" /> Delete Account Permanently
          </button>
        </section>
      </div>

      <ConfirmDialog
        open={confirmAction !== null}
        tone={confirmAction === 'delete_account' ? 'danger' : 'warning'}
        title={
          confirmAction === 'delete_account'
            ? 'Delete your LinkPulse account?'
            : 'Disconnect LinkedIn?'
        }
        description={
          confirmAction === 'delete_account'
            ? 'This permanently deletes your account, encrypted LinkedIn token, BYOK AI keys, schedules, stored media, and history. This cannot be undone.'
            : 'Your stored LinkedIn publishing token will be revoked and all recurring schedules will be paused until you reconnect.'
        }
        confirmLabel={
          confirmAction === 'delete_account' ? 'Delete Permanently' : 'Disconnect LinkedIn'
        }
        busy={confirmBusy}
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => handleConfirmDangerAction()}
      />
    </AppShell>
  );
}
