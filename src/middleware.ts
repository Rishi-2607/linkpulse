import { NextResponse, type NextRequest } from 'next/server';
import {
  ACCESS_GATE_COOKIE,
  isAccessGateEnabled,
  verifyAccessGateToken,
} from '@/lib/access-gate';

const PUBLIC_PAGE_PREFIXES = ['/', '/login', '/privacy', '/terms'];
const STATIC_PATHS = new Set(['/logo.png', '/icon.png', '/favicon.ico', '/robots.txt', '/sitemap.xml']);

function isPublicPath(pathname: string): boolean {
  if (pathname.startsWith('/_next/') || STATIC_PATHS.has(pathname)) return true;
  if (PUBLIC_PAGE_PREFIXES.includes(pathname)) return true;

  // Infrastructure, QStash HMAC workers, access gate itself, and Auth.js callback/session endpoints
  if (pathname === '/api/health' || pathname === '/api/access-gate') return true;
  if (pathname.startsWith('/api/internal/')) return true;
  if (
    pathname.startsWith('/api/auth/callback/') ||
    pathname === '/api/auth/session' ||
    pathname === '/api/auth/providers' ||
    pathname === '/api/auth/csrf' ||
    pathname === '/api/auth/signout' ||
    pathname === '/api/auth/error'
  ) {
    return true;
  }

  return false;
}

export async function middleware(request: NextRequest) {
  if (!isAccessGateEnabled()) {
    return NextResponse.next();
  }

  const { pathname, search } = request.nextUrl;
  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  const token = request.cookies.get(ACCESS_GATE_COOKIE)?.value;
  const unlocked = await verifyAccessGateToken(token);
  if (unlocked) {
    return NextResponse.next();
  }

  if (pathname.startsWith('/api/')) {
    return NextResponse.json(
      { error: 'Access credentials required. Sign in at /login.' },
      { status: 401 },
    );
  }

  const loginUrl = new URL('/login', request.url);
  loginUrl.searchParams.set('next', `${pathname}${search}`);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
