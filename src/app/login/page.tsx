import Link from 'next/link';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ShieldCheck } from 'lucide-react';
import { auth, signIn } from '@/lib/auth';
import {
  ACCESS_GATE_COOKIE,
  isAccessGateEnabled,
  verifyAccessGateToken,
} from '@/lib/access-gate';
import LoginGateForm from '@/components/LoginGateForm';

export const dynamic = 'force-dynamic';

function sanitizeNextPath(raw?: string): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return '/dashboard';
  return raw;
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  const nextPath = sanitizeNextPath(params.next);
  const gateEnabled = isAccessGateEnabled();

  let unlocked = true;
  if (gateEnabled) {
    const store = await cookies();
    const token = store.get(ACCESS_GATE_COOKIE)?.value;
    unlocked = await verifyAccessGateToken(token);
  }

  // If already unlocked AND signed into LinkedIn, go straight to the workspace
  if (unlocked) {
    const session = await auth();
    if (session?.user?.id) {
      redirect(nextPath);
    }
  }

  const hasLinkedIn = Boolean(process.env.LINKEDIN_CLIENT_ID && process.env.LINKEDIN_CLIENT_SECRET);

  return (
    <main className="hero-sky-bg flex min-h-screen items-center justify-center px-4 py-16">
      <div className="card-elevated w-full max-w-md rounded-3xl p-8 sm:p-10">
        <Link href="/" className="inline-flex items-center gap-2 font-bold text-slate-900">
          <img
            src="/logo.png"
            alt="LinkPulse logo"
            className="h-8 w-8 rounded-xl object-cover shadow-sm"
          />
          LinkPulse
        </Link>

        {!unlocked ? (
          <>
            <h1 className="mt-6 text-2xl font-bold tracking-tight text-slate-900">
              Sign in to LinkPulse
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Access is currently restricted. Enter your workspace credentials to continue.
            </p>

            <LoginGateForm nextPath={nextPath} />

            <div className="mt-6 flex items-start gap-2 rounded-xl bg-sky-50 p-3.5 text-xs text-slate-600">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#2563eb]" />
              <p>
                Protected with an HMAC-signed HTTP-only session cookie. Only authorized users can access LinkPulse.
              </p>
            </div>
          </>
        ) : (
          <>
            <h1 className="mt-6 text-2xl font-bold tracking-tight text-slate-900">
              Sign in with LinkedIn
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Credentials verified. Continue with LinkedIn to access your workspace and enable auto/manual publishing.
            </p>

            <div className="mt-6 space-y-3">
              {hasLinkedIn && (
                <form
                  action={async () => {
                    'use server';
                    await signIn('linkedin', { redirectTo: nextPath });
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
                    <code className="font-mono">.env.local</code> to enable LinkedIn publishing.
                  </p>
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
          </>
        )}

        <p className="mt-6 text-center text-xs text-slate-500">
          By continuing you agree to the{' '}
          <Link href="/terms" className="underline hover:text-[#2563eb]">Terms</Link> and{' '}
          <Link href="/privacy" className="underline hover:text-[#2563eb]">Privacy Policy</Link>.
        </p>
      </div>
    </main>
  );
}
