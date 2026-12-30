import { z } from 'zod';

const envSchema = z.object({
  NEXT_PUBLIC_APP_URL: z.string().url().default('http://localhost:3000'),
  DATABASE_URL: z.string().min(1),
  LINKEDIN_CLIENT_ID: z.string().min(1).optional(),
  LINKEDIN_CLIENT_SECRET: z.string().min(1).optional(),
  LINKEDIN_REDIRECT_URI: z.string().url().optional(),
  LINKEDIN_API_VERSION: z.string().regex(/^\d{6}$/).default('202610'),
  LINKEDIN_DRY_RUN: z.string().default('true'),
  GEMINI_API_KEY: z.string().optional(),
  GROQ_API_KEY: z.string().optional(),
  CLOUDFLARE_ACCOUNT_ID: z.string().optional(),
  CLOUDFLARE_API_TOKEN: z.string().optional(),
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  SUPABASE_STORAGE_BUCKET: z.string().default('linkpulse-media'),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default('LinkPulse <noreply@example.com>'),
});

export function isDryRun(): boolean {
  return (process.env.LINKEDIN_DRY_RUN ?? 'true').toLowerCase() !== 'false';
}

export function getAppUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? process.env.AUTH_URL ?? 'http://localhost:3000').replace(/\/$/, '');
}

export function isLocalAppUrl(): boolean {
  try {
    const host = new URL(getAppUrl()).hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
  } catch {
    return true;
  }
}

export function validateRuntimeEnv() {
  return envSchema.parse(process.env);
}
