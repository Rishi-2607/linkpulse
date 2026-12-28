export interface RawTrendItem {
  sourceName: string;
  url: string;
  title: string;
  summary: string;
  rawScore: number;
  publishedAt: Date;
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
    // Strip trailing slash except root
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

export async function fetchHackerNewsTrends(limit = 20): Promise<RawTrendItem[]> {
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
    .filter((hit) => hit.title && (hit.points ?? 0) >= 30)
    .map((hit) => ({
      sourceName: 'Hacker News',
      url: hit.url ?? `https://news.ycombinator.com/item?id=${hit.objectID}`,
      title: hit.title!.trim(),
      summary: `${hit.points ?? 0} points and ${hit.num_comments ?? 0} comments on Hacker News.`,
      rawScore: (hit.points ?? 0) + (hit.num_comments ?? 0) * 1.5,
      publishedAt: hit.created_at ? new Date(hit.created_at) : new Date(),
    }));
}

export async function fetchDevToTrends(limit = 15): Promise<RawTrendItem[]> {
  const res = await fetch(`https://dev.to/api/articles?top=1&per_page=${limit}`, {
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) return [];

  const data = (await res.json()) as Array<{
    title: string;
    url: string;
    description?: string;
    positive_reactions_count?: number;
    comments_count?: number;
    published_at?: string;
  }>;

  return data.map((item) => ({
    sourceName: 'Dev.to',
    url: item.url,
    title: item.title.trim(),
    summary: (item.description ?? '').trim().slice(0, 280),
    rawScore: (item.positive_reactions_count ?? 0) * 2 + (item.comments_count ?? 0) * 3,
    publishedAt: item.published_at ? new Date(item.published_at) : new Date(),
  }));
}

export async function fetchLobstersTrends(limit = 15): Promise<RawTrendItem[]> {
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
  }>;

  return data.slice(0, limit).map((item) => ({
    sourceName: 'Lobste.rs',
    url: item.url || item.comments_url,
    title: item.title.trim(),
    summary: `Trending on Lobste.rs with score ${item.score ?? 0}.`,
    rawScore: (item.score ?? 0) * 4 + (item.comment_count ?? 0) * 3,
    publishedAt: item.created_at ? new Date(item.created_at) : new Date(),
  }));
}

export async function fetchGitHubTrendingRepos(limit = 10): Promise<RawTrendItem[]> {
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const url = `https://api.github.com/search/repositories?q=created:>${since}&sort=stars&order=desc&per_page=${limit}`;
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
    }>;
  };

  return (data.items ?? []).map((repo) => ({
    sourceName: 'GitHub',
    url: repo.html_url,
    title: `${repo.full_name} — ${repo.description ?? 'Trending open-source repository'}`.slice(0, 180),
    summary: `${repo.language ? `[${repo.language}] ` : ''}${repo.description ?? ''} (${repo.stargazers_count} stars this week).`.trim(),
    rawScore: Math.min(repo.stargazers_count, 1000),
    publishedAt: new Date(repo.created_at),
  }));
}

const DEFAULT_RSS_FEEDS: Array<{ name: string; url: string }> = [
  { name: 'Next.js Blog', url: 'https://nextjs.org/feed.xml' },
  { name: 'Vercel Blog', url: 'https://vercel.com/atom' },
  { name: 'Cloudflare Blog', url: 'https://blog.cloudflare.com/rss/' },
];

export async function fetchRssFeedTrends(
  feeds: Array<{ name: string; url: string }> = DEFAULT_RSS_FEEDS,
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
          rawScore: 140, // Official engineering blogs receive strong baseline signal
          publishedAt: dateMatch?.[1] ? new Date(stripHtmlTags(dateMatch[1])) : new Date(),
        });
      }
    }),
  );

  return results;
}
