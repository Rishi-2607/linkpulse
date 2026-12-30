import { Client, Receiver } from '@upstash/qstash';
import { getAppUrl, isLocalAppUrl } from './env';

/**
 * Verifies Upstash QStash HMAC signature on every internal worker route.
 */
export async function verifyQStashRequest(request: Request, rawBody: string): Promise<boolean> {
  const currentSigningKey = process.env.QSTASH_CURRENT_SIGNING_KEY;
  const nextSigningKey = process.env.QSTASH_NEXT_SIGNING_KEY;

  if (!currentSigningKey || !nextSigningKey) {
    // Only allow unsigned local requests when explicitly running in development
    return process.env.NODE_ENV === 'development';
  }

  const signature = request.headers.get('upstash-signature');
  if (!signature) return false;

  const receiver = new Receiver({ currentSigningKey, nextSigningKey });
  try {
    return await receiver.verify({
      signature,
      body: rawBody,
      url: request.url,
    });
  } catch {
    return false;
  }
}

/**
 * Enqueues an immediate or delayed QStash message to an internal worker route.
 * In local dev (localhost / 127.0.0.1 or missing QSTASH_TOKEN), executes immediate
 * draft/publish jobs directly in-process so webhooks never disappear into unreachable localhost URLs.
 */
export async function enqueueInternalJob(params: {
  path: string;
  body: Record<string, unknown>;
  notBeforeUnix?: number;
  deduplicationId?: string;
  retries?: number;
}): Promise<{ queued: boolean; mode?: 'qstash' | 'local' | 'deferred'; messageId?: string }> {
  const token = process.env.QSTASH_TOKEN;
  const nowUnix = Math.floor(Date.now() / 1000);
  const isDelayed = Boolean(params.notBeforeUnix && params.notBeforeUnix > nowUnix + 15);

  if (!token || isLocalAppUrl()) {
    if (isDelayed) {
      console.info(
        `[Local runner] Deferred ${params.path} scheduled for ${new Date(params.notBeforeUnix! * 1000).toISOString()}`,
      );
      return { queued: false, mode: 'deferred' };
    }

    const jobId = typeof params.body.jobId === 'string' ? params.body.jobId : null;
    if (jobId && params.path === '/api/internal/draft-generate') {
      const { runDraftGenerationJob } = await import('@/lib/workers/draft');
      void runDraftGenerationJob(jobId).catch((err) => {
        console.error('[Local draft worker error]', err);
      });
      return { queued: true, mode: 'local' };
    }

    if (jobId && params.path === '/api/internal/post-publish') {
      const { runPublishJob } = await import('@/lib/workers/publish');
      void runPublishJob(jobId).catch((err) => {
        console.error('[Local publish worker error]', err);
      });
      return { queued: true, mode: 'local' };
    }

    console.warn(`[Local runner fallback] Would enqueue ${params.path}`, params.body);
    return { queued: false, mode: 'local' };
  }

  const client = new Client({ token });
  const targetUrl = `${getAppUrl()}${params.path}`;

  const res = await client.publishJSON({
    url: targetUrl,
    body: params.body,
    retries: params.retries ?? 3,
    ...(params.notBeforeUnix && params.notBeforeUnix > nowUnix
      ? { notBefore: params.notBeforeUnix }
      : {}),
    ...(params.deduplicationId ? { deduplicationId: params.deduplicationId } : {}),
  });

  return { queued: true, mode: 'qstash', messageId: res.messageId };
}
