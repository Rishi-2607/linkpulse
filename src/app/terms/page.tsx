import { LandingNavbar } from '@/components/LandingInteractive';

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900">
      <LandingNavbar />
      <main className="mx-auto max-w-3xl px-6 py-16">
        <h1 className="text-3xl font-extrabold tracking-tight">Terms of Service</h1>
        <div className="mt-6 space-y-5 text-sm leading-relaxed text-slate-700">
          <section>
            <h2 className="text-base font-bold text-slate-900">1. Open-Source Software</h2>
            <p className="mt-1">
              LinkPulse is provided &quot;as is&quot; under the MIT License without warranty of any kind.
            </p>
          </section>
          <section>
            <h2 className="text-base font-bold text-slate-900">2. Content Responsibility</h2>
            <p className="mt-1">
              You are responsible for reviewing and owning the accuracy of any post published to your
              LinkedIn profile. We strongly recommend keeping Manual Approval mode enabled.
            </p>
          </section>
          <section>
            <h2 className="text-base font-bold text-slate-900">3. Acceptable Use</h2>
            <p className="mt-1">
              Do not use LinkPulse for spam, harassment, impersonation, or violating LinkedIn&apos;s API terms.
              Posting frequency is capped per account to protect member safety and shared API quotas.
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
