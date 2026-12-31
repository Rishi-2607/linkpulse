import { beforeEach, describe, expect, it } from 'vitest';
import {
  createAccessGateToken,
  isAccessGateEnabled,
  verifyAccessGateToken,
  verifyGateCredentials,
} from '@/lib/access-gate';

beforeEach(() => {
  process.env.AUTH_SECRET = 'unit-test-secret-key-for-access-gate-hmac-12345';
  process.env.APP_LOGIN_USERNAME = 'Linkpulsing';
  process.env.APP_LOGIN_PASSWORD = 'test-password-123';
});

describe('access gate credentials and cookie signing', () => {
  it('enables gate only when both username and password env vars are set', () => {
    expect(isAccessGateEnabled()).toBe(true);
    delete process.env.APP_LOGIN_PASSWORD;
    expect(isAccessGateEnabled()).toBe(false);
  });

  it('verifies matching credentials and rejects mismatches', async () => {
    expect(await verifyGateCredentials('Linkpulsing', 'test-password-123')).toBe(true);
    expect(await verifyGateCredentials('linkpulsing', 'test-password-123')).toBe(false);
    expect(await verifyGateCredentials('Linkpulsing', 'wrong')).toBe(false);
    expect(await verifyGateCredentials('other', 'test-password-123')).toBe(false);
  });

  it('signs valid tokens and rejects tampered or expired tokens', async () => {
    const now = Date.now();
    const token = await createAccessGateToken('Linkpulsing', now);

    expect(await verifyAccessGateToken(token, now + 1000)).toBe(true);
    expect(await verifyAccessGateToken(`${token}x`, now + 1000)).toBe(false);
    expect(await verifyAccessGateToken(token, now + 8 * 24 * 60 * 60 * 1000)).toBe(false);
    expect(await verifyAccessGateToken(null)).toBe(false);
  });
});
