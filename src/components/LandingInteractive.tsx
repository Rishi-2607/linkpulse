'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  History,
  Image as ImageIcon,
  Menu,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';

export function LandingNavbar() {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-sky-100/80 bg-white/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-900">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-[#2563eb] to-[#0ea5e9] text-white shadow-sm">
            <Sparkles className="h-4 w-4" />
          </span>
          <span>LinkPulse</span>
        </Link>

        <nav className="hidden items-center gap-7 text-sm font-medium text-slate-600 md:flex">
          <a href="#features" className="transition hover:text-[#2563eb]">Features</a>
          <a href="#workflows" className="transition hover:text-[#2563eb]">Workflows</a>
          <a href="#open-source" className="transition hover:text-[#2563eb]">Open Source</a>
          <Link href="/history" className="transition hover:text-[#2563eb]">History</Link>
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          <Link
            href="/login"
            className="rounded-full px-4 py-2 text-sm font-medium text-slate-700 transition hover:text-[#2563eb]"
          >
            Sign In
          </Link>
          <Link
            href="/dashboard"
            className="rounded-full bg-[#2563eb] px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1d4ed8]"
          >
            Get Started Free
          </Link>
        </div>

        <button
          type="button"
          aria-label="Open menu"
          onClick={() => setOpen((prev) => !prev)}
          className="rounded-lg border border-slate-200 p-2 text-slate-700 md:hidden"
        >
          {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>
      </div>

      {open && (
        <div className="border-t border-slate-100 bg-white px-4 py-4 md:hidden">
          <div className="flex flex-col gap-3 text-sm font-medium text-slate-700">
            <a href="#features" onClick={() => setOpen(false)}>Features</a>
            <a href="#workflows" onClick={() => setOpen(false)}>Workflows</a>
            <a href="#open-source" onClick={() => setOpen(false)}>Open Source</a>
            <Link href="/history" onClick={() => setOpen(false)}>History</Link>
            <Link href="/dashboard" className="mt-2 rounded-full bg-[#2563eb] px-4 py-2.5 text-center font-semibold text-white">
              Get Started Free
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}

function CountUpValue({ target, suffix = '', prefix = '' }: { target: number; suffix?: string; prefix?: string }) {
  const [val, setVal] = useState(target);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setVal(target);
      return;
    }
    let current = 0;
    const steps = 24;
    const increment = target / steps;
    const timer = window.setInterval(() => {
      current += increment;
      if (current >= target) {
        setVal(target);
        window.clearInterval(timer);
      } else {
        setVal(Math.floor(current));
      }
    }, 28);
    return () => window.clearInterval(timer);
  }, [target]);

  return (
    <span>
      {prefix}
      {val}
      {suffix}
    </span>
  );
}

