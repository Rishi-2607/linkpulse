import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LinkedInApiError } from '@/lib/linkedin/client';

const JOB_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const CONN_ID = '33333333-3333-4333-8333-333333333333';

const mockState = {
  claimResult: [] as Array<Record<string, unknown>>,
  selectResults: [] as Array<Array<Record<string, unknown>>>,
  updates: [] as Array<Record<string, unknown>>,
};

vi.mock('@/lib/qstash', () => ({
  verifyQStashRequest: vi.fn(async () => true),
}));

vi.mock('@/lib/env', () => ({
  isDryRun: vi.fn(() => false),
}));

vi.mock('@/lib/crypto', () => ({
  decryptSecret: vi.fn(() => 'test-access-token'),
}));

vi.mock('@/lib/ai/card', () => ({
  renderBrandCardPng: vi.fn(async () => new Uint8Array([137, 80, 78, 71])),
}));

vi.mock('@/lib/media', () => ({
  loadPostMediaBytes: vi.fn(async () => ({
    bytes: new Uint8Array([255, 216, 255, 224]),
    contentType: 'image/jpeg',
    kind: 'CUSTOM_UPLOAD',
  })),
}));

vi.mock('@/lib/email', () => ({
  sendPublishAlertEmail: vi.fn(async () => undefined),
}));

vi.mock('@/lib/notifications', () => ({
  createNotification: vi.fn(async () => undefined),
}));

const publishLinkedInPostMock = vi.fn();
vi.mock('@/lib/linkedin/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/linkedin/client')>();
  return {
    ...actual,
    publishLinkedInPost: (...args: unknown[]) => publishLinkedInPostMock(...args),
  };
});

vi.mock('@/db', () => ({
  linkedinConnections: { id: 'conn.id', userId: 'conn.userId' },
  postJobs: { id: 'job.id', status: 'job.status' },
  userPreferences: { userId: 'prefs.userId' },
  users: { id: 'user.id' },
  getDb: () => ({
    update: () => ({
      set: (values: Record<string, unknown>) => {
        mockState.updates.push(values);
        return {
          where: () => ({
            returning: async () => mockState.claimResult,
          }),
        };
      },
    }),
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => mockState.selectResults.shift() ?? [],
        }),
      }),
    }),
  }),
}));

import { POST } from '@/app/api/internal/post-publish/route';

function makeRequest(jobId = JOB_ID) {
  return new Request('https://example.com/api/internal/post-publish', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jobId }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockState.updates = [];
  mockState.claimResult = [
    {
      id: JOB_ID,
      userId: USER_ID,
      content: 'Valid plain text post.\n\nSource: https://example.com/a',
      cardHeadline: 'Test headline',
      cardSubtext: 'Test subtext',
      nicheTagsSnapshot: ['nextjs'],
      sourceNamesSnapshot: ['Hacker News'],
      attempts: 0,
    },
  ];
  mockState.selectResults = [
    [{ id: USER_ID, status: 'ACTIVE', email: 'test@example.com' }],
    [{ id: CONN_ID, userId: USER_ID, status: 'ACTIVE', memberUrn: 'urn:li:person:1', encryptedAccessToken: 'enc', encryptionKeyVersion: 'v1' }],
    [{ userId: USER_ID, visibility: 'CONNECTIONS' }],
  ];
});

describe('post-publish worker invariants', () => {
  it('skips duplicate webhook delivery when atomic claim returns empty', async () => {
    mockState.claimResult = [];
    const res = await POST(makeRequest());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.skipped).toBe(true);
    expect(publishLinkedInPostMock).not.toHaveBeenCalled();
  });

  it('auto-pauses job and revokes connection on LinkedIn 401 AUTH_EXPIRED', async () => {
    publishLinkedInPostMock.mockRejectedValueOnce(
      new LinkedInApiError('token revoked', 'AUTH_EXPIRED', 401),
    );
    const res = await POST(makeRequest());
    const body = await res.json();

    expect(body.status).toBe('PAUSED_AUTH_EXPIRED');
    expect(mockState.updates.some((u) => u.status === 'REVOKED')).toBe(true);
    expect(mockState.updates.some((u) => u.status === 'PAUSED_AUTH_EXPIRED')).toBe(true);
  });

  it('returns 429 retryable and resets job to APPROVED on LinkedIn 429 RATE_LIMITED', async () => {
    publishLinkedInPostMock.mockRejectedValueOnce(
      new LinkedInApiError('rate limited', 'RATE_LIMITED', 429, 300),
    );
    const res = await POST(makeRequest());
    const body = await res.json();

    expect(res.status).toBe(429);
    expect(body.retryable).toBe(true);
    expect(mockState.updates.some((u) => u.status === 'APPROVED' && u.nextRetryAt instanceof Date)).toBe(true);
  });

  it('marks job AMBIGUOUS_TIMEOUT on network timeout without auto-retry', async () => {
    publishLinkedInPostMock.mockRejectedValueOnce(
      new LinkedInApiError('timeout after dispatch', 'AMBIGUOUS_TIMEOUT'),
    );
    const res = await POST(makeRequest());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.status).toBe('AMBIGUOUS_TIMEOUT');
    expect(mockState.updates.some((u) => u.status === 'AMBIGUOUS_TIMEOUT')).toBe(true);
  });

  it('publishes zero image bytes when imageModeUsed is TEXT_ONLY', async () => {
    mockState.claimResult = [
      {
        id: JOB_ID,
        userId: USER_ID,
        content: 'Pure text LinkedIn insight.',
        cardHeadline: 'Ignored headline',
        imageModeUsed: 'TEXT_ONLY',
        mediaId: null,
        nicheTagsSnapshot: ['nextjs'],
        sourceNamesSnapshot: ['Custom Topic'],
        attempts: 0,
      },
    ];
    publishLinkedInPostMock.mockResolvedValueOnce({ postUrn: 'urn:li:share:1', dryRun: false });

    const res = await POST(makeRequest());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.renderedCardBytes).toBe(0);
    expect(publishLinkedInPostMock).toHaveBeenCalledWith(
      expect.objectContaining({ imageBytes: undefined }),
    );
  });

  it('uploads stored custom media bytes when mediaId is attached', async () => {
    mockState.claimResult = [
      {
        id: JOB_ID,
        userId: USER_ID,
        content: 'I built LinkPulse!',
        cardHeadline: 'I built LinkPulse',
        imageModeUsed: 'CUSTOM_UPLOAD',
        mediaId: '55555555-5555-4555-8555-555555555555',
        nicheTagsSnapshot: ['open-source'],
        sourceNamesSnapshot: ['Custom Topic'],
        attempts: 0,
      },
    ];
    publishLinkedInPostMock.mockResolvedValueOnce({ postUrn: 'urn:li:share:2', dryRun: false });

    const res = await POST(makeRequest());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.renderedCardBytes).toBe(4);
    expect(publishLinkedInPostMock).toHaveBeenCalledWith(
      expect.objectContaining({ imageContentType: 'image/jpeg' }),
    );
  });
});
