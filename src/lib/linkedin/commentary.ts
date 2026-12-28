/**
 * LinkedIn Posts API "little text" commentary utilities.
 * Reference: reserved chars in commentary can prematurely truncate text if unescaped.
 */

const RESERVED_PATTERN = /([|{}@[\]()<>\\*_~])/g;
const MAX_LINKEDIN_CHARS = 3000;

/**
 * Strips raw Markdown syntax that LinkedIn renders literally instead of formatting.
 */
export function stripMarkdownFormatting(input: string): string {
  return input
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1 ($2)')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Escapes reserved LinkedIn little-text characters while leaving URLs and #Hashtags intact.
 */
export function escapeLinkedInLittleText(text: string): string {
  // Split out URLs so we don't escape characters inside links
  const urlRegex = /(https?:\/\/[^\s]+)/g;
  return text
    .split(urlRegex)
    .map((segment) => {
      if (urlRegex.test(segment)) {
        urlRegex.lastIndex = 0;
        return segment;
      }
      return segment.replace(RESERVED_PATTERN, '\\$1');
    })
    .join('');
}

export function sanitizeHashtags(rawTags: string[], maxCount = 5): string[] {
  const seen = new Set<string>();
  const cleaned: string[] = [];

  for (const raw of rawTags) {
    const normalized = raw.trim().replace(/^#+/, '').replace(/[^a-zA-Z0-9_]/g, '');
    if (!normalized) continue;
    const key = normalized.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(`#${normalized}`);
    if (cleaned.length >= maxCount) break;
  }

  return cleaned;
}

export function formatLinkedInPost(parts: {
  hook: string;
  body: string;
  cta?: string;
  hashtags?: string[];
  sourceUrl?: string;
  includeSourceLink?: boolean;
}): { plainText: string; apiCommentary: string; charCount: number } {
  const blocks: string[] = [
    stripMarkdownFormatting(parts.hook),
    stripMarkdownFormatting(parts.body),
  ];

  if (parts.cta && parts.cta.trim().length > 0) {
    blocks.push(stripMarkdownFormatting(parts.cta));
  }

  if (parts.includeSourceLink && parts.sourceUrl) {
    blocks.push(`Source: ${parts.sourceUrl.trim()}`);
  }

  const tags = sanitizeHashtags(parts.hashtags ?? [], 5);
  if (tags.length > 0) {
    blocks.push(tags.join(' '));
  }

  let plainText = blocks.filter(Boolean).join('\n\n');
  if (plainText.length > MAX_LINKEDIN_CHARS) {
    plainText = `${plainText.slice(0, MAX_LINKEDIN_CHARS - 3).trimEnd()}...`;
  }

  return {
    plainText,
    apiCommentary: escapeLinkedInLittleText(plainText),
    charCount: plainText.length,
  };
}

/**
 * Checks generated text for common cliché "AI slop" phrases and excessive emoji density.
 */
export function detectQualityIssues(text: string, bannedPhrases: string[]): string[] {
  const issues: string[] = [];
  const lower = text.toLowerCase();

  for (const phrase of bannedPhrases) {
    if (phrase && lower.includes(phrase.toLowerCase())) {
      issues.push(`Contains banned cliché phrase: "${phrase}"`);
    }
  }

  if (text.length > MAX_LINKEDIN_CHARS) {
    issues.push(`Exceeds LinkedIn ${MAX_LINKEDIN_CHARS}-character limit (${text.length})`);
  }

  const emojiMatches = text.match(/\p{Extended_Pictographic}/gu) ?? [];
  if (emojiMatches.length > 4) {
    issues.push(`Too many emojis (${emojiMatches.length}; max recommended is 4)`);
  }

  return issues;
}
