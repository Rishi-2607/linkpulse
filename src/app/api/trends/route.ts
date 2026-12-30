import { NextResponse } from 'next/server';
import { aggregateTrendingTopics, computeCategoryCounts } from '@/lib/trends';
import { CATEGORY_MAP } from '@/lib/trends/categories';

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const nicheParam = (url.searchParams.get('niche') ?? 'ALL').trim().toLowerCase();
    const sourceParam = (url.searchParams.get('source') ?? 'ALL').trim().toLowerCase();
    const queryParam = (url.searchParams.get('q') ?? '').trim().toLowerCase();
    const sortParam = (url.searchParams.get('sort') ?? 'score').trim().toLowerCase();
    const refresh = url.searchParams.get('refresh') === '1';

    const validNiche = nicheParam === 'all' || !CATEGORY_MAP.has(nicheParam) ? 'ALL' : nicheParam;
    const allTopics = await aggregateTrendingTopics({
      niche: validNiche,
      refresh,
    });

    const categoryCounts = computeCategoryCounts(allTopics);
    const sourcesSet = new Set<string>();
    for (const topic of allTopics) {
      for (const s of topic.sources) {
        sourcesSet.add(s.name);
      }
    }

    let filtered = allTopics;

    if (validNiche !== 'ALL') {
      filtered = filtered.filter((t) =>
        t.nicheTags.some((tag) => tag.toLowerCase() === validNiche),
      );
    }

    if (sourceParam && sourceParam !== 'all') {
      filtered = filtered.filter((t) =>
        t.sources.some((s) => s.name.toLowerCase() === sourceParam),
      );
    }

    if (queryParam) {
      filtered = filtered.filter((t) => {
        const haystack = `${t.title} ${t.summary} ${t.nicheTags.join(' ')} ${t.matchedKeywords.join(' ')}`.toLowerCase();
        return haystack.includes(queryParam);
      });
    }

    if (sortParam === 'newest') {
      filtered = [...filtered].sort(
        (a, b) => b.publishedAt.getTime() - a.publishedAt.getTime(),
      );
    } else if (sortParam === 'sources') {
      filtered = [...filtered].sort(
        (a, b) => b.sourceCount - a.sourceCount || b.score - a.score,
      );
    } else {
      filtered = [...filtered].sort((a, b) => b.score - a.score);
    }

    return NextResponse.json({
      count: filtered.length,
      totalFetched: allTopics.length,
      categoryCounts,
      sourcesAvailable: Array.from(sourcesSet).sort(),
      topics: filtered.slice(0, 60),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to fetch trends.' },
      { status: 500 },
    );
  }
}
