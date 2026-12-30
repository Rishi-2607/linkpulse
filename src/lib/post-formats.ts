export const CONCRETE_POST_FORMATS = [
  'ARTICLE',
  'INFORMATIONAL',
  'KNOWLEDGE',
  'LISTICLE',
  'BUILDER_STORY',
] as const;

export const ALL_POST_FORMATS = [...CONCRETE_POST_FORMATS, 'RANDOM'] as const;

export type ConcretePostFormat = (typeof CONCRETE_POST_FORMATS)[number];
export type PostFormat = (typeof ALL_POST_FORMATS)[number];

export interface PostFormatMeta {
  key: PostFormat;
  label: string;
  shortLabel: string;
  description: string;
  targetLength: string;
  promptGuide: string;
  visualMood: string;
}

export const POST_FORMAT_META: Record<PostFormat, PostFormatMeta> = {
  ARTICLE: {
    key: 'ARTICLE',
    label: 'Article',
    shortLabel: 'Article',
    description: 'Deep-dive mini-article with thesis, structured sections, and takeaway.',
    targetLength: '1,400–2,400 chars',
    promptGuide: `Format: ARTICLE (Structured LinkedIn mini-article)
- Hook: Strong thesis or provocative technical observation (1–2 punchy lines).
- Body: 3–4 short, clearly separated thematic paragraphs (NO markdown headers or ##; use crisp opening phrases followed by a line break). Explain context, core mechanism/implications, real-world trade-offs, and practical takeaway.
- Target length: ~1,400 to 2,200 characters.
- CTA: Thoughtful open-ended question inviting experienced engineers to share their take.`,
    visualMood: 'editorial magazine illustration with layered architectural depth and balanced focal geometry',
  },
  INFORMATIONAL: {
    key: 'INFORMATIONAL',
    label: 'Informational',
    shortLabel: 'Info',
    description: 'Crisp briefing: what happened, why it matters, and who it affects.',
    targetLength: '700–1,300 chars',
    promptGuide: `Format: INFORMATIONAL (Crisp tech news / announcement briefing)
- Hook: Clear, direct headline statement of what changed or launched.
- Body: 3 concise paragraphs covering: (1) What happened, (2) Why it matters practically, (3) Who should pay attention or act.
- Target length: ~700 to 1,250 characters.
- CTA: Short question asking if readers plan to try or adopt it.`,
    visualMood: 'clean modern technology briefing artwork, crisp glowing signal paths, high-clarity minimalist composition',
  },
  KNOWLEDGE: {
    key: 'KNOWLEDGE',
    label: 'Knowledge',
    shortLabel: 'Knowledge',
    description: 'Educational explainer: mental model, how it works, common pitfall.',
    targetLength: '900–1,700 chars',
    promptGuide: `Format: KNOWLEDGE (Educational explainer / mental model)
- Hook: Demystify one important technical concept or pattern in plain words.
- Body: Walk through (1) the core mental model, (2) how it works under the hood or in practice, (3) one common pitfall/misconception to avoid, and (4) an actionable engineering tip.
- Target length: ~900 to 1,650 characters.
- CTA: Ask what concept or pitfall caught readers off guard.`,
    visualMood: 'blueprint-inspired conceptual diagram illustration, glowing structured nodes and clear visual flow, sleek dark studio lighting',
  },
  LISTICLE: {
    key: 'LISTICLE',
    label: 'Playbook / List',
    shortLabel: 'Playbook',
    description: 'Scannable hook + 3–5 numbered concrete takeaways.',
    targetLength: '800–1,500 chars',
    promptGuide: `Format: LISTICLE (Scannable numbered playbook)
- Hook: Crisp promise of what readers will walk away with.
- Body: 4–5 numbered points formatted as "1. Short label — one sharp, concrete sentence explaining it." Keep lines airy and scannable with blank lines between items. End with a 1-sentence synthesis.
- Target length: ~800 to 1,450 characters.
- CTA: Ask which numbered point matters most to their stack.`,
    visualMood: 'modular geometric grid artwork symbolizing distinct structured pillars, crisp symmetry and editorial polish',
  },
  BUILDER_STORY: {
    key: 'BUILDER_STORY',
    label: 'Builder Story',
    shortLabel: 'Story',
    description: 'First-person builder / showcase post: problem, build, trade-offs.',
    targetLength: '900–1,800 chars',
    promptGuide: `Format: BUILDER_STORY (Authentic builder narrative)
- Hook: Start with the concrete problem, frustration, or spark that kicked things off.
- Body: Share the journey cleanly across 4 short paragraphs: (1) The problem worth solving, (2) What was built or explored and the key design choices, (3) A real trade-off or lesson learned, (4) What comes next.
- Target length: ~900 to 1,750 characters.
- CTA: Invite honest feedback, questions, or fellow builders to share how they solved it.`,
    visualMood: 'warm modern software creator studio aesthetic, sleek abstract craftsmanship motifs representing building and shipping products',
  },
  RANDOM: {
    key: 'RANDOM',
    label: 'Random Mix',
    shortLabel: 'Random',
    description: 'Rotates automatically among the 5 formats without repeating the last one.',
    targetLength: 'Varies',
    promptGuide: '',
    visualMood: 'modern editorial tech illustration tailored to the topic',
  },
};

export const POST_FORMAT_LIST: PostFormatMeta[] = ALL_POST_FORMATS.map((k) => POST_FORMAT_META[k]);

export function isConcretePostFormat(value: string | null | undefined): value is ConcretePostFormat {
  return Boolean(value && (CONCRETE_POST_FORMATS as readonly string[]).includes(value));
}

/**
 * Resolves RANDOM into one of the 5 concrete formats, avoiding the user's most recent format when possible.
 */
export function resolvePostFormat(
  requested: PostFormat | null | undefined,
  previousFormat?: string | null,
  randomFn: () => number = Math.random,
): ConcretePostFormat {
  if (requested && requested !== 'RANDOM' && isConcretePostFormat(requested)) {
    return requested;
  }

  const pool = previousFormat
    ? CONCRETE_POST_FORMATS.filter((f) => f !== previousFormat)
    : [...CONCRETE_POST_FORMATS];
  const candidates = pool.length > 0 ? pool : [...CONCRETE_POST_FORMATS];
  const idx = Math.min(candidates.length - 1, Math.floor(Math.max(0, randomFn()) * candidates.length));
  return candidates[idx]!;
}

export const IMAGE_MODES = [
  'AI_IMAGE',
  'HYBRID',
  'CARD',
  'CUSTOM_UPLOAD',
  'TEXT_ONLY',
] as const;

export type ImageMode = (typeof IMAGE_MODES)[number];

export interface ImageModeMeta {
  key: ImageMode;
  label: string;
  description: string;
}

export const IMAGE_MODE_LIST: ImageModeMeta[] = [
  {
    key: 'AI_IMAGE',
    label: 'Clean Visual (Recommended)',
    description: 'Minimalistic, clean topic image with no text or tags.',
  },
  {
    key: 'HYBRID',
    label: 'Visual + Text Overlay',
    description: 'Minimal topic visual with optional headline overlay.',
  },
  {
    key: 'CARD',
    label: 'Branded Text Card',
    description: 'Minimal Satori typographic card ($0 quota).',
  },
  {
    key: 'CUSTOM_UPLOAD',
    label: 'My Image',
    description: 'Upload your own PNG, JPEG, or WebP image (≤ 5 MB).',
  },
  {
    key: 'TEXT_ONLY',
    label: 'Text Only',
    description: 'Publish pure LinkedIn commentary without an image.',
  },
];
