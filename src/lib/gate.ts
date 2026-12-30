import { canonicalizeUrl } from '@/lib/trends/sources';

export const LINKEDIN_MAX_CHARS = 3000;
export const MAX_EMOJIS = 4;

export interface PublishGateInput {
  /** Final formatted plain-text post body */
  content: string;
  /** Whether Zod schema validation succeeded for the AI JSON output */
  schemaValid: boolean;
  /** Model self-reported flag (treated conservatively — true always fails gate) */
  containsUnverifiedClaim: boolean;
  /** Topic origin: TRENDING news requires canonical sourceUrl; CUSTOM allows optional URL */
  topicKind?: 'TRENDING' | 'CUSTOM';
  /** Canonical URL of the real fetched HN/GitHub item (or optional custom URL) */
  sourceUrl?: string | null;
  /** Niche tags inferred for the selected topic */
  topicNiches: string[];
  /** Niches configured by the user */
  userNiches: string[];
  /** True if the same topicId or URL was already used by this user in the last 30 days */
  isRepeatTopic: boolean;
  /** Count of posts already PUBLISHED / APPROVED / PUBLISHING for this user today */
  postsTodayCount: number;
  /** Maximum allowed posts per day */
  dailyPostCap?: number;
  /** Phrases banned for cliché / AI-slop quality */
  bannedPhrases: string[];
}

export interface PublishGateResult {
  passed: boolean;
  reasons: string[];
}

const MARKDOWN_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'bold Markdown (**...**)', regex: /\*\*[^*]+\*\*/ },
  { label: 'italic underscore Markdown (__...__)', regex: /__[^_]+__/ },
  { label: 'inline backtick code', regex: /`[^`]+`/ },
  { label: 'Markdown heading (# ...)', regex: /^#{1,6}\s+/m },
  { label: 'Markdown link ([text](url))', regex: /\[[^\]]+\]\(https?:\/\/[^)]+\)/ },
];

const URL_REGEX = /https?:\/\/[^\s)>,]+/g;

/**
 * Deterministic fail-closed safety gate for fully automated LinkedIn publishing.
 * Every single check must pass; ANY failure returns passed=false so the job becomes SKIPPED.
 */
export function evaluatePublishGate(input: PublishGateInput): PublishGateResult {
  const reasons: string[] = [];
  const cap = Math.max(1, input.dailyPostCap ?? 1);
  const text = input.content.trim();
  const isCustom = input.topicKind === 'CUSTOM';

  // 1. Schema validity & plain-text check
  if (!input.schemaValid) {
    reasons.push('Schema validation failed for AI draft.');
  }
  if (input.containsUnverifiedClaim) {
    reasons.push('Draft flagged as containing an unverified claim.');
  }
  if (text.length === 0) {
    reasons.push('Draft content is empty.');
  }
  for (const md of MARKDOWN_PATTERNS) {
    if (md.regex.test(text)) {
      reasons.push(`Contains raw ${md.label}.`);
    }
  }

  // 2. LinkedIn character limit
  if (text.length > LINKEDIN_MAX_CHARS) {
    reasons.push(`Exceeds LinkedIn ${LINKEDIN_MAX_CHARS}-character limit (${text.length}).`);
  }

  // 3. Zero banned cliché phrases & emoji cap
  const lowerText = text.toLowerCase();
  for (const phrase of input.bannedPhrases) {
    const trimmed = phrase.trim();
    if (trimmed && lowerText.includes(trimmed.toLowerCase())) {
      reasons.push(`Contains banned cliché phrase: "${trimmed}".`);
    }
  }
  const emojiMatches = text.match(/\p{Extended_Pictographic}/gu) ?? [];
  if (emojiMatches.length > MAX_EMOJIS) {
    reasons.push(`Too many emojis (${emojiMatches.length}; max ${MAX_EMOJIS}).`);
  }

  // 4. Source grounding — TRENDING always requires canonical source URL;
  //    CUSTOM allows optional URL, but still blocks any unverified foreign URLs.
  const expectedCanonical = input.sourceUrl ? canonicalizeUrl(input.sourceUrl) : '';
  const foundUrls = (text.match(URL_REGEX) ?? []).map((u) => canonicalizeUrl(u));

  if (!isCustom) {
    if (!expectedCanonical || !foundUrls.includes(expectedCanonical)) {
      reasons.push('Missing required canonical source URL for grounding.');
    }
  }

  const foreignUrls = foundUrls.filter((u) => (expectedCanonical ? u !== expectedCanonical : true));
  if (foreignUrls.length > 0) {
    reasons.push(`Contains unverified external URL(s): ${foreignUrls.slice(0, 3).join(', ')}.`);
  }

  // 5. Topic niche match & 30-day deduplication (explicit custom topics skip forced niche mismatch & repeat block)
  if (!isCustom) {
    const normalizedUserNiches = new Set(input.userNiches.map((n) => n.toLowerCase().trim()));
    const matchedNiche = input.topicNiches.some((t) =>
      normalizedUserNiches.has(t.toLowerCase().trim()),
    );
    if (!matchedNiche) {
      reasons.push(
        `Topic niches (${input.topicNiches.join(', ')}) do not match user niches (${input.userNiches.join(', ')}).`,
      );
    }
    if (input.isRepeatTopic) {
      reasons.push('Duplicate topic already used within the last 30 days.');
    }
  }

  // 6. Rate cap
  if (input.postsTodayCount >= cap) {
    reasons.push(`Daily post cap reached (${input.postsTodayCount}/${cap}).`);
  }

  return {
    passed: reasons.length === 0,
    reasons,
  };
}
