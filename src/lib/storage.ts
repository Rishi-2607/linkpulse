import { createClient } from '@supabase/supabase-js';

export interface StoredMedia {
  storageKey: string;
  publicUrl: string;
  expiresAt: Date;
}

export interface StorageAdapter {
  uploadImage(key: string, bytes: Uint8Array, contentType: 'image/png' | 'image/jpeg'): Promise<StoredMedia>;
  downloadImage(key: string): Promise<Uint8Array>;
  deleteImage(key: string): Promise<void>;
}

/**
 * Supabase Storage adapter (1 GB free, NO credit card required).
 * Ephemeral 7-day TTL keeps free usage low and regular deletes keep the project active.
 */
export function createSupabaseStorageAdapter(): StorageAdapter {
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const bucket = process.env.SUPABASE_STORAGE_BUCKET ?? 'linkpulse-media';

  if (!url || !serviceKey) {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured.');
  }

  const client = createClient(url, serviceKey, { auth: { persistSession: false } });

  return {
    async uploadImage(key, bytes, contentType) {
      const { error } = await client.storage.from(bucket).upload(key, bytes, {
        contentType,
        upsert: true,
      });
      if (error) {
        throw new Error(`Supabase Storage upload failed: ${error.message}`);
      }

      const { data } = client.storage.from(bucket).getPublicUrl(key);
      return {
        storageKey: key,
        publicUrl: data.publicUrl,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      };
    },

    async downloadImage(key) {
      const { data, error } = await client.storage.from(bucket).download(key);
      if (error || !data) {
        throw new Error(`Supabase Storage download failed: ${error?.message ?? 'no data'}`);
      }
      return new Uint8Array(await data.arrayBuffer());
    },

    async deleteImage(key) {
      const { error } = await client.storage.from(bucket).remove([key]);
      if (error) {
        throw new Error(`Supabase Storage delete failed: ${error.message}`);
      }
    },
  };
}
