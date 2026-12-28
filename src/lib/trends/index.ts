import { clusterTrendItems } from './cluster';
import { inferNicheTags, scoreTopic } from './scorer';
import {
  fetchDevToTrends,
  fetchGitHubTrendingRepos,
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
  score: number;
  publishedAt: Date;
  expiresAt: Date;
}

export async function aggregateTrendingTopics(): Promise<RankedTrendTopic[]> {
  const settled = await Promise.allSettled([
    fetchHackerNewsTrends(20),
    fetchDevToTrends(15),
    fetchLobstersTrends(15),
    fetchGitHubTrendingRepos(10),
    fetchRssFeedTrends(),
  ]);

  const rawItems: RawTrendItem[] = [];
  for (const result of settled) {
    if (result.status === 'fulfilled') {
      rawItems.push(...result.value);
    }
  }

  const clustered = clusterTrendItems(rawItems);
  const now = Date.now();
  const expiresAt = new Date(now + 48 * 60 * 60 * 1000);

  return clustered
    .map((topic) => ({
      canonicalUrl: topic.canonicalUrl,
      title: topic.title,
      summary: topic.summary,
      sources: topic.sources,
      sourceCount: topic.sourceCount,
      nicheTags: inferNicheTags(topic.title, topic.summary),
      score: scoreTopic(topic, now),
      publishedAt: topic.publishedAt,
      expiresAt,
    }))
    .sort((a, b) => b.score - a.score);
}
