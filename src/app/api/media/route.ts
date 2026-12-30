import { NextResponse } from 'next/server';
import { getAuthenticatedUserId } from '@/lib/auth-session';
import { MAX_MEDIA_BYTES, savePostMedia } from '@/lib/media';

export async function POST(request: Request) {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const contentType = request.headers.get('content-type') ?? '';
  try {
    let bytes: Uint8Array;
    let filename: string | null = null;

    if (contentType.includes('multipart/form-data')) {
      const form = await request.formData();
      const file = form.get('file');
      if (!file || !(file instanceof File)) {
        return NextResponse.json({ error: 'Missing image file field.' }, { status: 400 });
      }
      if (file.size > MAX_MEDIA_BYTES) {
        return NextResponse.json({ error: 'Image exceeds the 5 MB limit.' }, { status: 413 });
      }
      filename = file.name || null;
      bytes = new Uint8Array(await file.arrayBuffer());
    } else {
      const json = (await request.json().catch(() => null)) as {
        dataUrl?: string;
        filename?: string;
      } | null;
      if (!json?.dataUrl) {
        return NextResponse.json({ error: 'Provide multipart file or base64 dataUrl.' }, { status: 400 });
      }
      const match = /^data:image\/(?:png|jpeg|jpg);base64,([A-Za-z0-9+/=]+)$/.exec(json.dataUrl);
      if (!match?.[1]) {
        return NextResponse.json({ error: 'Invalid base64 image payload (PNG or JPEG only).' }, { status: 400 });
      }
      filename = json.filename ?? null;
      bytes = new Uint8Array(Buffer.from(match[1], 'base64'));
    }

    const stored = await savePostMedia({
      userId,
      kind: 'CUSTOM_UPLOAD',
      bytes,
      originalFilename: filename,
    });

    return NextResponse.json({ ok: true, mediaId: stored.id, ...stored }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Image upload failed.' },
      { status: 400 },
    );
  }
}
