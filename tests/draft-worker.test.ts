import { beforeEach, describe, expect, it, vi } from 'vitest';

const JOB_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const TOPIC_ID = '33333333-3333-4333-8333-333333333333';

const mockState = {
  approvalMode: 'MANUAL' as 'MANUAL' | 'AUTO',
  claimedOverrides: {} as Record<string, unknown>,
  updates: [] as Array<Record<string, unknown>>,
  insertedTopics: [] as Array<Record<string, unknown>>,
};

const enqueueMock = vi.fn(async () => ({ queued: true, messageId: 'msg-1' }));

vi.mock('@/lib/qstash', () => ({
  verifyQStashRequest: vi.fn(async () => true),
  enqueueInternalJob: (...args: unknown[]) => enqueueMock(...(args as [])),
}));

vi.mock('@/lib/notifications', () => ({
  createNotification: vi.fn(async () => undefined),
}));

vi.mock('@/lib/trends', () => ({
  aggregateTrendingTopics: vi.fn(async () => []),
}));

vi.mock('@/lib/media', () => ({
  savePostMedia: vi.fn(async () => ({ id: '44444444-4444-4444-8444-444444444444', contentType: 'image/png', byteSize: 4, url: '/api/media/44444444-4444-4444-8444-444444444444' })),
}));

vi.mock('@/lib/ai/image', () => ({
  generatePostVisual: vi.fn(async () => null),
}));

vi.mock('@/lib/ai/text', () => ({
  generatePostDraft: vi.fn(async (input: { topicUrl?: string | null; postFormat?: string }) => ({
    draft: {
      hook: 'Next.js shipped a major compiler speed update today.',
      body: 'Incremental builds in large App Router repos are noticeably faster with zero config changes required for existing teams.',
      cta: 'Are you upgrading this sprint?',
      hashtags: ['#NextJS', '#WebDev'],
      cardHeadline: 'Faster Next.js Compiler',
      cardSubtext: 'Zero-config incremental build wins.',
      imagePrompt: 'Minimalist geometric editorial tech illustration dark slate background no text',
      altText: 'Branded card highlighting Next.js compiler speed improvements',
      safetyCheck: { containsUnverifiedClaim: false, tone: input.postFormat ?? 'informative' },
    },
    providerUsed: 'groq',
    qualityIssues: [],
    usedUrl: input.topicUrl ?? null,
  })),
}));

vi.mock('@/db', () => ({
  linkedinConnections: { userId: 'conn.userId' },
  userAiCredentials: { userId: 'cred.userId' },
  postJobs: { id: 'job.id', userId: 'job.userId', status: 'job.status', topicId: 'job.topicId', createdAt: 'job.createdAt', updatedAt: 'job.updatedAt', sourceUrlSnapshot: 'job.sourceUrlSnapshot', postFormatUsed: 'job.postFormatUsed' },
  trendTopics: { id: 'topic.id', canonicalUrl: 'topic.canonicalUrl', expiresAt: 'topic.expiresAt', score: 'topic.score' },
  userPreferences: { userId: 'prefs.userId' },
  users: { id: 'user.id' },
  getDb: () => ({
    update: () => ({
      set: (values: Record<string, unknown>) => {
        mockState.updates.push(values);
        return {
          where: () => ({
            returning: async () => [
              {
                id: JOB_ID,
                userId: USER_ID,
                topicId: null,
                topicKind: 'TRENDING',
                mediaId: null,
                customNotes: null,
                postFormatRequested: 'RANDOM',
                approvalModeOverride: null,
                requestedImageMode: 'CARD',
                sourceTitleSnapshot: null,
                sourceUrlSnapshot: null,
                sourceNamesSnapshot: [],
                nicheTagsSnapshot: [],
                scheduledForUtc: new Date('2026-12-31T09:30:00Z'),
                attempts: 0,
                ...mockState.claimedOverrides,
              },
            ],
          }),
        };
      },
    }),
    insert: () => ({
      values: (values: Record<string, unknown>) => {
        mockState.insertedTopics.push(values);
        return {
          onConflictDoUpdate: () => ({
            returning: async () => [
              {
                id: TOPIC_ID,
                canonicalUrl: values.canonicalUrl,
                title: values.title,
                summary: values.summary,
                sources: values.sources,
                nicheTags: values.nicheTags,
              },
            ],
          }),
          onConflictDoNothing: async () => [],
        };
      },
    }),
    select: () => ({
      from: (table: { id?: string; userId?: string }) => ({
        where: () => ({
          orderBy: () => ({
            limit: async () => [],
          }),
          limit: async () => {
            if (table.id === 'user.id') {
              return [{ id: USER_ID, status: 'ACTIVE', email: 'dev@example.com' }];
            }
            if (table.userId === 'prefs.userId') {
              return [
                {
                  userId: USER_ID,
                  niches: ['nextjs', 'react'],
                  tone: 'insightful builder',
                  customInstructions: '',
                  bannedPhrases: ['game-changer'],
                  approvalMode: mockState.approvalMode,
                  defaultPostFormat: 'RANDOM',
                  includeSourceLink: true,
                  dailyPostCap: 1,
                  imageMode: 'CARD',
                  brandTheme: {
                    background: '#0F172A',
                    surface: '#1E293B',
                    accent: '#38BDF8',
                    textPrimary: '#FFFFFF',
                    textMuted: '#CBD5E1',
                    handle: '@linkpulse',
                  },
                },
              ];
            }
            if (table.userId === 'conn.userId') {
              return [{ userId: USER_ID, status: 'ACTIVE' }];
            }
            return [];
          },
          then: (resolve: (v: unknown) => void) => resolve([]),
        }),
      }),
    }),
  }),
}));

