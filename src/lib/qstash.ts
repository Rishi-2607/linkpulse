import { Receiver } from '@upstash/qstash';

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
