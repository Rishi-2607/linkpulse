/**
 * Builds a clickable LinkedIn post permalink when a real post URN was returned.
 * Returns null for dry-run or placeholder URNs so the UI never links to a 404.
 */
export function buildLinkedInPermalink(
  postUrn: string | null,
  isDryRun: boolean,
): string | null {
  if (!postUrn || isDryRun || postUrn.includes('dryrun') || postUrn.includes('unknown')) {
    return null;
  }
  return `https://www.linkedin.com/feed/update/${encodeURIComponent(postUrn)}/`;
}
