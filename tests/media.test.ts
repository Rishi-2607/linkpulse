import { describe, expect, it } from 'vitest';
import {
  detectImageMimeFromBytes,
  MAX_MEDIA_BYTES,
  validateImageUpload,
} from '@/lib/media';

describe('media upload validation', () => {
  it('accepts valid PNG and JPEG magic bytes', () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

    expect(detectImageMimeFromBytes(png)).toBe('image/png');
    expect(detectImageMimeFromBytes(jpg)).toBe('image/jpeg');
    expect(validateImageUpload(png).ok).toBe(true);
    expect(validateImageUpload(jpg).ok).toBe(true);
  });

  it('rejects empty buffers, spoofed SVG/HTML payloads, and oversized images', () => {
    expect(validateImageUpload(new Uint8Array([])).ok).toBe(false);

    const svgBytes = new TextEncoder().encode('<svg onload="alert(1)"></svg>');
    expect(validateImageUpload(svgBytes).ok).toBe(false);

    const oversized = new Uint8Array(MAX_MEDIA_BYTES + 1);
    oversized[0] = 0x89;
    oversized[1] = 0x50;
    oversized[2] = 0x4e;
    oversized[3] = 0x47;
    oversized[4] = 0x0d;
    oversized[5] = 0x0a;
    oversized[6] = 0x1a;
    oversized[7] = 0x0a;
    expect(validateImageUpload(oversized).ok).toBe(false);
  });
});
