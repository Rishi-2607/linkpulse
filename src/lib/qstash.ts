import { Client, Receiver } from '@upstash/qstash';
import { getAppUrl } from './env';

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
 * Falls back cleanly to a warning log when QSTASH_TOKEN is absent in local dev.
 */
export async function enqueueInternalJob(params: {
  path: string;
  body: Record<string, unknown>;
  notBeforeUnix?: number;
  deduplicationId?: string;
  retries?: number;
}): Promise<{ queued: boolean; messageId?: string }> {
  const token = process.env.QSTASH_TOKEN;
  if (!token) {
    console.warn(`[QStash dev fallback] Would enqueue ${params.path}`, params.body);
    return { queued: false };
  }

  const client = new Client({ token });
  const targetUrl = `${getAppUrl()}${params.path}`;

  const res = await client.publishJSON({
    url: targetUrl,
    body: params.body,
    retries: params.retries ?? 3,
    ...(params.notBeforeUnix && params.notBeforeUnix > Math.floor(Date.now() / 1000)
      ? { notBefore: params.notBeforeUnix }
      : {}),
    ...(params.deduplicationId ? { deduplicationId: params.deduplicationId } : {}),
  });

  return { queued: true, messageId: res.messageId };
}
