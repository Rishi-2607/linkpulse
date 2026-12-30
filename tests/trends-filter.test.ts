import { describe, expect, it } from 'vitest';
import { classifyTopicNiches, inferNicheTags } from '@/lib/trends/scorer';
import { resolvePostFormat, CONCRETE_POST_FORMATS } from '@/lib/post-formats';
import { buildContentAwareImagePrompt } from '@/lib/ai/image';

describe('accurate word-boundary niche classification', () => {
  it('prevents substring false positives on unrelated stories', () => {
    // "said", "email", "claim", "detail", "domain", "average", "storage", "capital" MUST NOT trigger ai-ml/backend
    const tags = inferNicheTags(
      'Why email domain verification said the average claim detail was capital',
      'Local storage wait time explained in plain text without any modern framework.',
    );
    expect(tags).not.toContain('ai-ml');
    expect(tags).not.toContain('backend');
    expect(tags).not.toContain('nextjs');
    expect(tags).toEqual(['tech']);
  });

  it('accurately classifies genuine AI, Next.js, React, Backend, and Security stories', () => {
    expect(inferNicheTags('Building autonomous AI agents with MCP and Claude', '')).toContain('ai-ml');
    expect(inferNicheTags('Next.js 15 App Router and Turbopack performance', '')).toContain('nextjs');
    expect(inferNicheTags('PostgreSQL indexing patterns for high-write APIs', '')).toContain('backend');
    expect(inferNicheTags('Critical CVE vulnerability patched in OAuth JWT library', '')).toContain('security');

    const detail = classifyTopicNiches('How React Compiler optimizes hooks', 'Deep dive into React 19 rendering.');
    expect(detail[0]?.niche).toBe('react');
    expect(detail[0]?.matchedKeywords.length).toBeGreaterThan(0);
  });
});

describe('post format resolution', () => {
  it('returns explicit concrete formats verbatim and rotates RANDOM away from previous format', () => {
    expect(resolvePostFormat('ARTICLE', 'ARTICLE')).toBe('ARTICLE');
    expect(resolvePostFormat('BUILDER_STORY', 'KNOWLEDGE')).toBe('BUILDER_STORY');

    for (let i = 0; i < 20; i += 1) {
      const picked = resolvePostFormat('RANDOM', 'ARTICLE', () => (i % 10) / 10);
      expect(CONCRETE_POST_FORMATS).toContain(picked);
      expect(picked).not.toBe('ARTICLE');
    }
  });
});

describe('content-aware image prompt builder', () => {
  it('references topic title, post excerpt, category, and format aesthetic without text clutter', () => {
    const prompt = buildContentAwareImagePrompt({
      topicTitle: 'I built LinkPulse for automated LinkedIn publishing',
      category: 'open-source',
      postContent: 'Built with Next.js, Neon Postgres, and Gemini to turn trends into crisp posts.',
      postFormat: 'BUILDER_STORY',
      accentColor: '#38BDF8',
    });

    expect(prompt).toContain('LinkPulse');
    expect(prompt).toContain('Next.js');
    expect(prompt).toContain('zero text');
    expect(prompt).toContain('no tags');
  });
});
