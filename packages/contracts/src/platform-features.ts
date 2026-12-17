import { z } from 'zod';
import { idSchema } from './ids.js';

const uuid = idSchema;
const json = z.record(z.unknown());

/** Guild plan codes: free forever core, donor unlocks automation for 30 days. */
export const billingPlanSchema = z.enum(['free', 'pro', 'donor']);
export const billingIntervalSchema = z.enum(['month', 'year']).default('month');

/**
 * Donation checkout request. Creates a Paddle transaction for $5 / 30 days on
 * the selected guild (or guilds).
 */
export const billingSubscribeSchema = z.object({
  user_id: uuid.optional(),
  guild_id: z.string().min(1).max(32).optional(),
  guild_ids: z.array(z.string().min(1).max(32)).min(1).max(50).optional(),
  /** Prepaid length 1–12; donations default to 1 month. */
  months: z.number().int().min(1).max(12).optional(),
  planCode: billingPlanSchema.optional().default('donor'),
  /** Shorthand when `months` omitted: `month`→1, `year`→12. */
  billingInterval: billingIntervalSchema.optional(),
  clientActionKey: z.string().max(128).optional(),
  successPath: z.string().max(512).optional(),
  cancelPath: z.string().max(512).optional(),
}).refine((value) => Boolean(value.guild_id || (value.guild_ids && value.guild_ids.length)), {
  message: 'guild_id or guild_ids is required',
});

export const billingCancelSchema = z.object({
  user_id: uuid.optional(),
  guild_id: z.string().min(1).max(32),
});

export const billingChangePlanSchema = z.object({
  user_id: uuid.optional(),
  guild_id: z.string().min(1).max(32),
  planCode: billingPlanSchema,
  months: z.number().int().min(1).max(12).optional(),
  billingInterval: billingIntervalSchema.optional(),
});

export const billingForceExtendSchema = z.object({
  guild_id: z.string().min(1).max(32),
  months: z.number().int().min(1).max(120),
});

export const paddleWebhookSchema = z.object({
  event_id: z.string().min(1).max(128),
  event_type: z.string().min(1).max(64),
  data: json.default({}),
});

/** Webhook URL, `dm:<id>`, `channel:<id>`, or raw channel snowflake. */
export const notificationChannelSchema = z.string().min(1).max(512);
/** Nest-aligned notification kinds used for channel/DM templates. Billing kinds are inert while donations are deferred. */
export const notificationTemplateKindSchema = z.enum([
  'staff_apply',
  'staff_decision',
  'team_invite',
  'team_member_added',
  'team_member_verify',
  'registrations_closed',
  'lifecycle',
  'scores_locked',
  'lobby_reminder',
  'lobby_reschedule',
  'rounds_omitted',
  'billing_renew_reminder',
  'billing_grace',
  'billing_expired',
  'screening_results',
  'generic',
]);
export const enqueueNotificationSchema = z.object({
  channel: notificationChannelSchema,
  payload: json,
  edition_id: uuid.optional(),
  user_id: uuid.optional(),
  /** When set, payload is merged with a rendered template body. */
  template: notificationTemplateKindSchema.optional(),
  vars: json.optional(),
});
export const notificationJobSchema = z.object({
  event_id: z.string().min(1),
  notification_id: uuid,
  job_run_id: uuid,
});

