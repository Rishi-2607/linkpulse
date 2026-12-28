import { Redis } from '@upstash/redis';
import { Ratelimit } from '@upstash/ratelimit';

const GLOBAL_LI_BACKOFF_KEY = 'linkpulse:linkedin:global_backoff_until';

function getRedisClient(): Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  return new Redis({ url, token });
}

export async function checkGenerationRateLimit(userId: string, maxPerDay = 5): Promise<boolean> {
  const redis = getRedisClient();
  if (!redis) return true; // Fail open when Redis is unconfigured in local dev

  const ratelimit = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(maxPerDay, '24 h'),
    prefix: 'linkpulse:gen',
  });
  const { success } = await ratelimit.limit(userId);
  return success;
}

export async function setGlobalLinkedInBackoff(retryAfterSeconds: number): Promise<void> {
  const redis = getRedisClient();
  if (!redis) return;
  const until = Date.now() + retryAfterSeconds * 1000;
  await redis.set(GLOBAL_LI_BACKOFF_KEY, String(until), { ex: Math.max(60, retryAfterSeconds) });
}

export async function isGlobalLinkedInBackedOff(): Promise<boolean> {
  const redis = getRedisClient();
  if (!redis) return false;
  const raw = await redis.get<string>(GLOBAL_LI_BACKOFF_KEY);
  if (!raw) return false;
  return Number(raw) > Date.now();
}
