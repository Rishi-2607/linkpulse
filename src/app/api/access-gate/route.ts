import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { z } from 'zod';
import {
  ACCESS_GATE_COOKIE,
  createAccessGateToken,
  getAccessGateCookieOptions,
  isAccessGateEnabled,
  verifyAccessGateToken,
  verifyGateCredentials,
} from '@/lib/access-gate';

const loginSchema = z.object({
  username: z.string().min(1).max(120),
  password: z.string().min(1).max(200),
});

export async function GET() {
  if (!isAccessGateEnabled()) {
    return NextResponse.json({ enabled: false, unlocked: true });
  }
  const store = await cookies();
  const token = store.get(ACCESS_GATE_COOKIE)?.value;
  const unlocked = await verifyAccessGateToken(token);
  return NextResponse.json({ enabled: true, unlocked });
}

export async function POST(request: Request) {
  if (!isAccessGateEnabled()) {
    return NextResponse.json({ ok: true, enabled: false });
  }

  const parsed = loginSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Enter both username and password.' }, { status: 400 });
  }

  const valid = await verifyGateCredentials(parsed.data.username, parsed.data.password);
  if (!valid) {
    return NextResponse.json({ error: 'Invalid username or password.' }, { status: 401 });
  }

  const token = await createAccessGateToken(process.env.APP_LOGIN_USERNAME!);
  const opts = getAccessGateCookieOptions();
  const res = NextResponse.json({ ok: true });
  res.cookies.set(opts.name, token, {
    httpOnly: opts.httpOnly,
    sameSite: opts.sameSite,
    secure: opts.secure,
    path: opts.path,
    maxAge: opts.maxAge,
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ACCESS_GATE_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  return res;
}
