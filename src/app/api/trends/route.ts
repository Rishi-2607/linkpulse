import { NextResponse } from 'next/server';
import { aggregateTrendingTopics } from '@/lib/trends';

export async function GET() {
  try {
    const topics = await aggregateTrendingTopics();
    return NextResponse.json({
      count: topics.length,
      topics: topics.slice(0, 20),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to fetch trends.' },
      { status: 500 },
    );
  }
}
