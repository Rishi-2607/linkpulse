'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  CalendarClock,
  History,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Settings,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { signOut } from 'next-auth/react';
import NotificationBell from '@/components/NotificationBell';

interface LinkedInStatus {
  connected: boolean;
  displayName: string | null;
  status: string | null;
  daysLeft: number | null;
}

const NAV_ITEMS = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/queue', label: 'Approval Queue', icon: ListChecks },
  { href: '/history', label: 'Posted History', icon: History },
  { href: '/trends', label: 'Trends', icon: TrendingUp },
  { href: '/schedule', label: 'Schedule', icon: CalendarClock },
  { href: '/settings', label: 'Settings', icon: Settings },
];

export default function AppShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [liStatus, setLiStatus] = useState<LinkedInStatus | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/linkedin/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: LinkedInStatus | null) => {
        if (active && d) setLiStatus(d);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const isHealthy = liStatus?.connected && (liStatus.daysLeft ?? 0) > 7;

  return (
    <div className="min-h-screen bg-[#f8fafc] text-[#0f172a]">
      {/* Desktop Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex h-16 items-center justify-between border-b border-slate-100 px-5">
          <Link href="/" className="flex items-center gap-2.5 font-bold tracking-tight text-slate-900">
            <img
              src="/logo.png"
              alt="LinkPulse logo"
              className="h-8 w-8 rounded-xl object-cover shadow-sm"
            />
            <span>LinkPulse</span>
          </Link>
          <NotificationBell />
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'bg-[#eff6ff] text-[#2563eb] shadow-xs'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <item.icon className={`h-4 w-4 ${active ? 'text-[#2563eb]' : 'text-slate-400'}`} />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="m-3 space-y-2">
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 text-xs">
            {liStatus === null ? (
              <p className="text-slate-500">Checking LinkedIn...</p>
            ) : liStatus.connected ? (
              <>
                <div className="flex items-center gap-2">
                  <span
                    className={`h-2 w-2 rounded-full ${isHealthy ? 'bg-emerald-500' : 'bg-amber-500'}`}
                  />
                  <span className="truncate font-semibold text-slate-900">
                    {liStatus.displayName ?? 'LinkedIn'}
                  </span>
                </div>
                <p className="mt-1 font-mono text-[11px] text-slate-600">
                  {liStatus.daysLeft ?? 0}d left · {isHealthy ? 'Login & Publish' : 'Refresh soon'}
                </p>
                {!isHealthy && (
                  <Link
                    href="/login?linkedin=1&next=/settings"
                    className="mt-1.5 inline-block font-semibold text-amber-700 hover:underline"
                  >
                    Refresh LinkedIn Login →
                  </Link>
                )}
              </>
            ) : (
              <>
                <p className="font-semibold text-slate-800">Not signed in</p>
                <Link
                  href="/login"
                  className="mt-1 inline-block font-semibold text-[#2563eb] hover:underline"
                >
                  Sign in with LinkedIn →
                </Link>
              </>
            )}
          </div>

          <div className="rounded-xl border border-sky-100 bg-gradient-to-br from-[#eff6ff] to-[#f0f9ff] p-3 text-xs">
            <div className="flex items-center justify-between">
              <Link
                href="/onboarding"
                className="font-semibold text-[#2563eb] hover:underline"
              >
                Setup Wizard →
              </Link>
              {liStatus?.connected && (
                <button
                  type="button"
                  onClick={async () => {
                    await fetch('/api/access-gate', { method: 'DELETE' }).catch(() => {});
                    void signOut({ callbackUrl: '/login' });
                  }}
                  className="inline-flex items-center gap-1 font-medium text-slate-500 hover:text-rose-600"
                >
                  <LogOut className="h-3 w-3" /> Sign out
                </button>
              )}
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile Header */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white/90 px-4 backdrop-blur lg:hidden">
        <Link href="/" className="flex items-center gap-2 font-bold text-slate-900">
          <img
            src="/logo.png"
            alt="LinkPulse logo"
            className="h-7 w-7 rounded-lg object-cover shadow-sm"
          />
          LinkPulse
        </Link>
        <div className="flex items-center gap-2">
          <NotificationBell compact />
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            className="rounded-lg border border-slate-200 p-2 text-slate-700"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {mobileOpen && (
        <div className="fixed inset-0 top-14 z-20 bg-white p-4 lg:hidden">
          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium ${
                    active ? 'bg-[#eff6ff] text-[#2563eb]' : 'text-slate-700'
                  }`}
                >
                  <item.icon className="h-4 w-4" />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>
      )}

      {/* Main Content */}
      <main className="lg:pl-60">
        <div className="mx-auto max-w-[1440px] px-5 py-7 sm:px-8 lg:px-10">
          <div className="mb-7">
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">{title}</h1>
            {subtitle && <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{subtitle}</p>}
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
