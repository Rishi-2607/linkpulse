import { NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyQStashRequest } from '@/lib/qstash';
import { runPublishJob } from '@/lib/workers/publish';

const payloadSchema = z.object({ jobId: z.string().uuid() });

export async function POST(request: Request) {
  const rawBody = await request.text();
  const valid = await verifyQStashRequest(request, rawBody);
  if (!valid) {
    return NextResponse.json({ error: 'Invalid QStash signature.' }, { status: 401 });
  }

  const parsed = payloadSchema.safeParse(JSON.parse(rawBody || '{}'));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid payload.' }, { status: 400 });
  }

  const result = await runPublishJob(parsed.data.jobId);
  return NextResponse.json(result, { status: result.httpStatus ?? 200 });
}
