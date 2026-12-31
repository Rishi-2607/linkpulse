export const ACCESS_GATE_COOKIE = 'lp_access_gate';
const GATE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function isAccessGateEnabled(): boolean {
  return Boolean(process.env.APP_LOGIN_USERNAME && process.env.APP_LOGIN_PASSWORD);
}

function getSigningSecret(): string {
  const secret = process.env.AUTH_SECRET ?? process.env.ENCRYPTION_KEY_V1 ?? '';
  if (!secret) {
    throw new Error('AUTH_SECRET or ENCRYPTION_KEY_V1 must be set to sign access gate cookies.');
  }
  return secret;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  let diff = 0;
  for (let i = 0; i < a.byteLength; i += 1) {
    diff |= a[i]! ^ b[i]!;
  }
  return diff === 0;
}

async function sha256Bytes(value: string): Promise<Uint8Array> {
  const buf = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return new Uint8Array(buf);
}

async function hmacSign(payloadB64: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(getSigningSecret()),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(payloadB64));
  return bytesToBase64Url(new Uint8Array(sig));
}

/**
 * Verifies username and password in constant time by comparing SHA-256 digests.
 * Edge-runtime compatible (uses Web Crypto API).
 */
export async function verifyGateCredentials(
  username: string,
  password: string,
): Promise<boolean> {
  const expectedUser = process.env.APP_LOGIN_USERNAME;
  const expectedPass = process.env.APP_LOGIN_PASSWORD;
  if (!expectedUser || !expectedPass) return false;

  const [userHash, expectedUserHash, passHash, expectedPassHash] = await Promise.all([
    sha256Bytes(username.trim()),
    sha256Bytes(expectedUser),
    sha256Bytes(password),
    sha256Bytes(expectedPass),
  ]);

  const userOk = constantTimeEqual(userHash, expectedUserHash);
  const passOk = constantTimeEqual(passHash, expectedPassHash);
  return userOk && passOk;
}

export async function createAccessGateToken(
  username: string,
  nowMs = Date.now(),
): Promise<string> {
  const payload = JSON.stringify({
    u: username,
    iat: nowMs,
    exp: nowMs + GATE_TTL_MS,
  });
  const payloadB64 = bytesToBase64Url(encoder.encode(payload));
  const sigB64 = await hmacSign(payloadB64);
  return `${payloadB64}.${sigB64}`;
}

export async function verifyAccessGateToken(
  token: string | null | undefined,
  nowMs = Date.now(),
): Promise<boolean> {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;

  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return false;

  try {
    const expectedSigB64 = await hmacSign(payloadB64);
    if (!constantTimeEqual(encoder.encode(sigB64), encoder.encode(expectedSigB64))) {
      return false;
    }

    const parsed = JSON.parse(decoder.decode(base64UrlToBytes(payloadB64))) as {
      u?: string;
      exp?: number;
    };
    if (typeof parsed.exp !== 'number' || parsed.exp <= nowMs) return false;
    if (process.env.APP_LOGIN_USERNAME && parsed.u !== process.env.APP_LOGIN_USERNAME) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function getAccessGateCookieOptions() {
  return {
    name: ACCESS_GATE_COOKIE,
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: Math.floor(GATE_TTL_MS / 1000),
  };
}
