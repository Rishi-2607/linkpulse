import { sql } from 'drizzle-orm';
import {
  pgTable,
  pgEnum,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  doublePrecision,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';

export const userRoleEnum = pgEnum('user_role', ['USER', 'ADMIN']);
export const userStatusEnum = pgEnum('user_status', ['ACTIVE', 'SUSPENDED', 'DELETED']);

export const linkedinConnectionStatusEnum = pgEnum('linkedin_connection_status', [
  'ACTIVE',
  'EXPIRING_SOON',
  'EXPIRED',
  'REVOKED',
]);

export const aiProviderEnum = pgEnum('ai_provider', ['gemini', 'groq', 'cloudflare']);
export const imageModeEnum = pgEnum('image_mode', [
  'CARD',
  'HYBRID',
  'AI_IMAGE',
  'CUSTOM_UPLOAD',
  'TEXT_ONLY',
]);
export const approvalModeEnum = pgEnum('approval_mode', ['MANUAL', 'AUTO']);
export const postFormatEnum = pgEnum('post_format', [
  'ARTICLE',
  'INFORMATIONAL',
  'KNOWLEDGE',
  'LISTICLE',
  'BUILDER_STORY',
  'RANDOM',
]);
export const topicKindEnum = pgEnum('topic_kind', ['TRENDING', 'CUSTOM']);
export const mediaKindEnum = pgEnum('media_kind', ['CUSTOM_UPLOAD', 'AI_GENERATED']);

export const postJobStatusEnum = pgEnum('post_job_status', [
  'SCHEDULED',
  'GENERATING',
  'AWAITING_APPROVAL',
  'APPROVED',
  'UPLOADING_MEDIA',
  'PUBLISHING',
  'PUBLISHED',
  'RETRY_WAIT',
  'SKIPPED',
  'PAUSED_AUTH_EXPIRED',
  'AMBIGUOUS_TIMEOUT',
  'FAILED_PERMANENT',
]);

export interface BrandTheme {
  background: string;
  surface: string;
  accent: string;
  textPrimary: string;
  textMuted: string;
  handle: string;
}

export interface TrendSourceRef {
  name: string;
  url: string;
  rawScore: number;
}

export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    email: text('email').notNull(),
    name: text('name').notNull(),
    image: text('image'),
    role: userRoleEnum('role').default('USER').notNull(),
    status: userStatusEnum('status').default('ACTIVE').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('users_email_idx').on(table.email)],
);

export const linkedinConnections = pgTable(
  'linkedin_connections',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    memberUrn: text('member_urn').notNull(),
    displayName: text('display_name').notNull(),
    avatarUrl: text('avatar_url'),
    encryptedAccessToken: text('encrypted_access_token').notNull(),
    encryptionKeyVersion: text('encryption_key_version').notNull(),
    scopes: text('scopes').array().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    status: linkedinConnectionStatusEnum('status').default('ACTIVE').notNull(),
    lastWarnedStage: integer('last_warned_stage'),
    lastError: text('last_error'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('linkedin_connections_user_idx').on(table.userId),
    index('linkedin_connections_status_expires_idx').on(table.status, table.expiresAt),
  ],
);

export const userAiCredentials = pgTable(
  'user_ai_credentials',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: aiProviderEnum('provider').notNull(),
    encryptedApiKey: text('encrypted_api_key').notNull(),
    encryptionKeyVersion: text('encryption_key_version').notNull(),
    accountId: text('account_id'),
    isValid: boolean('is_valid').default(true).notNull(),
    lastVerifiedAt: timestamp('last_verified_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('user_ai_credentials_user_provider_idx').on(table.userId, table.provider)],
);

export const userPreferences = pgTable(
  'user_preferences',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    niches: text('niches')
      .array()
      .default(['nextjs', 'react', 'ai-ml', 'web-dev'])
      .notNull(),
    tone: text('tone').default('insightful builder').notNull(),
    customInstructions: text('custom_instructions').default('').notNull(),
    bannedPhrases: text('banned_phrases')
      .array()
      .default(
        sql`ARRAY['in today''s fast-paced world', 'let''s delve in', 'game-changer', 'unlock the power of', 'revolutionize']::text[]`,
      )
      .notNull(),
    brandTheme: jsonb('brand_theme')
      .$type<BrandTheme>()
      .default({
        background: '#0F172A',
        surface: '#1E293B',
        accent: '#38BDF8',
        textPrimary: '#FFFFFF',
        textMuted: '#CBD5E1',
        handle: '@linkpulse',
      })
      .notNull(),
    imageMode: imageModeEnum('image_mode').default('AI_IMAGE').notNull(),
    defaultPostFormat: postFormatEnum('default_post_format').default('RANDOM').notNull(),
    approvalMode: approvalModeEnum('approval_mode').default('MANUAL').notNull(),
    includeSourceLink: boolean('include_source_link').default(true).notNull(),
    textOnlyFallback: boolean('text_only_fallback').default(true).notNull(),
    dailyPostCap: integer('daily_post_cap').default(1).notNull(),
    visibility: text('visibility').default('CONNECTIONS').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('user_preferences_user_idx').on(table.userId)],
);

