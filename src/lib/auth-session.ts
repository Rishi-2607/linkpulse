import { auth } from './auth';

/**
 * Resolves the authenticated LinkPulse user UUID from the Auth.js JWT session.
 */
export async function getAuthenticatedUserId(): Promise<string | null> {
  try {
    const session = await auth();
    const id = session?.user?.id;
    return typeof id === 'string' && id.length > 0 ? id : null;
  } catch {
    return null;
  }
}

export function isAuthConfigured(): boolean {
  const hasGithub = Boolean(process.env.AUTH_GITHUB_ID && process.env.AUTH_GITHUB_SECRET);
  const hasGoogle = Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);
  return hasGithub || hasGoogle;
}
