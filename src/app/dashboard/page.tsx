import Link from 'next/link';
import { and, desc, eq, sql } from 'drizzle-orm';
import { CalendarClock, CheckCircle2, History, ShieldAlert, Sparkles } from 'lucide-react';
import AppShell from '@/components/AppShell';
import { getDb, linkedinConnections, postJobs, schedules } from '@/db';
import { getAuthenticatedUserId } from '@/lib/auth-session';
import { aggregateTrendingTopics } from '@/lib/trends';
import { buildLinkedInPermalink } from '@/lib/linkedin/permalink';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const userId = await getAuthenticatedUserId();

  let tokenDaysLeft: number | null = null;
  let tokenStatus: string | null = null;
  let nextSlotText = 'Not scheduled yet';
  let publishedCount = 0;
  let pendingApprovalCount = 0;
  let recentHistory: Array<{
    id: string;
    cardHeadline: string | null;
    status: string;
    isDryRun: boolean;
    publishedAt: Date | null;
    createdAt: Date;
    linkedinPostUrn: string | null;
  }> = [];

  if (userId && process.env.DATABASE_URL) {
    try {
      const db = getDb();
      const [conn] = await db
        .select()
        .from(linkedinConnections)
        .where(eq(linkedinConnections.userId, userId))
        .limit(1);

      if (conn) {
        tokenDaysLeft = Math.max(
          0,
          Math.ceil((conn.expiresAt.getTime() - Date.now()) / (1000 * 60 * 60 * 24)),
        );
        tokenStatus = conn.status;
      }

      const [nextSched] = await db
        .select()
        .from(schedules)
        .where(eq(schedules.userId, userId))
        .orderBy(schedules.nextRunAtUtc)
        .limit(1);
      if (nextSched) {
        nextSlotText = `${nextSched.localTime} ${nextSched.timezone}`;
      }

      const [pubRow] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(postJobs)
        .where(and(eq(postJobs.userId, userId), eq(postJobs.status, 'PUBLISHED')));
      publishedCount = pubRow?.count ?? 0;

      const [pendingRow] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(postJobs)
        .where(and(eq(postJobs.userId, userId), eq(postJobs.status, 'AWAITING_APPROVAL')));
      pendingApprovalCount = pendingRow?.count ?? 0;

      const jobs = await db
        .select({
          id: postJobs.id,
          cardHeadline: postJobs.cardHeadline,
          status: postJobs.status,
          isDryRun: postJobs.isDryRun,
          publishedAt: postJobs.publishedAt,
          createdAt: postJobs.createdAt,
          linkedinPostUrn: postJobs.linkedinPostUrn,
        })
        .from(postJobs)
        .where(eq(postJobs.userId, userId))
        .orderBy(desc(postJobs.createdAt))
        .limit(5);

      recentHistory = jobs;
    } catch {
      // Render gracefully if DB is unconfigured in local preview
    }
  }

  const topics = await aggregateTrendingTopics().catch(() => []);

  return (
    <AppShell
      title="Dashboard"
      subtitle="Overview of your LinkedIn connection, upcoming schedule, posted history, and live tech trends."
    >
      {tokenDaysLeft !== null && tokenDaysLeft <= 7 && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-900">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="h-5 w-5 text-amber-600" />
            <span>
              LinkedIn token {tokenDaysLeft === 0 ? 'expired' : `expires in ${tokenDaysLeft} day(s)`}. Reconnect to keep publishing running.
            </span>
          </div>
          <Link
            href="/login?linkedin=1&next=/dashboard"
            className="rounded-full bg-amber-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
          >
            Refresh LinkedIn Login
          </Link>
        </div>
      )}

      {/* KPI Strip */}
      <section className="grid gap-4 md:grid-cols-3">
        <div className="card-elevated rounded-2xl p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            LinkedIn Token
          </p>
          <p className="mt-2 font-mono text-2xl font-bold text-[#2563eb]">
            {tokenDaysLeft !== null ? `${tokenDaysLeft}d left` : 'Not linked'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {tokenStatus ?? '60-day watchdog activates after connect'}
          </p>
        </div>

        <div className="card-elevated rounded-2xl p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Next Scheduled Slot
          </p>
          <p className="mt-2 flex items-center gap-2 text-lg font-bold text-slate-900">
            <CalendarClock className="h-5 w-5 text-[#0ea5e9]" />
            {nextSlotText}
          </p>
          <Link href="/schedule" className="mt-1 inline-block text-xs font-semibold text-[#2563eb] hover:underline">
            Manage schedule →
          </Link>
        </div>

        <div className="card-elevated rounded-2xl p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Posts Published
          </p>
          <p className="mt-2 flex items-center gap-2 font-mono text-2xl font-bold text-emerald-600">
            <CheckCircle2 className="h-5 w-5" />
            {publishedCount}
          </p>
          <div className="mt-1 flex items-center justify-between text-xs">
            <Link href="/history" className="font-semibold text-[#2563eb] hover:underline">
              Posted history →
            </Link>
            {pendingApprovalCount > 0 && (
              <Link href="/queue" className="rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-700">
                {pendingApprovalCount} pending
              </Link>
            )}
          </div>
        </div>
      </section>

      {/* Recent Posted History Mini-Feed */}
      <section className="mt-8 grid gap-6 lg:grid-cols-5">
        <div className="card-elevated rounded-2xl p-6 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <History className="h-4 w-4 text-[#2563eb]" /> Recent Posted History
            </h2>
            <Link href="/history" className="text-xs font-semibold text-[#2563eb] hover:underline">
              See all
            </Link>
          </div>
          {recentHistory.length === 0 ? (
            <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-5 text-center text-xs text-slate-500">
              <p>No posts recorded yet.</p>
              <Link
                href="/queue"
                className="mt-3 inline-flex items-center gap-1 rounded-full bg-[#2563eb] px-4 py-1.5 font-semibold text-white"
              >
                <Sparkles className="h-3 w-3" /> Open Queue
              </Link>
            </div>
          ) : (
            <ul className="mt-4 space-y-3">
              {recentHistory.map((item) => {
                const permalink = buildLinkedInPermalink(item.linkedinPostUrn, item.isDryRun);
                return (
                  <li key={item.id} className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-900">
                        {item.cardHeadline ?? 'Untitled draft'}
                      </p>
                      <span className="shrink-0 rounded-full bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                        {item.isDryRun ? 'DRY_RUN' : item.status}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-xs text-slate-500">
                      <span>{(item.publishedAt ?? item.createdAt).toISOString().slice(0, 10)}</span>
                      {permalink && (
                        <a href={permalink} target="_blank" rel="noreferrer" className="text-[#2563eb] hover:underline">
                          LinkedIn ↗
                        </a>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Live Trend Pool */}
        <div className="card-elevated rounded-2xl p-6 lg:col-span-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">
              Live Tech Trend Pool ({topics.length})
            </h2>
            <Link href="/trends" className="text-xs font-semibold text-[#2563eb] hover:underline">
              Explore all →
            </Link>
          </div>
          {topics.length === 0 ? (
            <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
              Upstream trend feeds are temporarily unreachable or offline. Try <code className="font-mono">GET /api/trends</code> once online.
            </p>
          ) : (
            <div className="mt-4 space-y-2.5">
              {topics.slice(0, 6).map((topic) => (
                <article
                  key={topic.canonicalUrl}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-4 py-3 transition hover:border-sky-200 hover:bg-sky-50/40"
                >
                  <div className="min-w-0 flex-1">
                    <a
                      href={topic.canonicalUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="block truncate text-sm font-semibold text-slate-900 hover:text-[#2563eb]"
                    >
                      {topic.title}
                    </a>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {topic.sources.map((s) => s.name).join(' · ')} ·{' '}
                      <span className="text-[#0284c7]">{topic.nicheTags.join(', ')}</span>
                    </p>
                  </div>
                  <span className="rounded-full bg-white px-2.5 py-1 font-mono text-xs font-semibold text-[#2563eb] shadow-xs">
                    {topic.score}
                  </span>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>
    </AppShell>
  );
}
