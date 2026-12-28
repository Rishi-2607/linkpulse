import type { ClusteredTopic } from './cluster';

const NICHE_KEYWORDS: Record<string, string[]> = {
  nextjs: ['next.js', 'nextjs', 'app router', 'rsc', 'server component', 'vercel'],
  react: ['react', 'hooks', 'tanstack', 'redux', 'vite', 'jsx'],
  'ai-ml': ['ai', 'llm', 'gpt', 'claude', 'gemini', 'agent', 'model', 'diffusion', 'rag', 'inference', 'openai', 'anthropic', 'mcp'],
  'web-dev': ['typescript', 'javascript', 'css', 'tailwind', 'html', 'browser', 'frontend', 'web'],
  backend: ['node.js', 'nodejs', 'express', 'postgres', 'neon', 'database', 'api', 'redis', 'graphql', 'mongodb'],
  devops: ['docker', 'kubernetes', 'ci/cd', 'terraform', 'aws', 'cloudflare', 'deploy', 'linux', 'serverless'],
  'open-source': ['open source', 'open-source', 'github', 'repo', 'mit license', 'release'],
  security: ['security', 'vulnerability', 'cve', 'auth', 'oauth', 'encryption', 'xss', 'csrf'],
};

export function inferNicheTags(title: string, summary: string): string[] {
  const haystack = `${title} ${summary}`.toLowerCase();
  const matched: string[] = [];

  for (const [niche, keywords] of Object.entries(NICHE_KEYWORDS)) {
    if (keywords.some((kw) => haystack.includes(kw))) {
      matched.push(niche);
    }
  }

  return matched.length > 0 ? matched : ['tech'];
}

/**
 * Velocity + exponential recency decay + cross-source confirmation ranking.
 */
export function scoreTopic(topic: ClusteredTopic, now = Date.now()): number {
  const ageHours = Math.max(1, (now - topic.publishedAt.getTime()) / (1000 * 60 * 60));
  const velocity = topic.combinedRawScore / Math.pow(ageHours + 2, 0.85);
  const decay = Math.exp(-0.025 * ageHours);
  const crossSourceBoost = 1 + 0.35 * (topic.sourceCount - 1);
  return Number((velocity * decay * crossSourceBoost).toFixed(3));
}