export const opsDirectoryQuerySchema = z.object({
  q: z.string().max(128).optional().default(''),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  page: z.coerce.number().int().min(1).max(10_000).optional(),
  tpage: z.coerce.number().int().min(1).max(10_000).optional(),
  epage: z.coerce.number().int().min(1).max(10_000).optional(),
  upage: z.coerce.number().int().min(1).max(10_000).optional(),
});
export const opsServersQuerySchema = z.object({
  q: z.string().max(64).optional().default(''),
  /** `premium` is a legacy alias for paid Pro; with donations deferred every server is free. */
  plan: z.enum(['premium', 'pro', 'free', 'any']).optional().default('any'),
  status: z.string().max(32).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  offset: z.coerce.number().int().min(0).optional().default(0),
  page: z.coerce.number().int().min(1).max(10_000).optional(),
});
export const opsTournamentsQuerySchema = z.object({
  q: z.string().max(128).optional().default(''),
  id: z.string().max(32).optional(),
  verified: z.enum(['yes', 'no']).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  offset: z.coerce.number().int().min(0).optional().default(0),
  page: z.coerce.number().int().min(1).max(10_000).optional(),
});

export const platformRoleSchema = z.enum(['owner', 'operations', 'reviewer', 'technician', 'billing', 'support']);
export const createPlatformMemberSchema = z.object({ user_id: uuid, role: platformRoleSchema });
export const updatePlatformMemberSchema = z.object({
  role: platformRoleSchema.optional(),
  active: z.boolean().optional(),
  permissions: z.array(z.string()).optional(),
});
export const createPlatformRequestSchema = z.object({
  user_id: uuid,
  tournament_id: uuid.nullish(),
  type: z.string().min(1).max(48),
  payload: json.default({}),
});
export const resolvePlatformRequestSchema = z.object({
  reviewed_by: uuid,
  resolution: json.default({}),
});

export const contributorSchema = z.object({
  name: z.string().min(1).max(96),
  links: json.default({}),
  edition_id: uuid.nullish(),
  user_id: uuid.nullish(),
  roles: z.array(z.string()).default([]),
  sortOrder: z.number().int().default(0),
  active: z.boolean().default(true),
});
export const updateContributorSchema = contributorSchema.partial();

export const stagingAccessGrantSchema = z.object({
  user_id: uuid.optional(),
  discord_id: z.string().min(1).max(32).optional(),
  reason: z.string().max(512).nullable().optional(),
  expiresAt: z.coerce.date().nullable().optional(),
}).refine((value) => Boolean(value.user_id || value.discord_id), {
  message: 'user_id or discord_id is required',
});
export const stagingAccessDenySchema = z.object({
  user_id: uuid.optional(),
  discord_id: z.string().min(1).max(32).optional(),
}).refine((value) => Boolean(value.user_id || value.discord_id), {
  message: 'user_id or discord_id is required',
});

export type BillingSubscribeDto = z.infer<typeof billingSubscribeSchema>;
/** Alias for subscribe DTO (billing action rows use the same shape). */
export type BillingActionDto = BillingSubscribeDto;
export type BillingCancelDto = z.infer<typeof billingCancelSchema>;
export type BillingChangePlanDto = z.infer<typeof billingChangePlanSchema>;
export type BillingForceExtendDto = z.infer<typeof billingForceExtendSchema>;
export type EnqueueNotificationDto = z.infer<typeof enqueueNotificationSchema>;
export type NotificationJob = z.infer<typeof notificationJobSchema>;
export type NotificationTemplateKind = z.infer<typeof notificationTemplateKindSchema>;
export type OpsDirectoryQuery = z.infer<typeof opsDirectoryQuerySchema>;
export type OpsServersQuery = z.infer<typeof opsServersQuerySchema>;
export type OpsTournamentsQuery = z.infer<typeof opsTournamentsQuerySchema>;
export type PlatformRole = z.infer<typeof platformRoleSchema>;
export type CreatePlatformMemberDto = z.infer<typeof createPlatformMemberSchema>;
export type UpdatePlatformMemberDto = z.infer<typeof updatePlatformMemberSchema>;
export type CreatePlatformRequestDto = z.infer<typeof createPlatformRequestSchema>;
export type ContributorDto = z.infer<typeof contributorSchema>;
export type StagingAccessGrantDto = z.infer<typeof stagingAccessGrantSchema>;
export type StagingAccessDenyDto = z.infer<typeof stagingAccessDenySchema>;
