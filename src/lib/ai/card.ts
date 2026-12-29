import { readFile } from 'node:fs/promises';
import path from 'node:path';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import type { BrandTheme } from '@/db/schema';

export interface BrandCardInput {
  category: string;
  headline: string;
  subtext: string;
  sourceLabel: string;
  theme: BrandTheme;
  backgroundImageDataUrl?: string;
}

let cachedFontBuffer: ArrayBuffer | null = null;

async function loadInterFont(): Promise<ArrayBuffer> {
  if (cachedFontBuffer) return cachedFontBuffer;

  // Prefer bundled local font file so Satori never fails on external CDN outages
  try {
    const localPath = path.join(process.cwd(), 'src', 'assets', 'inter-latin-700-normal.woff');
    const file = await readFile(localPath);
    cachedFontBuffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
    return cachedFontBuffer;
  } catch {
    // Fallback to jsDelivr CDN when local font file is not yet downloaded
  }

  const res = await fetch(
    'https://cdn.jsdelivr.net/npm/@fontsource/inter@5.0.16/files/inter-latin-700-normal.woff',
    { signal: AbortSignal.timeout(10_000) },
  );
  if (!res.ok) {
    throw new Error(`Failed to fetch card font (${res.status}).`);
  }
  cachedFontBuffer = await res.arrayBuffer();
  return cachedFontBuffer;
}

/**
 * Renders a crisp 1200x627 LinkedIn PNG card using Satori + Resvg.
 * Costs $0 AI quota, guarantees zero garbled text, and supports optional AI background overlay.
 */
export async function renderBrandCardPng(input: BrandCardInput): Promise<Uint8Array> {
  const fontData = await loadInterFont();
  const { theme } = input;

  const element = {
    type: 'div',
    props: {
      style: {
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        width: '1200px',
        height: '627px',
        padding: '56px 64px',
        backgroundColor: theme.background,
        backgroundImage: input.backgroundImageDataUrl
          ? `linear-gradient(135deg, rgba(9,14,17,0.88) 0%, rgba(17,26,30,0.78) 100%), url(${input.backgroundImageDataUrl})`
          : `radial-gradient(circle at 90% 10%, ${theme.accent}22 0%, ${theme.background} 55%)`,
        backgroundSize: 'cover',
        color: theme.textPrimary,
        fontFamily: 'Inter',
        border: `2px solid ${theme.surface}`,
      },
      children: [
        {
          type: 'div',
          props: {
            style: {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            },
            children: [
              {
                type: 'div',
                props: {
                  style: {
                    display: 'flex',
                    alignItems: 'center',
                    padding: '10px 22px',
                    borderRadius: '999px',
                    backgroundColor: `${theme.accent}1a`,
                    border: `1px solid ${theme.accent}66`,
                    color: theme.accent,
                    fontSize: '20px',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.08em',
                  },
                  children: input.category.slice(0, 24),
                },
              },
              {
                type: 'div',
                props: {
                  style: {
                    fontSize: '20px',
                    color: theme.textMuted,
                    fontWeight: 700,
                  },
                  children: input.sourceLabel.slice(0, 32),
                },
              },
            ],
          },
        },
        {
          type: 'div',
          props: {
            style: {
              display: 'flex',
              flexDirection: 'column',
              gap: '22px',
              marginTop: '20px',
              marginBottom: '20px',
            },
            children: [
              {
                type: 'div',
                props: {
                  style: {
                    fontSize: input.headline.length > 48 ? '48px' : '58px',
                    lineHeight: 1.12,
                    fontWeight: 700,
                    color: theme.textPrimary,
                    maxWidth: '1040px',
                  },
                  children: input.headline,
                },
              },
              {
                type: 'div',
                props: {
                  style: {
                    fontSize: '28px',
                    lineHeight: 1.38,
                    color: theme.textMuted,
                    maxWidth: '960px',
                  },
                  children: input.subtext,
                },
              },
            ],
          },
        },
        {
          type: 'div',
          props: {
            style: {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingTop: '24px',
              borderTop: `1px solid ${theme.textMuted}33`,
            },
            children: [
              {
                type: 'div',
                props: {
                  style: {
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    fontSize: '22px',
                    color: theme.accent,
                    fontWeight: 700,
                  },
                  children: theme.handle,
                },
              },
              {
                type: 'div',
                props: {
                  style: {
                    fontSize: '18px',
                    color: theme.textMuted,
                  },
                  children: 'Generated with LinkPulse',
                },
              },
            ],
          },
        },
      ],
    },
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const svg = await satori(element as any, {
    width: 1200,
    height: 627,
    fonts: [
      {
        name: 'Inter',
        data: fontData,
        weight: 700,
        style: 'normal',
      },
    ],
  });

  const resvg = new Resvg(svg, { fitTo: { mode: 'width', value: 1200 } });
  return resvg.render().asPng();
}
