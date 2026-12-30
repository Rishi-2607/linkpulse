import type { ClusteredTopic } from './cluster';
import { TREND_CATEGORIES } from './categories';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildKeywordRegex(keyword: string): RegExp {
  const escaped = escapeRegex(keyword.trim().toLowerCase()).replace(/\s+/g, '\\s+');
  // Use non-alphanumeric boundary checks so terms like "ai", "rag", "next.js", "ci/cd", "0-day" match accurately
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i');
}

const COMPILED_CATEGORIES = TREND_CATEGORIES.map((cat) => ({
  id: cat.id,
  primary: cat.primaryKeywords.map((kw) => ({ kw, regex: buildKeywordRegex(kw) })),
  secondary: cat.secondaryKeywords.map((kw) => ({ kw, regex: buildKeywordRegex(kw) })),
}));

export interface NicheMatchDetail {
  niche: string;
  weight: number;
  matchedKeywords: string[];
}

/**
 * Word-boundary weighted niche classifier.
 * Prevents false positives like "email"/"said"/"claim" matching "ai" or "average"/"storage" matching "rag".
 */
export function classifyTopicNiches(
  title: string,
  summary: string,
  hintTags: string[] = [],
): NicheMatchDetail[] {
  const titleText = title.toLowerCase();
  const summaryText = summary.toLowerCase();
  const normalizedHints = new Set(hintTags.map((h) => h.toLowerCase()));
  const matches: NicheMatchDetail[] = [];

  for (const cat of COMPILED_CATEGORIES) {
    let weight = 0;
    const matchedKeywords: string[] = [];

    for (const item of cat.primary) {
      if (item.regex.test(titleText)) {
        weight += 3;
        matchedKeywords.push(item.kw);
      } else if (item.regex.test(summaryText)) {
        weight += 2;
        matchedKeywords.push(item.kw);
      }
    }

    for (const item of cat.secondary) {
      if (item.regex.test(titleText)) {
        weight += 1.5;
        matchedKeywords.push(item.kw);
      } else if (item.regex.test(summaryText)) {
        weight += 1;
        matchedKeywords.push(item.kw);
      }
    }

    // Small boost when a source specifically tagged/queried this category (still requires at least secondary signal OR explicit tag)
    if (normalizedHints.has(cat.id) && weight === 0) {
      weight = 2;
    } else if (normalizedHints.has(cat.id)) {
      weight += 1;
    }

    // Require >= 2 weight (at least one primary keyword match, or two secondary signals, or explicit hint)
    if (weight >= 2) {
      matches.push({
        niche: cat.id,
        weight: Number(weight.toFixed(2)),
        matchedKeywords: Array.from(new Set(matchedKeywords)).slice(0, 4),
      });
    }
  }

  return matches.sort((a, b) => b.weight - a.weight);
}

export function inferNicheTags(
  title: string,
  summary: string,
  hintTags: string[] = [],
): string[] {
  const matched = classifyTopicNiches(title, summary, hintTags).map((m) => m.niche);
  return matched.length > 0 ? matched : ['tech'];
}

/**
 * Velocity + exponential recency decay + cross-source confirmation ranking.
 */
export function scoreTopic(topic: ClusteredTopic, now = Date.now()): number {
  const ageHours = Math.max(1, (now - topic.publishedAt.getTime()) / (1000 * 60 * 60));
  const velocity = topic.combinedRawScore / Math.pow(ageHours + 2, 0.85);
  const decay = Math.exp(-0.025 * ageHours);
  const crossSourceBoost = 1 + 0.35 * (topic.sourceCount - 1);
  return Number((velocity * decay * crossSourceBoost).toFixed(3));
}
