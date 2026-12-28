export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB recommended limit

interface InitializeUploadResponse {
  value: {
    uploadUrlExpiresAt: number;
    uploadUrl: string;
    image: string; // urn:li:image:...
  };
}

export class LinkedInMediaError extends Error {
  constructor(
    message: string,
    public readonly statusCode?: number,
    public readonly retryable = false,
  ) {
    super(message);
    this.name = 'LinkedInMediaError';
  }
}

/**
 * 2-step LinkedIn Images API upload workflow.
 * Note: w_member_social is write-only for images; never GET the image URN afterwards.
 */
export async function uploadImageToLinkedIn(params: {
  accessToken: string;
  ownerUrn: string;
  imageBytes: Uint8Array;
  contentType: 'image/png' | 'image/jpeg';
  apiVersion?: string;
}): Promise<string> {
  if (params.imageBytes.byteLength === 0) {
    throw new LinkedInMediaError('Image buffer is empty.');
  }
  if (params.imageBytes.byteLength > MAX_IMAGE_BYTES) {
    throw new LinkedInMediaError(
      `Image exceeds 5 MB limit (${params.imageBytes.byteLength} bytes).`,
    );
  }

  const apiVersion = params.apiVersion ?? process.env.LINKEDIN_API_VERSION ?? '202610';

  const initRes = await fetch('https://api.linkedin.com/rest/images?action=initializeUpload', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      'Content-Type': 'application/json',
      'LinkedIn-Version': apiVersion,
      'X-Restli-Protocol-Version': '2.0.0',
    },
    body: JSON.stringify({
      initializeUploadRequest: {
        owner: params.ownerUrn,
      },
    }),
    signal: AbortSignal.timeout(15_000),
  });

  if (!initRes.ok) {
    const errText = await initRes.text().catch(() => '');
    throw new LinkedInMediaError(
      `LinkedIn image initializeUpload failed (${initRes.status}): ${errText.slice(0, 300)}`,
      initRes.status,
      initRes.status === 429 || initRes.status >= 500,
    );
  }

  const initJson = (await initRes.json()) as InitializeUploadResponse;
  const { uploadUrl, image } = initJson.value;

  const uploadRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      'Content-Type': params.contentType,
    },
    body: new Blob([new Uint8Array(params.imageBytes)], { type: params.contentType }),
    signal: AbortSignal.timeout(30_000),
  });

  if (!uploadRes.ok) {
    const errText = await uploadRes.text().catch(() => '');
    throw new LinkedInMediaError(
      `LinkedIn binary image upload failed (${uploadRes.status}): ${errText.slice(0, 300)}`,
      uploadRes.status,
      uploadRes.status === 429 || uploadRes.status >= 500,
    );
  }

  return image;
}