export function StatsStrip() {
  const stats = [
    { label: 'Monthly Hosting Cost', prefix: '$', target: 0, suffix: '' },
    { label: 'Legal Trend Sources', prefix: '', target: 5, suffix: '+' },
    { label: 'Token Watchdog Cycle', prefix: '', target: 60, suffix: 'd' },
    { label: 'Open-Source MIT Code', prefix: '', target: 100, suffix: '%' },
  ];

  return (
    <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {stats.map((item) => (
          <div key={item.label} className="card-elevated rounded-2xl p-6 text-center">
            <p className="font-mono text-3xl font-bold tracking-tight text-[#2563eb] sm:text-4xl">
              <CountUpValue target={item.target} prefix={item.prefix} suffix={item.suffix} />
            </p>
            <p className="mt-2 text-xs font-medium text-slate-600 sm:text-sm">{item.label}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

const CAPABILITIES = [
  {
    badge: 'Trend Engine',
    title: 'Multi-Source Tech Radar',
    description:
      'Fetch once every 3 hours from Hacker News, GitHub, Dev.to, Lobste.rs, and official engineering RSS feeds—deduplicated and scored by velocity.',
    icon: TrendingUp,
    mini: [
      { label: 'Next.js Compiler Update', meta: '3 sources · 94 score' },
      { label: 'PostgreSQL Indexing Tips', meta: '2 sources · 81 score' },
      { label: 'Open-Source AI Agents', meta: '2 sources · 77 score' },
    ],
  },
  {
    badge: 'Visual Engine',
    title: 'Zero-Cost Branded Cards + FLUX',
    description:
      'Crisp 1200×627 PNG cards rendered via Satori + Resvg by default—zero API quota, zero typos—with optional Cloudflare Workers AI backgrounds.',
    icon: ImageIcon,
    mini: [
      { label: 'Satori Branded Card', meta: '$0 quota · 1200×627 PNG' },
      { label: 'FLUX.1 Schnell Overlay', meta: '10k Neurons/day free' },
      { label: 'Alt Text Auto-Generated', meta: 'Accessible LinkedIn media' },
    ],
  },
  {
    badge: 'Dual Publishing',
    title: 'Manual Approval or Auto-Publish',
    description:
      'Pick IANA timezone slots with DST handling and deterministic jitter. Drafts generate early so you can approve manually or auto-publish safely.',
    icon: CalendarClock,
    mini: [
      { label: 'Mon / Wed / Fri · 09:30 IST', meta: 'Lead time: 60 min' },
      { label: 'Manual Approval Mode', meta: 'Default · Safe skip' },
      { label: 'Auto-Publish Mode', meta: 'Fallback on safety flags' },
    ],
  },
  {
    badge: 'Posted History',
    title: 'Immutable Archive & Card Re-Render',
    description:
      'Inspect every published, dry-run, skipped, and failed post with LinkedIn permalinks, CSV export, and zero-storage card preview re-rendering.',
    icon: History,
    mini: [
      { label: 'Published · urn:li:share:...', meta: 'View live on LinkedIn' },
      { label: 'Dry Run · Local Preview', meta: 'Zero risk test pass' },
      { label: 'Snapshot Retained', meta: 'Preview lives past 7d TTL' },
    ],
  },
];

export function CapabilitiesCarousel() {
  const [index, setIndex] = useState(0);
  const current = CAPABILITIES[index] ?? CAPABILITIES[0]!;
  const Icon = current.icon;

  return (
    <section id="features" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-xl">
          <span className="inline-block rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-[#2563eb]">
            Platform Capabilities
          </span>
          <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Everything you need for consistent tech posts
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Previous capability"
            onClick={() => setIndex((i) => (i - 1 + CAPABILITIES.length) % CAPABILITIES.length)}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 transition hover:border-[#2563eb] hover:text-[#2563eb]"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Next capability"
            onClick={() => setIndex((i) => (i + 1) % CAPABILITIES.length)}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 transition hover:border-[#2563eb] hover:text-[#2563eb]"
          >
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="card-elevated grid gap-8 rounded-3xl p-6 sm:p-10 md:grid-cols-2">
        <div className="flex flex-col justify-between">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-sky-100 bg-sky-50 px-3 py-1 text-xs font-semibold text-[#2563eb]">
              <Icon className="h-3.5 w-3.5" />
              {current.badge}
            </span>
            <h3 className="mt-4 text-2xl font-bold text-slate-900">{current.title}</h3>
            <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
              {current.description}
            </p>
          </div>
          <div className="mt-8 flex items-center gap-2">
            {CAPABILITIES.map((cap, idx) => (
              <button
                key={cap.title}
                type="button"
                aria-label={`View ${cap.title}`}
                onClick={() => setIndex(idx)}
                className={`h-2 rounded-full transition-all ${
                  idx === index ? 'w-8 bg-[#2563eb]' : 'w-2 bg-slate-200'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Mini animated-style dashboard preview */}
        <div className="rounded-2xl border border-sky-100 bg-gradient-to-br from-[#f0f7ff] to-white p-5">
          <div className="mb-4 flex items-center justify-between text-xs font-mono text-slate-500">
            <span>linkpulse / {current.badge.toLowerCase().replace(/\s+/g, '-')}</span>
            <span className="inline-flex items-center gap-1.5 text-emerald-600">
              <span className="h-2 w-2 rounded-full bg-emerald-500" /> active
            </span>
          </div>
          <div className="space-y-3">
            {current.mini.map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-white px-4 py-3 shadow-xs"
              >
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="h-4 w-4 text-[#0ea5e9]" />
                  <span className="text-sm font-semibold text-slate-800">{row.label}</span>
                </div>
                <span className="text-xs font-mono text-slate-500">{row.meta}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

const WORKFLOWS = [
  {
    persona: 'Solo Full-Stack Developer',
    quote:
      'I review two generated posts in 60 seconds every Monday and Wednesday morning, keep my LinkedIn active with real tech topics, and never spend a dollar.',
    metric: '2 min / week',
  },
  {
    persona: 'Indie Hacker & Open-Source Author',
    quote:
      'Switching on Auto-Publish with safety guardrails and checking Posted History keeps me consistent while shipping product features.',
    metric: '3 posts / week',
  },
  {
    persona: 'Developer Relations Team',
    quote:
      'We forked LinkPulse under MIT, connected our own Neon and QStash keys, and customize branded Satori cards for every engineering release.',
    metric: '$0 hosting',
  },
];

export function WorkflowSlider() {
  const [active, setActive] = useState(0);
  const item = WORKFLOWS[active] ?? WORKFLOWS[0]!;

  return (
    <section id="workflows" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
      <div className="card-elevated rounded-3xl bg-gradient-to-br from-white via-[#f7fbff] to-[#ebf5ff] p-8 sm:p-12">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold uppercase tracking-wider text-[#2563eb] shadow-xs">
            Built For Builders
          </span>
          <div className="flex gap-2">
            {WORKFLOWS.map((w, idx) => (
              <button
                key={w.persona}
                type="button"
                onClick={() => setActive(idx)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  idx === active
                    ? 'bg-[#2563eb] text-white'
                    : 'bg-white text-slate-600 hover:text-[#2563eb]'
                }`}
              >
                {idx + 1}
              </button>
            ))}
          </div>
        </div>
        <blockquote className="mt-6 max-w-3xl text-xl font-semibold leading-relaxed text-slate-900 sm:text-2xl">
          “{item.quote}”
        </blockquote>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-sky-100 pt-5">
          <p className="text-sm font-semibold text-slate-700">{item.persona}</p>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-xs font-mono font-semibold text-emerald-700">
            {item.metric} <ChevronRight className="h-3.5 w-3.5" />
          </span>
        </div>
      </div>
    </section>
  );
}
