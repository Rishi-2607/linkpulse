import type { TrendSourceRef } from '@/db/schema';
import { canonicalizeUrl, type RawTrendItem } from './sources';

export interface ClusteredTopic {
  canonicalUrl: string;
  title: string;
  summary: string;
  sources: TrendSourceRef[];
  sourceCount: number;
  combinedRawScore: number;
  publishedAt: Date;
}

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'of', 'to', 'in', 'for', 'on', 'with', 'at', 'by', 'from', 'is', 'are',
  'and', 'or', 'as', 'that', 'this', 'how', 'why', 'what', 'new', 'using', 'into', 'over',
]);

export function tokenizeTitle(title: string): Set<string> {
  const tokens = title
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token));
  return new Set(tokens);
}

export function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const token of a) {
    if (b.has(token)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Deduplicates raw trend items across sources by canonical URL or title Jaccard similarity >= 0.65.
 */
export function clusterTrendItems(items: RawTrendItem[], threshold = 0.65): ClusteredTopic[] {
  const clusters: Array<ClusteredTopic & { tokens: Set<string> }> = [];

  for (const item of items) {
    const canonical = canonicalizeUrl(item.url);
    const tokens = tokenizeTitle(item.title);
    const sourceRef: TrendSourceRef = {
      name: item.sourceName,
      url: canonical,
      rawScore: item.rawScore,
    };

    const existing = clusters.find(
      (c) =>
        c.canonicalUrl === canonical || jaccardSimilarity(c.tokens, tokens) >= threshold,
    );

    if (existing) {
      const alreadyHasSource = existing.sources.some((s) => s.name === item.sourceName);
      if (!alreadyHasSource) {
        existing.sources.push(sourceRef);
        existing.sourceCount += 1;
      }
      existing.combinedRawScore += item.rawScore;
      if (item.summary.length > existing.summary.length) {
        existing.summary = item.summary;
      }
      if (item.publishedAt.getTime() < existing.publishedAt.getTime()) {
        existing.publishedAt = item.publishedAt;
      }
    } else {
      clusters.push({
        canonicalUrl: canonical,
        title: item.title,
        summary: item.summary,
        sources: [sourceRef],
        sourceCount: 1,
        combinedRawScore: item.rawScore,
        publishedAt: item.publishedAt,
        tokens,
      });
    }
  }

  return clusters.map(({ tokens: _tokens, ...rest }) => rest);
}
