import Link from 'next/link';
import { LandingNavbar } from '@/components/LandingInteractive';

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900">
      <LandingNavbar />
      <main className="mx-auto max-w-3xl px-6 py-16">
        <h1 className="text-3xl font-extrabold tracking-tight">Privacy Policy</h1>
        <div className="mt-6 space-y-5 text-sm leading-relaxed text-slate-700">
          <p>
            <strong>LinkPulse</strong> is an open-source tool designed to minimize data collection and
            never scrape LinkedIn.
          </p>
          <section>
            <h2 className="text-base font-bold text-slate-900">1. Data We Store</h2>
            <p className="mt-1">
              We store your login email/name, preferences, schedules, encrypted LinkedIn OAuth access token
              (AES-256-GCM), optional encrypted BYOK AI keys, and generated post drafts/history snapshots.
            </p>
          </section>
          <section>
            <h2 className="text-base font-bold text-slate-900">2. AI Providers & BYOK</h2>
            <p className="mt-1">
              When using shared free-tier AI keys (e.g., Google Gemini AI Studio free tier), inputs may be
              subject to the provider&apos;s free-tier data terms. Add your own key in Settings (BYOK) or
              self-host LinkPulse for isolated processing.
            </p>
          </section>
          <section>
            <h2 className="text-base font-bold text-slate-900">3. Media Retention & Deletion</h2>
            <p className="mt-1">
              Generated PNG images stored in Supabase Storage are deleted automatically 7 days after publish.
              Lightweight text/theme metadata stays in Postgres solely so your Posted History previews continue working.
              You can disconnect LinkedIn or permanently delete your account anytime inside{' '}
              <Link href="/settings" className="text-[#2563eb] underline">Settings</Link>.
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
