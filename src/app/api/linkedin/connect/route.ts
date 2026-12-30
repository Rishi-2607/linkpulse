import { NextResponse } from 'next/server';
import { getAppUrl } from '@/lib/env';

/**
 * Single LinkedIn OAuth flow: app login already grants publishing scopes
 * (`openid profile email w_member_social`). Redirect legacy connect links to /login.
 */
export async function GET() {
  return NextResponse.redirect(`${getAppUrl()}/login`);
}
