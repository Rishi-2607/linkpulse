import { createHash } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { getDb, postMedia } from '@/db';

export const MAX_MEDIA_BYTES = 5 * 1024 * 1024; // 5 MB LinkedIn image limit

export type AllowedImageMime = 'image/png' | 'image/jpeg';

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_MAGIC = [0xff, 0xd8, 0xff];

/**
 * Inspects leading magic bytes so spoofed extensions or SVG/HTML payloads are always rejected.
 */
export function detectImageMimeFromBytes(bytes: Uint8Array): AllowedImageMime | null {
  if (bytes.byteLength >= PNG_MAGIC.length) {
    const isPng = PNG_MAGIC.every((b, idx) => bytes[idx] === b);
    if (isPng) return 'image/png';
  }
  if (bytes.byteLength >= JPEG_MAGIC.length) {
    const isJpeg = JPEG_MAGIC.every((b, idx) => bytes[idx] === b);
    if (isJpeg) return 'image/jpeg';
  }
  return null;
}

export function validateImageUpload(bytes: Uint8Array): {
  ok: true;
  contentType: AllowedImageMime;
  sha256: string;
} | { ok: false; error: string } {
  if (bytes.byteLength === 0) {
    return { ok: false, error: 'Image file is empty.' };
  }
  if (bytes.byteLength > MAX_MEDIA_BYTES) {
    return { ok: false, error: 'Image exceeds the 5 MB LinkedIn limit.' };
  }
  const detected = detectImageMimeFromBytes(bytes);
  if (!detected) {
    return {
      ok: false,
      error: 'Only valid PNG or JPEG images are supported (WebP is auto-converted in the browser).',
    };
  }
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  return { ok: true, contentType: detected, sha256 };
}

export async function savePostMedia(params: {
  userId: string;
  kind: 'CUSTOM_UPLOAD' | 'AI_GENERATED';
  bytes: Uint8Array;
  originalFilename?: string | null;
}): Promise<{ id: string; contentType: AllowedImageMime; byteSize: number; url: string }> {
  const validated = validateImageUpload(params.bytes);
  if (!validated.ok) {
    throw new Error(validated.error);
  }

  const db = getDb();
  const dataBase64 = Buffer.from(params.bytes).toString('base64');

  const [created] = await db
    .insert(postMedia)
    .values({
      userId: params.userId,
      kind: params.kind,
      contentType: validated.contentType,
      byteSize: params.bytes.byteLength,
      sha256: validated.sha256,
      dataBase64,
      originalFilename: params.originalFilename?.slice(0, 120) ?? null,
    })
    .returning({
      id: postMedia.id,
      contentType: postMedia.contentType,
      byteSize: postMedia.byteSize,
    });

  if (!created) {
    throw new Error('Failed to store image in database.');
  }

  return {
    id: created.id,
    contentType: created.contentType as AllowedImageMime,
    byteSize: created.byteSize,
    url: `/api/media/${created.id}`,
  };
}

export async function loadPostMediaBytes(params: {
  mediaId: string;
  userId: string;
}): Promise<{ bytes: Uint8Array; contentType: AllowedImageMime; kind: string } | null> {
  const db = getDb();
  const [row] = await db
    .select({
      dataBase64: postMedia.dataBase64,
      contentType: postMedia.contentType,
      kind: postMedia.kind,
    })
    .from(postMedia)
    .where(and(eq(postMedia.id, params.mediaId), eq(postMedia.userId, params.userId)))
    .limit(1);

  if (!row) return null;
  const buf = Buffer.from(row.dataBase64, 'base64');
  return {
    bytes: new Uint8Array(buf),
    contentType: row.contentType === 'image/jpeg' ? 'image/jpeg' : 'image/png',
    kind: row.kind,
  };
}
