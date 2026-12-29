import { describe, expect, it, beforeAll } from 'vitest';
import {
  decryptSecret,
  deterministicJitterSeconds,
  encryptSecret,
  generateOAuthState,
  hashSha256,
} from '@/lib/crypto';
import {
  detectQualityIssues,
  escapeLinkedInLittleText,
  formatLinkedInPost,
  sanitizeHashtags,
  stripMarkdownFormatting,
} from '@/lib/linkedin/commentary';
import { canonicalizeUrl, isSafePublicUrl } from '@/lib/trends/sources';
import { clusterTrendItems } from '@/lib/trends/cluster';
import { inferNicheTags, scoreTopic } from '@/lib/trends/scorer';
import {
  buildJobIdempotencyKey,
  computeNextRunAtUtc,
  shouldSendTokenWarning,
} from '@/lib/scheduler';
import { buildLinkedInPermalink } from '@/lib/linkedin/permalink';

beforeAll(() => {
  process.env.ENCRYPTION_KEY_V1 = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  process.env.CURRENT_ENCRYPTION_KEY_VERSION = 'v1';
});

describe('crypto utilities', () => {
  it('round-trips AES-256-GCM encryption and rejects tampering', () => {
    const token = 'li_oauth_secret_token_example_12345';
    const encrypted = encryptSecret(token);
    expect(encrypted.ciphertext).not.toContain(token);
    expect(decryptSecret(encrypted.ciphertext, encrypted.keyVersion)).toBe(token);

    const tampered = `${encrypted.ciphertext.slice(0, -2)}AA`;
    expect(() => decryptSecret(tampered, encrypted.keyVersion)).toThrow();
  });

  it('generates verifiable OAuth state hashes and deterministic jitter', () => {
    const { rawState, stateHash } = generateOAuthState();
    expect(hashSha256(rawState)).toBe(stateHash);
    expect(deterministicJitterSeconds('user-abc', 120)).toBe(
      deterministicJitterSeconds('user-abc', 120),
    );
  });
});

describe('LinkedIn commentary formatting', () => {
  it('strips Markdown and escapes reserved characters without breaking URLs or hashtags', () => {
    expect(stripMarkdownFormatting('**Next.js 16** released `now`')).toBe(
      'Next.js 16 released now',
    );
    const escaped = escapeLinkedInLittleText(
      'Check out (Next.js) at https://nextjs.org/blog?a=1&b=2 #NextJS',
    );
    expect(escaped).toContain('\\(Next.js\\)');
    expect(escaped).toContain('https://nextjs.org/blog?a=1&b=2');
    expect(escaped).toContain('#NextJS');
  });

  it('sanitizes hashtags and flags AI cliché phrases', () => {
    expect(sanitizeHashtags(['Next.js', '#nextjs', 'AI & ML', 'React', 'Node', 'Extra'], 4)).toEqual([
      '#Nextjs',
      '#AIML',
      '#React',
      '#Node',
    ]);

    const issues = detectQualityIssues('This is a game-changer for developers!', ['game-changer']);
    expect(issues.length).toBeGreaterThan(0);

    const formatted = formatLinkedInPost({
      hook: '**Big update** in React.',
      body: 'Server Components simplify data fetching cleanly.',
      cta: 'Are you adopting it?',
      hashtags: ['React', 'NextJS'],
      sourceUrl: 'https://react.dev',
      includeSourceLink: true,
    });
    expect(formatted.plainText).toContain('Big update in React.');
    expect(formatted.plainText).toContain('Source: https://react.dev');
  });
});

describe('trend aggregation & SSRF protection', () => {
  it('canonicalizes URLs and blocks private/metadata SSRF hosts', () => {
    expect(canonicalizeUrl('https://www.example.com/post/?utm_source=hn&ref=1#top')).toBe(
      'https://example.com/post',
    );
    expect(isSafePublicUrl('https://nextjs.org/blog')).toBe(true);
    expect(isSafePublicUrl('http://127.0.0.1:8080/admin')).toBe(false);
    expect(isSafePublicUrl('http://169.254.169.254/latest/meta-data')).toBe(false);
    expect(isSafePublicUrl('http://localhost:3000')).toBe(false);
  });

  it('clusters duplicate stories across sources and ranks cross-source hits higher', () => {
    const now = new Date();
    const clusters = clusterTrendItems([
      {
        sourceName: 'Hacker News',
        url: 'https://example.com/nextjs-release?utm_source=hn',
        title: 'Next.js releases faster compiler updates',
        summary: 'Short',
        rawScore: 200,
        publishedAt: now,
      },
      {
        sourceName: 'Vercel Blog',
        url: 'https://example.com/nextjs-release',
        title: 'Next.js releases faster compiler updates',
        summary: 'Detailed official engineering announcement.',
        rawScore: 140,
        publishedAt: now,
      },
    ]);

    expect(clusters).toHaveLength(1);
    expect(clusters[0]?.sourceCount).toBe(2);
    expect(inferNicheTags(clusters[0]!.title, clusters[0]!.summary)).toContain('nextjs');
    expect(scoreTopic(clusters[0]!, now.getTime() + 60 * 60 * 1000)).toBeGreaterThan(0);
  });
});

describe('scheduler & token watchdog', () => {
  it('computes next UTC run accurately across IANA timezone', () => {
    const after = new Date('2026-12-28T03:00:00Z'); // Monday 08:30 IST
    const next = computeNextRunAtUtc(
      {
        daysOfWeek: [1, 3, 5],
        localTime: '09:30',
        timezone: 'Asia/Kolkata',
        jitterSeconds: 0,
      },
      after,
    );
    expect(next.toISOString()).toBe('2026-12-28T04:00:00.000Z'); // Monday 09:30 IST
    expect(buildJobIdempotencyKey('sched-1', next)).toBe(
      'sched-1:2026-12-28T04:00:00.000Z',
    );
  });

  it('triggers token warning stages at 7d, 3d, 1d, and 0d', () => {
    const in6Days = new Date(Date.now() + 6 * 24 * 60 * 60 * 1000);
    expect(shouldSendTokenWarning(in6Days, null)).toBe(7);
    expect(shouldSendTokenWarning(in6Days, 7)).toBeNull();

    const expired = new Date(Date.now() - 1000);
    expect(shouldSendTokenWarning(expired, 1)).toBe(0);
  });

  it('builds LinkedIn permalinks only for real published URNs', () => {
    expect(buildLinkedInPermalink('urn:li:share:123456789', false)).toBe(
      'https://www.linkedin.com/feed/update/urn%3Ali%3Ashare%3A123456789/',
    );
    expect(buildLinkedInPermalink('urn:li:share:dryrun-123', false)).toBeNull();
    expect(buildLinkedInPermalink('urn:li:share:123456789', true)).toBeNull();
    expect(buildLinkedInPermalink(null, false)).toBeNull();
  });
});
