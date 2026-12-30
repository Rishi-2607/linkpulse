import { describe, expect, it } from 'vitest';
import { evaluatePublishGate, type PublishGateInput } from '@/lib/gate';

const baseValid: PublishGateInput = {
  content:
    'Next.js shipped faster incremental builds this week.\n\nPractical takeaway for frontend teams keeping large App Router repos snappy.\n\nSource: https://nextjs.org/blog/next-compiler\n\n#NextJS #WebDev',
  schemaValid: true,
  containsUnverifiedClaim: false,
  topicKind: 'TRENDING',
  sourceUrl: 'https://nextjs.org/blog/next-compiler',
  topicNiches: ['nextjs', 'web-dev'],
  userNiches: ['nextjs', 'react'],
  isRepeatTopic: false,
  postsTodayCount: 0,
  dailyPostCap: 1,
  bannedPhrases: ['game-changer', "let's delve in"],
};

describe('fail-closed deterministic publish gate', () => {
  it('passes only when every deterministic invariant succeeds', () => {
    const res = evaluatePublishGate(baseValid);
    expect(res.passed).toBe(true);
    expect(res.reasons).toEqual([]);
  });

  it('allows CUSTOM topic without a source URL while still blocking hallucinated URLs', () => {
    const customNoUrl = evaluatePublishGate({
      ...baseValid,
      topicKind: 'CUSTOM',
      sourceUrl: null,
      topicNiches: ['open-source'],
      content: 'I built LinkPulse to automate my LinkedIn engineering posts.\n\nIt supports custom topics, 5 post formats, and image uploads.\n\n#OpenSource #BuildInPublic',
    });
    expect(customNoUrl.passed).toBe(true);

    const customHallucinatedUrl = evaluatePublishGate({
      ...baseValid,
      topicKind: 'CUSTOM',
      sourceUrl: null,
      content: 'I built LinkPulse! Check https://hallucinated.example.com/fake',
    });
    expect(customHallucinatedUrl.passed).toBe(false);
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
      content: 'Total game-changer! Source: https://nextjs.org/blog/next-compiler',
    });
    expect(cliche.passed).toBe(false);

    const tooLong = evaluatePublishGate({
      ...baseValid,
      content: `${'a'.repeat(3005)} Source: https://nextjs.org/blog/next-compiler`,
    });
    expect(tooLong.passed).toBe(false);
  });

  it('fails closed when trending source URL is missing or foreign URLs are injected', () => {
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
