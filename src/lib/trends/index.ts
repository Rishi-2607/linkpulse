import { clusterTrendItems } from './cluster';
import { CATEGORY_MAP, TREND_CATEGORIES } from './categories';
import { classifyTopicNiches, scoreTopic } from './scorer';
import {
  fetchDevToTrends,
  fetchGitHubTrendingRepos,
  fetchHackerNewsByNiche,
  fetchHackerNewsTrends,
  fetchLobstersTrends,
  fetchRssFeedTrends,
  type RawTrendItem,
} from './sources';

export interface RankedTrendTopic {
  canonicalUrl: string;
  title: string;
  summary: string;
  sources: Array<{ name: string; url: string; rawScore: number }>;
  sourceCount: number;
  nicheTags: string[];
  matchedKeywords: string[];
  score: number;
  publishedAt: Date;
  expiresAt: Date;
}

export interface AggregateTrendsOptions {
  /** Optional category filter to also run niche-targeted live queries */
  niche?: string;
  /** Bypass 5-minute in-memory cache */
  refresh?: boolean;
}

const CACHE_TTL_MS = 5 * 60 * 1000;
const trendCache = new Map<string, { at: number; topics: RankedTrendTopic[] }>();

function mergeHintTags(items: RawTrendItem[]): Map<string, string[]> {
  const hints = new Map<string, string[]>();
  for (const item of items) {
    if (!item.hintTags?.length) continue;
    const key = item.url.trim().toLowerCase();
    const prev = hints.get(key) ?? [];
    hints.set(key, Array.from(new Set([...prev, ...item.hintTags])));
  }
  return hints;
}

/**
 * Multi-source trend aggregator with word-boundary category classification:
 * Hacker News + GitHub + Dev.to + Lobste.rs + Official engineering RSS feeds.
 * When `niche` is passed, enriches results with live niche-targeted queries so
 * every category returns accurate, fresh stories.
 */
export async function aggregateTrendingTopics(
  options: AggregateTrendsOptions = {},
): Promise<RankedTrendTopic[]> {
  const normalizedNiche =
    options.niche && options.niche !== 'ALL' ? options.niche.toLowerCase() : 'ALL';
  const cacheKey = normalizedNiche;

  if (!options.refresh) {
    const cached = trendCache.get(cacheKey);
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
      return cached.topics;
    }
  }

  const tasks: Array<Promise<RawTrendItem[]>> = [
    fetchHackerNewsTrends(25),
    fetchGitHubTrendingRepos(15),
    fetchDevToTrends(20),
    fetchLobstersTrends(20),
    fetchRssFeedTrends(),
  ];

  const categoryDef = normalizedNiche !== 'ALL' ? CATEGORY_MAP.get(normalizedNiche) : undefined;
  if (categoryDef) {
    tasks.push(
      fetchHackerNewsByNiche(categoryDef.id, 18),
      fetchGitHubTrendingRepos(12, categoryDef.id),
      fetchDevToTrends(15, categoryDef.devtoTag),
    );
  }

  const settled = await Promise.allSettled(tasks);
  const rawItems: RawTrendItem[] = [];
  for (const result of settled) {
    if (result.status === 'fulfilled') {
      rawItems.push(...result.value);
    }
  }

  const hintLookup = mergeHintTags(rawItems);
  const clustered = clusterTrendItems(rawItems);
  const now = Date.now();
  const expiresAt = new Date(now + 48 * 60 * 60 * 1000);

  const ranked: RankedTrendTopic[] = clustered
    .map((topic) => {
      const hintTags = hintLookup.get(topic.canonicalUrl.toLowerCase()) ?? [];
      const matches = classifyTopicNiches(topic.title, topic.summary, hintTags);
      const nicheTags = matches.length > 0 ? matches.map((m) => m.niche) : ['tech'];
      const matchedKeywords = Array.from(
        new Set(matches.flatMap((m) => m.matchedKeywords)),
      ).slice(0, 5);

      return {
        canonicalUrl: topic.canonicalUrl,
        title: topic.title,
        summary: topic.summary,
        sources: topic.sources,
        sourceCount: topic.sourceCount,
        nicheTags,
        matchedKeywords,
        score: scoreTopic(topic, now),
        publishedAt: topic.publishedAt,
        expiresAt,
      };
    })
    .sort((a, b) => b.score - a.score);

  trendCache.set(cacheKey, { at: now, topics: ranked });
  return ranked;
}

export function computeCategoryCounts(topics: RankedTrendTopic[]): Record<string, number> {
  const counts: Record<string, number> = { ALL: topics.length };
  for (const cat of TREND_CATEGORIES) {
    counts[cat.id] = 0;
  }
  for (const topic of topics) {
    for (const tag of topic.nicheTags) {
      if (tag in counts) {
        counts[tag] = (counts[tag] ?? 0) + 1;
      }
    }
  }
  return counts;
}
