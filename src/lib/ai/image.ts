import type { BrandTheme } from '@/db/schema';
import { renderBrandCardPng } from './card';

export type ImageGenerationMode = 'CARD' | 'HYBRID' | 'TEXT_ONLY';

export interface ImageGenerationResult {
  bytes: Uint8Array;
  contentType: 'image/png';
  source: 'satori-card' | 'hybrid-cloudflare-flux' | 'hybrid-pollinations';
}

async function generateCloudflareFluxBackground(
  prompt: string,
  accountId: string,
  apiToken: string,
): Promise<string> {
  const res = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/@cf/black-forest-labs/flux-1-schnell`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        prompt: `${prompt}. Abstract editorial background, no text, no letters, no watermark.`,
        num_steps: 4,
      }),
      signal: AbortSignal.timeout(25_000),
    },
  );

  if (!res.ok) {
    throw new Error(`Cloudflare FLUX HTTP ${res.status}`);
  }

  const data = (await res.json()) as { result?: { image?: string } };
  if (!data.result?.image) {
    throw new Error('Cloudflare FLUX returned empty image payload.');
  }
  return `data:image/jpeg;base64,${data.result.image}`;
}

async function generatePollinationsBackground(prompt: string): Promise<string> {
  const cleanPrompt = encodeURIComponent(
    `${prompt}. Minimal dark editorial tech background, no text, no watermark.`,
  );
  const res = await fetch(
    `https://image.pollinations.ai/prompt/${cleanPrompt}?width=1200&height=627&nologo=true`,
    { signal: AbortSignal.timeout(20_000) },
  );
  if (!res.ok) {
    throw new Error(`Pollinations HTTP ${res.status}`);
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  return `data:image/jpeg;base64,${buffer.toString('base64')}`;
}

/**
 * Generates the optimal LinkedIn visual using the zero-card hybrid pipeline:
 * - CARD: crisp Satori PNG card ($0 quota, zero garbled text)
 * - HYBRID: Cloudflare Workers AI FLUX.1 Schnell (or Pollinations fallback) + Satori text overlay
 *   (falls back cleanly to pure CARD if AI image generation is unavailable)
 */
export async function generatePostVisual(params: {
  mode: ImageGenerationMode;
  category: string;
  headline: string;
  subtext: string;
  sourceLabel: string;
  imagePrompt: string;
  theme: BrandTheme;
  cloudflareAccountId?: string;
  cloudflareApiToken?: string;
}): Promise<ImageGenerationResult | null> {
  if (params.mode === 'TEXT_ONLY') {
    return null;
  }

  if (params.mode === 'HYBRID') {
    const accountId = params.cloudflareAccountId ?? process.env.CLOUDFLARE_ACCOUNT_ID;
    const apiToken = params.cloudflareApiToken ?? process.env.CLOUDFLARE_API_TOKEN;

    if (accountId && apiToken) {
      try {
        const bg = await generateCloudflareFluxBackground(params.imagePrompt, accountId, apiToken);
        const bytes = await renderBrandCardPng({
          category: params.category,
          headline: params.headline,
          subtext: params.subtext,
          sourceLabel: params.sourceLabel,
          theme: params.theme,
          backgroundImageDataUrl: bg,
        });
        return { bytes, contentType: 'image/png', source: 'hybrid-cloudflare-flux' };
      } catch {
        // Fall through to Pollinations fallback
      }
    }

    try {
      const bg = await generatePollinationsBackground(params.imagePrompt);
      const bytes = await renderBrandCardPng({
        category: params.category,
        headline: params.headline,
        subtext: params.subtext,
        sourceLabel: params.sourceLabel,
        theme: params.theme,
        backgroundImageDataUrl: bg,
      });
      return { bytes, contentType: 'image/png', source: 'hybrid-pollinations' };
    } catch {
      // Fall through cleanly to pure Satori card
    }
  }

  const bytes = await renderBrandCardPng({
    category: params.category,
    headline: params.headline,
    subtext: params.subtext,
    sourceLabel: params.sourceLabel,
    theme: params.theme,
  });

  return { bytes, contentType: 'image/png', source: 'satori-card' };
}
