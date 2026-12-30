import { CATEGORY_MAP } from './categories';

export interface RawTrendItem {
  sourceName: string;
  url: string;
  title: string;
  summary: string;
  rawScore: number;
  publishedAt: Date;
  /** Optional trusted niche hint from a niche-targeted upstream endpoint (e.g. Dev.to tag) */
  hintTags?: string[];
}

const TRACKING_PARAMS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'ref', 'source'];

export function canonicalizeUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return rawUrl.trim();
    }
    parsed.hash = '';
    parsed.hostname = parsed.hostname.toLowerCase().replace(/^www\./, '');
    for (const key of TRACKING_PARAMS) {
      parsed.searchParams.delete(key);
    }
    if (parsed.pathname.length > 1 && parsed.pathname.endsWith('/')) {
      parsed.pathname = parsed.pathname.slice(0, -1);
    }
    return parsed.toString();
  } catch {
    return rawUrl.trim();
  }
}

export function isSafePublicUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      host === '0.0.0.0' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host === '[::1]'
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function stripHtmlTags(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export async function fetchHackerNewsTrends(limit = 25): Promise<RawTrendItem[]> {
  const url = `https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=${limit}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) return [];

  const data = (await res.json()) as {
    hits?: Array<{
      title?: string;
      url?: string;
      objectID: string;
      points?: number;
      num_comments?: number;
      created_at?: string;
    }>;
  };

  return (data.hits ?? [])
    .filter((hit) => hit.title && (hit.points ?? 0) >= 25)
    .map((hit) => ({
      sourceName: 'Hacker News',
      url: hit.url ?? `https://news.ycombinator.com/item?id=${hit.objectID}`,
      title: hit.title!.trim(),
      summary: `${hit.points ?? 0} points and ${hit.num_comments ?? 0} comments on Hacker News.`,
      rawScore: (hit.points ?? 0) + (hit.num_comments ?? 0) * 1.5,
      publishedAt: hit.created_at ? new Date(hit.created_at) : new Date(),
    }));
}

export async function fetchHackerNewsByNiche(niche: string, limit = 15): Promise<RawTrendItem[]> {
  const def = CATEGORY_MAP.get(niche.toLowerCase());
  if (!def) return [];

  const sinceUnix = Math.floor((Date.now() - 7 * 24 * 60 * 60 * 1000) / 1000);
  const query = encodeURIComponent(def.hnQuery);
  const url = `https://hn.algolia.com/api/v1/search?query=${query}&tags=story&numericFilters=created_at_i>${sinceUnix},points>15&hitsPerPage=${limit}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) return [];

  const data = (await res.json()) as {
    hits?: Array<{
      title?: string;
      url?: string;
      objectID: string;
      points?: number;
      num_comments?: number;
      created_at?: string;
    }>;
  };

  return (data.hits ?? [])
    .filter((hit) => hit.title)
    .map((hit) => ({
      sourceName: 'Hacker News',
      url: hit.url ?? `https://news.ycombinator.com/item?id=${hit.objectID}`,
      title: hit.title!.trim(),
      summary: `${hit.points ?? 0} points and ${hit.num_comments ?? 0} comments on Hacker News.`,
      rawScore: (hit.points ?? 0) + (hit.num_comments ?? 0) * 1.5,
      publishedAt: hit.created_at ? new Date(hit.created_at) : new Date(),
    }));
}

export async function fetchDevToTrends(limit = 20, tag?: string): Promise<RawTrendItem[]> {
  const safeTag = tag ? encodeURIComponent(tag.toLowerCase()) : null;
  const endpoint = safeTag
    ? `https://dev.to/api/articles?tag=${safeTag}&top=7&per_page=${limit}`
    : `https://dev.to/api/articles?top=3&per_page=${limit}`;
  const res = await fetch(endpoint, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) return [];

  const data = (await res.json()) as Array<{
    title: string;
    url: string;
    description?: string;
    positive_reactions_count?: number;
    comments_count?: number;
    published_at?: string;
    tag_list?: string[];
  }>;

  const matchedNiche = tag ? CATEGORY_MAP.get(tag.toLowerCase())?.id ?? null : null;

  return data.map((item) => ({
    sourceName: 'Dev.to',
    url: item.url,
    title: item.title.trim(),
    summary: (item.description ?? '').trim().slice(0, 280),
    rawScore: (item.positive_reactions_count ?? 0) * 2 + (item.comments_count ?? 0) * 3,
    publishedAt: item.published_at ? new Date(item.published_at) : new Date(),
    hintTags: matchedNiche ? [matchedNiche] : undefined,
  }));
}

