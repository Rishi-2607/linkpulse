import { describe, expect, it } from 'vitest';
import { evaluatePublishGate, type PublishGateInput } from '@/lib/gate';

const baseValid: PublishGateInput = {
  content:
    'Next.js shipped faster incremental builds this week.\n\nPractical takeaway for frontend teams keeping large App Router repos snappy.\n\nSource: https://nextjs.org/blog/next-compiler\n\n#NextJS #WebDev',
  schemaValid: true,
  containsUnverifiedClaim: false,
  sourceUrl: 'https://nextjs.org/blog/next-compiler',
  topicNiches: ['nextjs', 'web-dev'],
  userNiches: ['nextjs', 'react'],
  isRepeatTopic: false,
  postsTodayCount: 0,
  dailyPostCap: 1,
  bannedPhrases: ['game-changer', 'let\'s delve in'],
};

describe('fail-closed deterministic publish gate', () => {
  it('passes only when every deterministic invariant succeeds', () => {
    const res = evaluatePublishGate(baseValid);
    expect(res.passed).toBe(true);
    expect(res.reasons).toEqual([]);
  });

  it('fails closed on invalid schema, unverified claim, or raw Markdown', () => {
    expect(evaluatePublishGate({ ...baseValid, schemaValid: false }).passed).toBe(false);
    expect(evaluatePublishGate({ ...baseValid, containsUnverifiedClaim: true }).passed).toBe(false);
    expect(
      evaluatePublishGate({
        ...baseValid,
        content: '**Bold headline**\n\nSource: https://nextjs.org/blog/next-compiler',
      }).passed,
    ).toBe(false);
  });

  it('fails closed on banned cliché phrase or >3000 chars', () => {
    const cliche = evaluatePublishGate({
      ...baseValid,
      content: `Total game-changer! Source: https://nextjs.org/blog/next-compiler`,
    });
    expect(cliche.passed).toBe(false);

    const tooLong = evaluatePublishGate({
      ...baseValid,
      content: `${'a'.repeat(3005)} Source: https://nextjs.org/blog/next-compiler`,
    });
    expect(tooLong.passed).toBe(false);
  });

  it('fails closed when source URL is missing or foreign URLs are injected', () => {
    const missing = evaluatePublishGate({
      ...baseValid,
      content: 'Great Next.js update without any link.',
    });
    expect(missing.passed).toBe(false);

    const hallucinated = evaluatePublishGate({
      ...baseValid,
      content:
        'Great update! Source: https://nextjs.org/blog/next-compiler and https://invented-benchmark.example.com',
    });
    expect(hallucinated.passed).toBe(false);
  });

  it('fails closed on niche mismatch, repeat topic, or daily rate cap hit', () => {
    expect(evaluatePublishGate({ ...baseValid, topicNiches: ['crypto'] }).passed).toBe(false);
    expect(evaluatePublishGate({ ...baseValid, isRepeatTopic: true }).passed).toBe(false);
    expect(evaluatePublishGate({ ...baseValid, postsTodayCount: 1 }).passed).toBe(false);
  });
});
