const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export interface UploadedMediaResult {
  mediaId: string;
  url: string;
  contentType: string;
  byteSize: number;
}

async function convertFileToPng(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file);
  const maxWidth = 1600;
  const scale = bitmap.width > maxWidth ? maxWidth / bitmap.width : 1;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize image canvas.');
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/png', 0.92),
  );
  if (!blob) throw new Error('Could not convert image to PNG.');
  const baseName = file.name.replace(/\.[^.]+$/, '') || 'upload';
  return new File([blob], `${baseName}.png`, { type: 'image/png' });
}

/**
 * Validates and uploads a PNG, JPEG, or WebP image (WebP auto-converted to PNG for LinkedIn API).
 */
export async function uploadPostImage(rawFile: File): Promise<UploadedMediaResult> {
  let file = rawFile;
  if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(rawFile.type)) {
    throw new Error('Please upload a PNG, JPEG, or WebP image.');
  }

  if (rawFile.type === 'image/webp' || rawFile.size > MAX_UPLOAD_BYTES) {
    file = await convertFileToPng(rawFile);
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('Image is still larger than 5 MB. Please choose a smaller image.');
  }

  const form = new FormData();
  form.append('file', file);

  const res = await fetch('/api/media', {
    method: 'POST',
    body: form,
  });

  const data = (await res.json().catch(() => ({}))) as UploadedMediaResult & { error?: string };
  if (res.status === 401) {
    throw new Error('Sign in with LinkedIn on /login before uploading images.');
  }
  if (!res.ok || !data.mediaId) {
    throw new Error(data.error ?? 'Failed to upload image.');
  }
  return data;
}
