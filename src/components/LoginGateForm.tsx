'use client';

import { useState } from 'react';
import { signIn } from 'next-auth/react';
import { Loader2, Lock } from 'lucide-react';

export default function LoginGateForm({ nextPath }: { nextPath: string }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      // 1. Set the signed HTTP-only access-gate cookie (checked by middleware)
      const gateRes = await fetch('/api/access-gate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const gateData = (await gateRes.json().catch(() => ({}))) as { error?: string };
      if (!gateRes.ok) {
        setError(gateData.error ?? 'Invalid username or password.');
        return;
      }

      // 2. Immediately create the NextAuth session so user lands straight in /dashboard
      const authRes = await signIn('credentials', {
        username,
        password,
        redirect: false,
      });

      if (!authRes || authRes.error) {
        setError('Credentials verified, but session creation failed. Please try again.');
        return;
      }

      window.location.assign(nextPath || '/dashboard');
    } catch {
      setError('Could not verify credentials. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
      <div>
        <label
          htmlFor="gate-username"
          className="text-xs font-bold uppercase tracking-wider text-slate-600"
        >
          Username
        </label>
        <input
          id="gate-username"
          name="username"
          type="text"
          autoComplete="username"
          required
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="Enter username"
          className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-2.5 text-sm text-slate-900 outline-none transition focus:border-[#2563eb] focus:bg-white"
        />
      </div>

      <div>
        <label
          htmlFor="gate-password"
          className="text-xs font-bold uppercase tracking-wider text-slate-600"
        >
          Password
        </label>
        <input
          id="gate-password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Enter password"
          className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-2.5 text-sm text-slate-900 outline-none transition focus:border-[#2563eb] focus:bg-white"
        />
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={submitting || !username.trim() || !password}
        className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#2563eb] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1d4ed8] disabled:opacity-50"
      >
        {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
        {submitting ? 'Signing in...' : 'Sign In'}
      </button>
    </form>
  );
}
