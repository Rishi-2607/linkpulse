import { isDryRun } from '@/lib/env';
import { uploadImageToLinkedIn } from './images';

const LINKEDIN_SCOPES = ['openid', 'profile', 'email', 'w_member_social'];

export type LinkedInErrorKind =
  | 'AUTH_EXPIRED'
  | 'RATE_LIMITED'
  | 'RETRYABLE_SERVER'
  | 'AMBIGUOUS_TIMEOUT'
  | 'BAD_REQUEST';

export class LinkedInApiError extends Error {
  constructor(
    message: string,
    public readonly kind: LinkedInErrorKind,
    public readonly statusCode?: number,
    public readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'LinkedInApiError';
  }
}

export interface LinkedInTokenResult {
  accessToken: string;
  expiresAt: Date;
  scopes: string[];
  idToken?: string;
}

export interface LinkedInProfile {
  memberUrn: string;
  name: string;
  email?: string;
  avatarUrl?: string;
}

export function buildLinkedInAuthUrl(state: string): string {
  const clientId = process.env.LINKEDIN_CLIENT_ID;
  const redirectUri = process.env.LINKEDIN_REDIRECT_URI;
  if (!clientId || !redirectUri) {
    throw new Error('LINKEDIN_CLIENT_ID and LINKEDIN_REDIRECT_URI must be configured.');
  }

  const url = new URL('https://www.linkedin.com/oauth/v2/authorization');
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('state', state);
  url.searchParams.set('scope', LINKEDIN_SCOPES.join(' '));
  return url.toString();
}

export async function exchangeLinkedInCode(code: string): Promise<LinkedInTokenResult> {
  const clientId = process.env.LINKEDIN_CLIENT_ID;
  const clientSecret = process.env.LINKEDIN_CLIENT_SECRET;
  const redirectUri = process.env.LINKEDIN_REDIRECT_URI;

  if (!clientId || !clientSecret || !redirectUri) {
    throw new Error('LinkedIn OAuth environment variables are missing.');
  }

  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
    client_id: clientId,
    client_secret: clientSecret,
  });

  const res = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(15_000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new LinkedInApiError(
      `Token exchange failed (${res.status}): ${errText.slice(0, 300)}`,
      res.status >= 500 ? 'RETRYABLE_SERVER' : 'BAD_REQUEST',
      res.status,
    );
  }

  const data = (await res.json()) as {
    access_token: string;
    expires_in: number;
    scope?: string;
    id_token?: string;
  };

  return {
    accessToken: data.access_token,
    expiresAt: new Date(Date.now() + data.expires_in * 1000),
    scopes: data.scope ? data.scope.split(/[,\s]+/).filter(Boolean) : LINKEDIN_SCOPES,
    idToken: data.id_token,
  };
}

export async function fetchLinkedInProfile(accessToken: string): Promise<LinkedInProfile> {
  const res = await fetch('https://api.linkedin.com/v2/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(10_000),
  });

  if (res.status === 401) {
    throw new LinkedInApiError('LinkedIn access token unauthorized.', 'AUTH_EXPIRED', 401);
  }
  if (!res.ok) {
    throw new LinkedInApiError(
      `LinkedIn userinfo failed (${res.status}).`,
      res.status >= 500 ? 'RETRYABLE_SERVER' : 'BAD_REQUEST',
      res.status,
    );
  }

  const data = (await res.json()) as {
    sub: string;
    name?: string;
    email?: string;
    picture?: string;
  };

  return {
    memberUrn: `urn:li:person:${data.sub}`,
    name: data.name ?? 'LinkedIn Member',
    email: data.email,
    avatarUrl: data.picture,
  };
}

export async function publishLinkedInPost(params: {
  accessToken: string;
  authorUrn: string;
  commentary: string;
  visibility?: 'PUBLIC' | 'CONNECTIONS';
  imageBytes?: Uint8Array;
  imageContentType?: 'image/png' | 'image/jpeg';
  altText?: string;
}): Promise<{ postUrn: string; dryRun: boolean }> {
  if (isDryRun()) {
    return {
      postUrn: `urn:li:share:dryrun-${Date.now()}`,
      dryRun: true,
    };
  }

  const apiVersion = process.env.LINKEDIN_API_VERSION ?? '202610';

  let imageUrn: string | undefined;
  if (params.imageBytes && params.imageContentType) {
    imageUrn = await uploadImageToLinkedIn({
      accessToken: params.accessToken,
      ownerUrn: params.authorUrn,
      imageBytes: params.imageBytes,
      contentType: params.imageContentType,
      apiVersion,
    });
  }

  const payload: Record<string, unknown> = {
    author: params.authorUrn,
    commentary: params.commentary,
    visibility: params.visibility ?? 'CONNECTIONS',
    distribution: {
      feedDistribution: 'MAIN_FEED',
      targetEntities: [],
      thirdPartyDistributionChannels: [],
    },
    lifecycleState: 'PUBLISHED',
    isReshareDisabledByAuthor: false,
  };

  if (imageUrn) {
    payload.content = {
      media: {
        id: imageUrn,
        altText: params.altText?.slice(0, 300) ?? 'Tech trend visual generated by LinkPulse',
      },
    };
  }

  let res: Response;
  try {
    res = await fetch('https://api.linkedin.com/rest/posts', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        'Content-Type': 'application/json',
        'LinkedIn-Version': apiVersion,
        'X-Restli-Protocol-Version': '2.0.0',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (err) {
    // CRITICAL: A timeout after dispatching POST may still have been accepted by LinkedIn.
    // Surface AMBIGUOUS_TIMEOUT so the caller NEVER blindly auto-retries and double-posts.
    throw new LinkedInApiError(
      `Network timeout while publishing to LinkedIn: ${err instanceof Error ? err.message : String(err)}`,
      'AMBIGUOUS_TIMEOUT',
    );
  }

  if (res.status === 401) {
    throw new LinkedInApiError('LinkedIn token expired or revoked.', 'AUTH_EXPIRED', 401);
  }

  if (res.status === 429) {
    const retryAfterHeader = res.headers.get('Retry-After');
    const retryAfterSeconds = retryAfterHeader ? Number.parseInt(retryAfterHeader, 10) : 900;
    throw new LinkedInApiError(
      'LinkedIn rate limit reached (HTTP 429).',
      'RATE_LIMITED',
      429,
      Number.isFinite(retryAfterSeconds) ? retryAfterSeconds : 900,
    );
  }

  if (res.status >= 500) {
    throw new LinkedInApiError(
      `LinkedIn server error (${res.status}).`,
      'RETRYABLE_SERVER',
      res.status,
    );
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new LinkedInApiError(
      `LinkedIn Posts API rejected payload (${res.status}): ${errText.slice(0, 400)}`,
      'BAD_REQUEST',
      res.status,
    );
  }

  const postUrn = res.headers.get('x-restli-id') ?? `urn:li:share:unknown-${Date.now()}`;
  return { postUrn, dryRun: false };
}
