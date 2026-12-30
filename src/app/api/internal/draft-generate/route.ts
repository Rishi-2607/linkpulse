import { NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyQStashRequest } from '@/lib/qstash';
import { isSafePublicUrl } from '@/lib/trends/sources';
import { runDraftGenerationJob } from '@/lib/workers/draft';

const bodySchema = z.object({
  jobId: z.string().uuid(),
  customTopic: z
    .object({
      title: z.string().min(3).max(200),
      summary: z.string().max(1200).optional(),
      notes: z.string().max(3000).optional(),
      url: z
        .string()
        .url()
        .refine(isSafePublicUrl, 'URL must be a safe public HTTP(S) address.')
        .optional(),
      categories: z.array(z.string().min(2).max(32)).max(6).optional(),
    })
    .optional(),
});

export async function POST(request: Request) {
  const rawBody = await request.text();
  const valid = await verifyQStashRequest(request, rawBody);
  if (!valid) {
    return NextResponse.json({ error: 'Invalid QStash signature.' }, { status: 401 });
  }

  const parsed = bodySchema.safeParse(JSON.parse(rawBody || '{}'));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid payload.' }, { status: 400 });
  }

  const result = await runDraftGenerationJob(parsed.data.jobId, parsed.data.customTopic);
  return NextResponse.json(result, { status: result.ok ? 200 : 500 });
}
