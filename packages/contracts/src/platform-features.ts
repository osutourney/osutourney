import { z } from 'zod';
import { messageVersionSchema } from './messaging.js';
import { idSchema } from './ids.js';

const uuid = idSchema;
const json = z.record(z.unknown());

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
  'edition_survey',
  'follow_update',
  'staff_shift',
  'vod_reminder',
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
  v: messageVersionSchema,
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
export const opsLicensesQuerySchema = z.object({
  q: z.string().max(64).optional().default(''),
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

export type EnqueueNotificationDto = z.infer<typeof enqueueNotificationSchema>;
export type NotificationJob = z.infer<typeof notificationJobSchema>;
export type NotificationTemplateKind = z.infer<typeof notificationTemplateKindSchema>;
export type OpsDirectoryQuery = z.infer<typeof opsDirectoryQuerySchema>;
export type OpsLicensesQuery = z.infer<typeof opsLicensesQuerySchema>;
export type OpsTournamentsQuery = z.infer<typeof opsTournamentsQuerySchema>;
export type PlatformRole = z.infer<typeof platformRoleSchema>;
export type CreatePlatformMemberDto = z.infer<typeof createPlatformMemberSchema>;
export type UpdatePlatformMemberDto = z.infer<typeof updatePlatformMemberSchema>;
export type CreatePlatformRequestDto = z.infer<typeof createPlatformRequestSchema>;
export type ContributorDto = z.infer<typeof contributorSchema>;
export type StagingAccessGrantDto = z.infer<typeof stagingAccessGrantSchema>;
export type StagingAccessDenyDto = z.infer<typeof stagingAccessDenySchema>;
