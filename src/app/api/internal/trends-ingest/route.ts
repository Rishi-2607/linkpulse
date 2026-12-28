import { NextResponse } from 'next/server';
import { getDb, trendTopics } from '@/db';
import { verifyQStashRequest } from '@/lib/qstash';
import { aggregateTrendingTopics } from '@/lib/trends';
import { lt } from 'drizzle-orm';

export async function POST(request: Request) {
  const rawBody = await request.text();
  const valid = await verifyQStashRequest(request, rawBody);
  if (!valid) {
    return NextResponse.json({ error: 'Invalid QStash signature.' }, { status: 401 });
  }

  const topics = await aggregateTrendingTopics();
  const db = getDb();

  let upserted = 0;
  for (const topic of topics.slice(0, 60)) {
    await db
      .insert(trendTopics)
      .values({
        canonicalUrl: topic.canonicalUrl,
        title: topic.title,
        summary: topic.summary,
        sources: topic.sources,
        nicheTags: topic.nicheTags,
        score: topic.score,
        sourceCount: topic.sourceCount,
        publishedAt: topic.publishedAt,
        expiresAt: topic.expiresAt,
      })
      .onConflictDoUpdate({
        target: trendTopics.canonicalUrl,
        set: {
          summary: topic.summary,
          sources: topic.sources,
          nicheTags: topic.nicheTags,
          score: topic.score,
          sourceCount: topic.sourceCount,
          fetchedAt: new Date(),
          expiresAt: topic.expiresAt,
        },
      });
    upserted += 1;
  }

  await db.delete(trendTopics).where(lt(trendTopics.expiresAt, new Date()));

  return NextResponse.json({ ok: true, upserted });
}