export const schedules = pgTable(
  'schedules',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    label: text('label').default('Default Tech Post').notNull(),
    daysOfWeek: integer('days_of_week').array().default([1, 3, 5]).notNull(),
    localTime: text('local_time').default('09:30').notNull(),
    timezone: text('timezone').default('Asia/Kolkata').notNull(),
    leadTimeMinutes: integer('lead_time_minutes').default(60).notNull(),
    jitterSeconds: integer('jitter_seconds').default(0).notNull(),
    nicheFilterOverride: text('niche_filter_override').array(),
    postFormatOverride: postFormatEnum('post_format_override'),
    imageModeOverride: imageModeEnum('image_mode_override'),
    approvalModeOverride: approvalModeEnum('approval_mode_override'),
    enabled: boolean('enabled').default(true).notNull(),
    nextRunAtUtc: timestamp('next_run_at_utc', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('schedules_enabled_next_run_idx').on(table.enabled, table.nextRunAtUtc),
    index('schedules_user_idx').on(table.userId),
  ],
);

export const trendTopics = pgTable(
  'trend_topics',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    canonicalUrl: text('canonical_url').notNull(),
    title: text('title').notNull(),
    summary: text('summary').default('').notNull(),
    sources: jsonb('sources').$type<TrendSourceRef[]>().default([]).notNull(),
    nicheTags: text('niche_tags').array().default(['tech']).notNull(),
    score: doublePrecision('score').default(0).notNull(),
    sourceCount: integer('source_count').default(1).notNull(),
    publishedAt: timestamp('published_at', { withTimezone: true }).defaultNow().notNull(),
    fetchedAt: timestamp('fetched_at', { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex('trend_topics_canonical_url_idx').on(table.canonicalUrl),
    index('trend_topics_score_expires_idx').on(table.score, table.expiresAt),
  ],
);

export const postMedia = pgTable(
  'post_media',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: mediaKindEnum('kind').notNull(),
    contentType: text('content_type').notNull(), // 'image/png' | 'image/jpeg'
    byteSize: integer('byte_size').notNull(),
    sha256: text('sha256').notNull(),
    dataBase64: text('data_base64').notNull(),
    originalFilename: text('original_filename'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('post_media_user_created_idx').on(table.userId, table.createdAt)],
);

export const postJobs = pgTable(
  'post_jobs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    scheduleId: uuid('schedule_id').references(() => schedules.id, { onDelete: 'set null' }),
    topicId: uuid('topic_id').references(() => trendTopics.id, { onDelete: 'set null' }),
    mediaId: uuid('media_id').references(() => postMedia.id, { onDelete: 'set null' }),
    topicKind: topicKindEnum('topic_kind').default('TRENDING').notNull(),
    customNotes: text('custom_notes'),
    postFormatRequested: postFormatEnum('post_format_requested').default('RANDOM').notNull(),
    postFormatUsed: postFormatEnum('post_format_used'),
    approvalModeOverride: approvalModeEnum('approval_mode_override'),
    requestedImageMode: imageModeEnum('requested_image_mode'),
    idempotencyKey: text('idempotency_key').notNull(),
    scheduledForUtc: timestamp('scheduled_for_utc', { withTimezone: true }).notNull(),
    status: postJobStatusEnum('status').default('SCHEDULED').notNull(),
    content: text('content'),
    altText: text('alt_text'),
    cardHeadline: text('card_headline'),
    cardSubtext: text('card_subtext'),
    imagePrompt: text('image_prompt'),
    imageUrl: text('image_url'),
    imageStorageKey: text('image_storage_key'),
    imageExpiresAt: timestamp('image_expires_at', { withTimezone: true }),
    linkedinPostUrn: text('linkedin_post_urn'),
    // Immutable Posted History snapshots (keep history complete even after 48h trend TTL & 7d PNG cleanup)
    publishModeSnapshot: approvalModeEnum('publish_mode_snapshot').default('MANUAL').notNull(),
    sourceTitleSnapshot: text('source_title_snapshot'),
    sourceUrlSnapshot: text('source_url_snapshot'),
    sourceNamesSnapshot: text('source_names_snapshot').array().default([]).notNull(),
    nicheTagsSnapshot: text('niche_tags_snapshot').array().default([]).notNull(),
    aiProviderUsed: text('ai_provider_used'),
    imageModeUsed: imageModeEnum('image_mode_used'),
    brandThemeSnapshot: jsonb('brand_theme_snapshot').$type<BrandTheme>(),
    isDryRun: boolean('is_dry_run').default(false).notNull(),
    qualityIssues: text('quality_issues').array().default([]).notNull(),
    attempts: integer('attempts').default(0).notNull(),
    nextRetryAt: timestamp('next_retry_at', { withTimezone: true }),
    lastError: text('last_error'),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('post_jobs_idempotency_idx').on(table.idempotencyKey),
    index('post_jobs_status_retry_idx').on(table.status, table.nextRetryAt),
    index('post_jobs_user_created_idx').on(table.userId, table.createdAt),
    index('post_jobs_user_topic_idx').on(table.userId, table.topicId),
  ],
);

export const oauthStates = pgTable(
  'oauth_states',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    stateHash: text('state_hash').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('oauth_states_hash_idx').on(table.stateHash)],
);

export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(), // APPROVAL_NEEDED | PUBLISHED | TOKEN_EXPIRING | ERROR
    title: text('title').notNull(),
    message: text('message').notNull(),
    href: text('href'),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('notifications_user_created_idx').on(table.userId, table.createdAt)],
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('audit_logs_user_created_idx').on(table.userId, table.createdAt)],
);