import { POST } from '@/app/api/internal/draft-generate/route';

beforeEach(() => {
  vi.clearAllMocks();
  mockState.updates = [];
  mockState.insertedTopics = [];
  mockState.claimedOverrides = {};
  process.env.GEMINI_API_KEY = 'test-gemini-key';
});

describe('draft-generate worker', () => {
  it('uses customTopic and holds draft in AWAITING_APPROVAL when approvalMode is MANUAL', async () => {
    mockState.approvalMode = 'MANUAL';
    const res = await POST(
      new Request('https://example.com/api/internal/draft-generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobId: JOB_ID,
          customTopic: {
            title: 'Next.js Compiler Speedup',
            url: 'https://nextjs.org/blog/compiler?utm_source=hn',
            summary: 'Faster incremental builds.',
          },
        }),
      }),
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.status).toBe('AWAITING_APPROVAL');
    expect(body.providerUsed).toBe('groq');
    expect(mockState.insertedTopics[0]?.canonicalUrl).toBe('https://nextjs.org/blog/compiler');
    expect(enqueueMock).not.toHaveBeenCalled();
  });

  it('supports CUSTOM topic without URL and auto-approves when approvalModeOverride is AUTO', async () => {
    mockState.approvalMode = 'MANUAL';
    mockState.claimedOverrides = {
      topicKind: 'CUSTOM',
      sourceTitleSnapshot: 'I built LinkPulse',
      customNotes: 'Next.js, Neon, QStash, Gemini, 5 formats, custom image upload.',
      postFormatRequested: 'BUILDER_STORY',
      approvalModeOverride: 'AUTO',
    };

    const res = await POST(
      new Request('https://example.com/api/internal/draft-generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId: JOB_ID }),
      }),
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.status).toBe('APPROVED');
    expect(body.postFormatUsed).toBe('BUILDER_STORY');
    expect(enqueueMock).toHaveBeenCalledTimes(1);
  });

  it('auto-approves trending post and enqueues post-publish when approvalMode is AUTO and gate passes', async () => {
    mockState.approvalMode = 'AUTO';
    const res = await POST(
      new Request('https://example.com/api/internal/draft-generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobId: JOB_ID,
          customTopic: {
            title: 'Next.js Compiler Speedup',
            url: 'https://nextjs.org/blog/compiler',
            summary: 'Faster incremental builds.',
          },
        }),
      }),
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.status).toBe('APPROVED');
    expect(enqueueMock).toHaveBeenCalledTimes(1);
  });
});