export async function fetchLobstersTrends(limit = 20): Promise<RawTrendItem[]> {
  const res = await fetch('https://lobste.rs/hottest.json', {
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) return [];

  const data = (await res.json()) as Array<{
    title: string;
    url: string;
    comments_url: string;
    score?: number;
    comment_count?: number;
    created_at?: string;
    tags?: string[];
  }>;

  return data.slice(0, limit).map((item) => {
    const tagSummary = item.tags?.length ? ` [${item.tags.slice(0, 4).join(', ')}]` : '';
    return {
      sourceName: 'Lobste.rs',
      url: item.url || item.comments_url,
      title: item.title.trim(),
      summary: `Trending on Lobste.rs with score ${item.score ?? 0}.${tagSummary}`,
      rawScore: (item.score ?? 0) * 4 + (item.comment_count ?? 0) * 3,
      publishedAt: item.created_at ? new Date(item.created_at) : new Date(),
    };
  });
}

export async function fetchGitHubTrendingRepos(limit = 15, niche?: string): Promise<RawTrendItem[]> {
  const since = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const def = niche ? CATEGORY_MAP.get(niche.toLowerCase()) : undefined;
  const extraQuery = def ? ` (${def.githubQuery})` : '';
  const q = encodeURIComponent(`created:>${since}${extraQuery}`);
  const url = `https://api.github.com/search/repositories?q=${q}&sort=stars&order=desc&per_page=${limit}`;
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'LinkPulse-Trend-Aggregator',
  };
  if (process.env.GITHUB_TRENDS_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TRENDS_TOKEN}`;
  }

  const res = await fetch(url, { headers, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) return [];

  const data = (await res.json()) as {
    items?: Array<{
      full_name: string;
      html_url: string;
      description?: string;
      stargazers_count: number;
      language?: string;
      created_at: string;
      topics?: string[];
    }>;
  };

  return (data.items ?? []).map((repo) => {
    const topicsText = repo.topics?.length ? ` Topics: ${repo.topics.slice(0, 6).join(', ')}.` : '';
    return {
      sourceName: 'GitHub',
      url: repo.html_url,
      title: `${repo.full_name} — ${repo.description ?? 'Trending open-source repository'}`.slice(0, 180),
      summary: `${repo.language ? `[${repo.language}] ` : ''}${repo.description ?? ''} (${repo.stargazers_count} stars).${topicsText}`.trim(),
      rawScore: Math.min(repo.stargazers_count, 1000),
      publishedAt: new Date(repo.created_at),
    };
  });
}

const DEFAULT_RSS_FEEDS: Array<{ name: string; url: string; hintTags?: string[] }> = [
  { name: 'Next.js Blog', url: 'https://nextjs.org/feed.xml', hintTags: ['nextjs', 'react', 'web-dev'] },
  { name: 'Vercel Blog', url: 'https://vercel.com/atom', hintTags: ['nextjs', 'web-dev'] },
  { name: 'Cloudflare Blog', url: 'https://blog.cloudflare.com/rss/', hintTags: ['devops', 'security'] },
];

export async function fetchRssFeedTrends(
  feeds: Array<{ name: string; url: string; hintTags?: string[] }> = DEFAULT_RSS_FEEDS,
  perFeedLimit = 5,
): Promise<RawTrendItem[]> {
  const results: RawTrendItem[] = [];

  await Promise.allSettled(
    feeds.map(async (feed) => {
      if (!isSafePublicUrl(feed.url)) return;
      const res = await fetch(feed.url, { signal: AbortSignal.timeout(8_000) });
      if (!res.ok) return;
      const xml = await res.text();
      const blocks = xml.match(/<(item|entry)[\s\S]*?<\/\1>/gi) ?? [];

      for (const block of blocks.slice(0, perFeedLimit)) {
        const titleMatch = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
        const linkMatch =
          block.match(/<link[^>]*href=["']([^"']+)["'][^>]*\/?>/i) ??
          block.match(/<link[^>]*>([\s\S]*?)<\/link>/i);
        const descMatch =
          block.match(/<description[^>]*>([\s\S]*?)<\/description>/i) ??
          block.match(/<summary[^>]*>([\s\S]*?)<\/summary>/i);
        const dateMatch =
          block.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i) ??
          block.match(/<updated[^>]*>([\s\S]*?)<\/updated>/i);

        const title = titleMatch?.[1] ? stripHtmlTags(titleMatch[1]) : '';
        const link = linkMatch?.[1] ? stripHtmlTags(linkMatch[1]) : '';
        if (!title || !link || !isSafePublicUrl(link)) continue;

        results.push({
          sourceName: feed.name,
          url: link,
          title,
          summary: descMatch?.[1] ? stripHtmlTags(descMatch[1]).slice(0, 280) : '',
          rawScore: 140,
          publishedAt: dateMatch?.[1] ? new Date(stripHtmlTags(dateMatch[1])) : new Date(),
          hintTags: feed.hintTags,
        });
      }
    }),
  );

  return results;
}
