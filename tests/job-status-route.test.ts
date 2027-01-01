import { beforeEach, describe, expect, it, vi } from 'vitest';

const JOB_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';

const mockState = {
  authUserId: USER_ID as string | null,
  selectResult: [] as Array<Record<string, unknown>>,
  updateResult: [] as Array<Record<string, unknown>>,
  enqueueResult: { queued: true, mode: 'local' as const },
};

vi.mock('@/lib/auth-session', () => ({
  getAuthenticatedUserId: vi.fn(async () => mockState.authUserId),
}));

vi.mock('@/lib/qstash', () => ({
  enqueueInternalJob: vi.fn(async () => mockState.enqueueResult),
}));

vi.mock('@/lib/crypto', () => ({
  decryptSecret: vi.fn(() => 'secret'),
}));

vi.mock('@/lib/ai/image', () => ({
  generatePostVisual: vi.fn(async () => null),
}));

vi.mock('@/lib/media', () => ({
  savePostMedia: vi.fn(async () => ({ id: 'media-1' })),
}));

vi.mock('@/db', () => ({
  postJobs: { id: 'job.id', userId: 'job.userId' },
  postMedia: { id: 'media.id', userId: 'media.userId' },
  userAiCredentials: { userId: 'cred.userId', provider: 'cred.provider' },
  userPreferences: { userId: 'pref.userId' },
  getDb: () => ({
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => mockState.selectResult,
        }),
      }),
    }),
    update: () => ({
      set: () => ({
        where: () => ({
          returning: async () => mockState.updateResult,
        }),
      }),
    }),
  }),
}));

import { GET, PATCH } from '@/app/api/jobs/[id]/route';

beforeEach(() => {
  vi.clearAllMocks();
  mockState.authUserId = USER_ID;
  mockState.selectResult = [
    {
      id: JOB_ID,
      userId: USER_ID,
      status: 'PUBLISHED',
      linkedinPostUrn: 'urn:li:share:1234567890',
      isDryRun: false,
      mediaId: null,
      imageModeUsed: 'CARD',
      requestedImageMode: 'CARD',
      imageUrl: null,
      cardHeadline: 'Launch post',
      scheduledForUtc: new Date(),
    },
  ];
  mockState.updateResult = [
    {
      ...mockState.selectResult[0],
      status: 'APPROVED',
      linkedinPostUrn: null,
    },
  ];
});

describe('/api/jobs/[id]', () => {
  it('returns 401 for unauthenticated GET requests', async () => {
    mockState.authUserId = null;
    const res = await GET(new Request(`https://example.com/api/jobs/${JOB_ID}`), {
      params: Promise.resolve({ id: JOB_ID }),
    });
    expect(res.status).toBe(401);
  });

  it('returns 404 when job does not exist for GET', async () => {
    mockState.selectResult = [];
    const res = await GET(new Request(`https://example.com/api/jobs/${JOB_ID}`), {
      params: Promise.resolve({ id: JOB_ID }),
    });
    expect(res.status).toBe(404);
  });

  it('returns job status with clickable LinkedIn permalink when published live', async () => {
    const res = await GET(new Request(`https://example.com/api/jobs/${JOB_ID}`), {
      params: Promise.resolve({ id: JOB_ID }),
    });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.job.status).toBe('PUBLISHED');
    expect(body.job.permalink).toBe(
      `https://www.linkedin.com/feed/update/${encodeURIComponent('urn:li:share:1234567890')}/`,
    );
    expect(body.job.imageUrl).toBe(`/api/jobs/${JOB_ID}/card-preview`);
  });

  it('returns null permalink for dry-run published posts', async () => {
    mockState.selectResult = [
      {
        ...mockState.selectResult[0],
        linkedinPostUrn: 'urn:li:share:dryrun-123',
        isDryRun: true,
      },
    ];
    const res = await GET(new Request(`https://example.com/api/jobs/${JOB_ID}`), {
      params: Promise.resolve({ id: JOB_ID }),
    });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.job.permalink).toBeNull();
  });

  it('returns enqueueMode on publish_now PATCH', async () => {
    const req = new Request(`https://example.com/api/jobs/${JOB_ID}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'publish_now' }),
    });
    const res = await PATCH(req, { params: Promise.resolve({ id: JOB_ID }) });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.enqueueMode).toBe('local');
  });
});
