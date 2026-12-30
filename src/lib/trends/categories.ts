export interface TrendCategoryDef {
  id: string;
  label: string;
  description: string;
  /** High-precision keywords matched on word boundaries (weight 2) */
  primaryKeywords: string[];
  /** Supporting context keywords (weight 1) */
  secondaryKeywords: string[];
  /** Query string used for live HN Algolia niche search */
  hnQuery: string;
  /** GitHub search topic/keyword query */
  githubQuery: string;
  /** Dev.to tag slug */
  devtoTag: string;
}

export const TREND_CATEGORIES: TrendCategoryDef[] = [
  {
    id: 'ai-ml',
    label: 'AI & ML',
    description: 'LLMs, AI agents, inference, RAG, and model releases',
    primaryKeywords: [
      'ai', 'artificial intelligence', 'machine learning', 'ml', 'llm', 'llms',
      'gpt', 'gpt-4', 'gpt-5', 'claude', 'gemini', 'llama', 'mistral', 'deepseek',
      'qwen', 'openai', 'anthropic', 'hugging face', 'huggingface', 'transformer',
      'diffusion', 'rag', 'fine-tuning', 'finetuning', 'embedding', 'embeddings',
      'vector database', 'ai agent', 'ai agents', 'agentic', 'mcp', 'model context protocol',
      'vllm', 'ollama', 'pytorch', 'tensorflow', 'cursor', 'copilot', 'whisper',
      'neural network', 'multimodal', 'prompt engineering', 'stable diffusion', 'flux',
    ],
    secondaryKeywords: [
      'inference', 'tokenizer', 'benchmark', 'reasoning model', 'weights', 'lora',
      'gpu', 'cuda', 'quantization', 'evaluation', 'guardrails',
    ],
    hnQuery: 'LLM OR "AI agent" OR OpenAI OR Anthropic OR Gemini',
    githubQuery: 'topic:llm OR topic:ai-agent OR topic:machine-learning',
    devtoTag: 'ai',
  },
  {
    id: 'nextjs',
    label: 'Next.js',
    description: 'App Router, Server Components, Turbopack, and Vercel',
    primaryKeywords: [
      'next.js', 'nextjs', 'app router', 'turbopack', 'vercel', 'server action',
      'server actions', 'react server components', 'rsc', 'next/image', 'next/font',
      'next-auth', 'auth.js',
    ],
    secondaryKeywords: [
      'isr', 'ssr', 'static generation', 'middleware', 'edge runtime', 'ppr',
    ],
    hnQuery: '"Next.js" OR NextJS OR Turbopack OR Vercel',
    githubQuery: 'nextjs in:name,description,topics',
    devtoTag: 'nextjs',
  },
  {
    id: 'react',
    label: 'React',
    description: 'React 19, hooks, state management, Vite, and UI ecosystems',
    primaryKeywords: [
      'react', 'react 19', 'reactjs', 'jsx', 'tsx', 'react native', 'tanstack',
      'zustand', 'redux', 'recoil', 'react compiler', 'radix ui', 'shadcn',
      'framer motion', 'remix', 'react router', 'vite', 'storybook',
    ],
    secondaryKeywords: [
      'hooks', 'useeffect', 'suspense', 'hydration', 'component library', 'spa',
    ],
    hnQuery: 'React OR "React 19" OR TanStack OR Vite',
    githubQuery: 'topic:react OR topic:reactjs',
    devtoTag: 'react',
  },
  {
    id: 'web-dev',
    label: 'Web Dev',
    description: 'TypeScript, CSS, browsers, performance, and frontend standards',
    primaryKeywords: [
      'typescript', 'javascript', 'ecmascript', 'css', 'tailwind', 'tailwindcss',
      'html', 'html5', 'webassembly', 'wasm', 'webgl', 'webgpu', 'browser',
      'chrome', 'firefox', 'safari', 'webkit', 'frontend', 'front-end', 'dom',
      'web component', 'web components', 'astro', 'svelte', 'vue', 'solidjs', 'bun', 'deno',
      'eslint', 'biome', 'playwright', 'core web vitals', 'accessibility', 'a11y', 'pwa',
    ],
    secondaryKeywords: [
      'bundler', 'polyfill', 'viewport', 'canvas', 'svg', 'http/3', 'web api',
    ],
    hnQuery: 'TypeScript OR CSS OR Tailwind OR WebAssembly OR Browser',
    githubQuery: 'topic:typescript OR topic:webdev OR topic:tailwindcss',
    devtoTag: 'webdev',
  },
  {
    id: 'backend',
    label: 'Backend & DB',
    description: 'APIs, Postgres, Node.js, Go, Rust, queues, and distributed systems',
    primaryKeywords: [
      'backend', 'back-end', 'node.js', 'nodejs', 'express', 'fastify', 'hono',
      'postgres', 'postgresql', 'sqlite', 'mysql', 'mongodb', 'redis', 'clickhouse',
      'duckdb', 'neon', 'supabase', 'prisma', 'drizzle', 'graphql', 'grpc', 'rest api',
      'kafka', 'rabbitmq', 'qstash', 'queue', 'microservice', 'microservices',
      'distributed system', 'distributed systems', 'database', 'sql', 'orm',
      'golang', 'go lang', 'rust', 'django', 'fastapi', 'spring boot', 'elixir',
    ],
    secondaryKeywords: [
      'api', 'webhook', 'schema', 'migration', 'indexing', 'latency', 'caching',
      'replication', 'sharding', 'acid', 'transaction',
    ],
    hnQuery: 'PostgreSQL OR SQLite OR Redis OR FastAPI OR Hono OR Drizzle',
    githubQuery: 'topic:backend OR topic:postgresql OR topic:api',
    devtoTag: 'backend',
  },
  {
    id: 'devops',
    label: 'Cloud & DevOps',
    description: 'Docker, Kubernetes, Cloudflare, AWS, CI/CD, and observability',
    primaryKeywords: [
      'devops', 'docker', 'kubernetes', 'k8s', 'terraform', 'opentofu', 'ansible',
      'ci/cd', 'github actions', 'aws', 'gcp', 'azure', 'cloudflare', 'workers',
      'serverless', 'linux', 'nginx', 'caddy', 'prometheus', 'grafana', 'opentelemetry',
      'observability', 'helm', 'containers', 'container', 'nixos', 'homelab',
      'self-host', 'self-hosted', 'vps', 'hetzner', 'fly.io', 'railway',
    ],
    secondaryKeywords: [
      'deploy', 'deployment', 'cluster', 'pipeline', 'uptime', 'sre', 'infrastructure',
      'iac', 'zero-downtime', 'load balancer',
    ],
    hnQuery: 'Docker OR Kubernetes OR Cloudflare OR Terraform OR Self-Hosted',
    githubQuery: 'topic:devops OR topic:docker OR topic:kubernetes',
    devtoTag: 'devops',
  },
  {
    id: 'open-source',
    label: 'Open Source',
    description: 'Notable open-source launches, licenses, tools, and releases',
    primaryKeywords: [
      'open source', 'open-source', 'oss', 'mit license', 'apache 2.0', 'gpl',
      'agpl', 'show hn', 'self-hosted alternative', 'open alternative', 'maintainer',
      'pull request', 'fork', 'changelog',
    ],
    secondaryKeywords: [
      'github', 'gitlab', 'repository', 'license', 'community-driven', 'stars',
      'contributor', 'release', 'v1.0', 'v2.0',
    ],
    hnQuery: '"open source" OR "open-source" OR "Show HN"',
    githubQuery: 'stars:>150',
    devtoTag: 'opensource',
  },
  {
    id: 'security',
    label: 'Security',
    description: 'CVEs, OAuth, zero-trust, cryptography, supply chain, and AppSec',
    primaryKeywords: [
      'security', 'cybersecurity', 'vulnerability', 'vulnerabilities', 'cve', 'exploit',
      'zero-day', '0-day', 'oauth', 'oidc', 'passkey', 'passkeys', 'webauthn', 'jwt',
      'encryption', 'cryptography', 'tls', 'ssl', 'xss', 'csrf', 'sql injection',
      'ssrf', 'rce', 'malware', 'phishing', 'ransomware', 'breach', 'backdoor',
      'supply chain attack', 'zero trust', 'pentest', 'appsec', 'sandbox', 'secret leak',
    ],
    secondaryKeywords: [
      'auth', 'authentication', 'authorization', 'firewall', 'mfa', '2fa',
      'certificate', 'audit', 'hardening', 'patch',
    ],
    hnQuery: 'CVE OR vulnerability OR OAuth OR passkey OR cybersecurity OR breach',
    githubQuery: 'topic:security OR topic:cybersecurity',
    devtoTag: 'security',
  },
];

export const CATEGORY_MAP = new Map<string, TrendCategoryDef>(
  TREND_CATEGORIES.map((c) => [c.id, c]),
);

export const ALL_NICHE_IDS = TREND_CATEGORIES.map((c) => c.id);

export function getCategoryLabel(id: string): string {
  return CATEGORY_MAP.get(id.toLowerCase())?.label ?? id;
}
