import Link from 'next/link';
import { ShieldCheck, Sparkles } from 'lucide-react';
import { signIn } from '@/lib/auth';

export default function LoginPage() {
  const hasLinkedIn = Boolean(process.env.LINKEDIN_CLIENT_ID && process.env.LINKEDIN_CLIENT_SECRET);

  return (
    <main className="hero-sky-bg flex min-h-screen items-center justify-center px-4 py-16">
      <div className="card-elevated w-full max-w-md rounded-3xl p-8 sm:p-10">
        <Link href="/" className="inline-flex items-center gap-2 font-bold text-slate-900">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-[#2563eb] to-[#0ea5e9] text-white">
            <Sparkles className="h-4 w-4" />
          </span>
          LinkPulse
        </Link>

        <h1 className="mt-6 text-2xl font-bold tracking-tight text-slate-900">
          Sign in with LinkedIn
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          One LinkedIn sign-in handles both workspace access and auto/manual publishing. Re-sign in every 60 days to refresh your token.
        </p>

        <div className="mt-6 space-y-3">
          {hasLinkedIn && (
            <form
              action={async () => {
                'use server';
                await signIn('linkedin', { redirectTo: '/dashboard' });
              }}
            >
              <button
                type="submit"
                className="w-full rounded-full bg-[#0A66C2] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#004182]"
              >
                Continue with LinkedIn
              </button>
            </form>
          )}

          {!hasLinkedIn && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
              <p className="font-semibold">LinkedIn OAuth not configured yet</p>
              <p className="mt-1">
                Add <code className="font-mono">LINKEDIN_CLIENT_ID</code> /{' '}
                <code className="font-mono">LINKEDIN_CLIENT_SECRET</code> in{' '}
                <code className="font-mono">.env</code> to enable sign-in.
              </p>
              <Link href="/dashboard" className="mt-3 inline-block font-semibold text-[#2563eb] hover:underline">
                Preview Dashboard →
              </Link>
            </div>
          )}
        </div>

        <div className="mt-6 flex items-start gap-2 rounded-xl bg-sky-50 p-3.5 text-xs text-slate-600">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#2563eb]" />
          <p>
            LinkedIn tokens are AES-256-GCM encrypted at rest. We only request{' '}
            <code className="font-mono text-slate-800">w_member_social</code> to publish posts you authorize.
          </p>
        </div>

        <p className="mt-6 text-center text-xs text-slate-500">
          By continuing you agree to the{' '}
          <Link href="/terms" className="underline hover:text-[#2563eb]">Terms</Link> and{' '}
          <Link href="/privacy" className="underline hover:text-[#2563eb]">Privacy Policy</Link>.
        </p>
      </div>
    </main>
  );
}
