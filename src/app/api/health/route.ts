import { NextResponse } from 'next/server';
import { sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { isDryRun } from '@/lib/env';

export async function GET() {
  let dbStatus: 'ok' | 'unconfigured' | 'error' = 'unconfigured';
  if (process.env.DATABASE_URL) {
    try {
      const db = getDb();
      await db.execute(sql`SELECT 1`);
      dbStatus = 'ok';
    } catch {
      dbStatus = 'error';
    }
  }

  return NextResponse.json(
    {
      status: dbStatus === 'error' ? 'degraded' : 'ok',
      service: 'linkpulse',
      db: dbStatus,
      dryRun: isDryRun(),
      timestamp: new Date().toISOString(),
    },
    { status: dbStatus === 'error' ? 503 : 200 },
  );
}
