'use client';

import { useEffect, useState } from 'react';
import AppShell from '@/components/AppShell';
import { KeyRound, ShieldAlert, Trash2 } from 'lucide-react';

export default function SettingsPage() {
  const [approvalMode, setApprovalMode] = useState<'MANUAL' | 'AUTO'>('MANUAL');
  const [imageMode, setImageMode] = useState<'CARD' | 'HYBRID' | 'TEXT_ONLY'>('CARD');
  const [visibility, setVisibility] = useState<'CONNECTIONS' | 'PUBLIC'>('CONNECTIONS');
  const [handle, setHandle] = useState('@linkpulse');
  const [accent, setAccent] = useState('#38BDF8');
  const [provider, setProvider] = useState<'gemini' | 'groq' | 'cloudflare'>('gemini');
  const [apiKey, setApiKey] = useState('');
  const [accountId, setAccountId] = useState('');
  const [savedCreds, setSavedCreds] = useState<Array<{ provider: string; isValid: boolean }>>([]);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/preferences')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { preferences?: { approvalMode: 'MANUAL' | 'AUTO'; imageMode: 'CARD' | 'HYBRID' | 'TEXT_ONLY'; visibility: 'CONNECTIONS' | 'PUBLIC'; brandTheme: { handle: string; accent: string } } } | null) => {
        if (!d?.preferences) return;
        setApprovalMode(d.preferences.approvalMode);
        setImageMode(d.preferences.imageMode);
        setVisibility(d.preferences.visibility);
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
    setMsg(null);
    const res = await fetch('/api/preferences', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        approvalMode,
        imageMode,
        visibility,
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
    setMsg(res.ok ? 'Preferences saved.' : 'Sign in first on /login to save preferences.');
  }

  async function saveByok() {
    setMsg(null);
    const res = await fetch('/api/credentials', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider, apiKey, accountId: accountId || undefined }),
    });
    if (res.ok) {
      setMsg(`Saved encrypted ${provider} BYOK key.`);
      setApiKey('');
      const refreshed = await fetch('/api/credentials').then((r) => r.json()) as {
        credentials?: Array<{ provider: string; isValid: boolean }>;
      };
      setSavedCreds(refreshed.credentials ?? []);
    } else {
      setMsg('Failed to save API key. Check sign-in status and key length.');
    }
  }

  async function deleteAccount() {
    const confirmed = window.confirm(
      'Permanently delete your LinkPulse account, tokens, schedules, and history?',
    );
    if (!confirmed) return;
    const res = await fetch('/api/account', { method: 'DELETE' });
    setMsg(res.ok ? 'Account deleted.' : 'Could not delete account.');
  }

  return (
    <AppShell
      title="Settings"
      subtitle="Brand card styling, publishing mode, LinkedIn connection, encrypted BYOK AI keys, and account privacy."
    >
      {msg && (
        <div className="mb-5 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-slate-800">
          {msg}
        </div>
      )}

      <div className="space-y-6">
        {/* Preferences & Branding */}
        <section className="card-elevated rounded-2xl p-6">
          <h2 className="text-base font-bold text-slate-900">Publishing & Brand Card</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="text-xs font-semibold text-slate-600">Approval Mode</label>
              <select
                value={approvalMode}
                onChange={(e) => setApprovalMode(e.target.value as 'MANUAL' | 'AUTO')}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="MANUAL">Manual Approval</option>
                <option value="AUTO">Auto-Publish</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Visual Mode</label>
              <select
                value={imageMode}
                onChange={(e) => setImageMode(e.target.value as 'CARD' | 'HYBRID' | 'TEXT_ONLY')}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="CARD">Satori Card ($0 quota)</option>
                <option value="HYBRID">FLUX + Card Overlay</option>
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
          <h2 className="text-base font-bold text-slate-900">LinkedIn Connection (60-Day Token)</h2>
          <p className="mt-1 text-sm text-slate-600">
            Self-serve LinkedIn tokens expire every 60 days with no refresh token. Reconnect here anytime.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <a
              href="/api/linkedin/connect"
              className="rounded-full bg-[#2563eb] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1d4ed8]"
            >
              Connect / Reconnect LinkedIn
            </a>
            <button
              type="button"
              onClick={async () => {
                const res = await fetch('/api/linkedin/disconnect', { method: 'POST' });
                setMsg(res.ok ? 'LinkedIn disconnected and schedules paused.' : 'Sign in first.');
              }}
              className="rounded-full border border-slate-200 px-5 py-2 text-xs font-semibold text-slate-700 hover:border-rose-300 hover:text-rose-600"
            >
              Disconnect LinkedIn
            </button>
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
            onClick={deleteAccount}
            className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-5 py-2 text-xs font-semibold text-white hover:bg-rose-700"
          >
            <Trash2 className="h-3.5 w-3.5" /> Delete Account Permanently
          </button>
        </section>
      </div>
    </AppShell>
  );
}
