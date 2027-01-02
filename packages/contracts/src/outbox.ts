import { z } from 'zod';
import { matchNoticeSchema } from './match-announcement.js';
import { testMessageSchema } from './message-templates.js';

const id = z.number().int().positive();

/** What follows a change in a roster, recorded by the API and carried out by the worker. */
export const rosterEffectSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('roster.player_registered'), payload: z.object({ editionId: id, userId: id }) }),
  z.object({ type: z.literal('roster.team_joined'), payload: z.object({ teamId: id, userId: id }) }),
  z.object({ type: z.literal('roster.team_created'), payload: z.object({ teamId: id, captainId: id.nullable() }) }),
  z.object({ type: z.literal('roster.team_renamed'), payload: z.object({ teamId: id, name: z.string() }) }),
  z.object({
    type: z.literal('roster.team_deleted'),
    payload: z.object({ teamId: id, editionId: id.nullable(), settings: z.unknown() }),
  }),
  z.object({ type: z.literal('roster.teams_drafted'), payload: z.object({ teamIds: z.array(id) }) }),
  z.object({
    type: z.literal('roster.staff_changed'),
    payload: z.object({ editionId: id, userId: id, roles: z.array(z.string()), assign: z.boolean() }),
  }),
]);

export type RosterEffect = z.infer<typeof rosterEffectSchema>;

export const ROSTER_EFFECT_TYPES = rosterEffectSchema.options.map((option) => option.shape.type.value);

/** A DM inviting someone, recorded by the API and written by the worker. */
export const inviteEffectSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('roster.team_invited'),
    payload: z.object({
      user_id: id,
      discord_id: z.string(),
      teamName: z.string(),
      edition: z.object({ id, name: z.string(), tournament_id: id }),
      language: z.enum(['es', 'en']),
    }),
  }),
  z.object({
    type: z.literal('product.workspace_invited'),
    payload: z.object({
      user_id: id,
      discord_id: z.string().nullable(),
      edition_id: id.nullable(),
      editionName: z.string().nullable(),
      teamName: z.string(),
      inviteUrl: z.string().optional(),
    }),
  }),
]);

export type InviteEffect = z.infer<typeof inviteEffectSchema>;

export const INVITE_EFFECT_TYPES = inviteEffectSchema.options.map((option) => option.shape.type.value);

/** The bot posting, or editing, the results of a match. */
export const matchAnnouncementEffectSchema = z.object({
  type: z.literal('competition.match_announcement_requested'),
  payload: z.object({ matchId: id, notice: matchNoticeSchema }),
});

export type MatchAnnouncementEffect = z.infer<typeof matchAnnouncementEffectSchema>;

export const MATCH_ANNOUNCEMENT_EFFECT = matchAnnouncementEffectSchema.shape.type.value;

/** A pool made public, to announce once. */
export const mappoolReleasedEffectSchema = z.object({
  type: z.literal('mappool.released'),
  payload: z.object({ mappoolId: id }),
});

/** A host trying a message template in a channel. */
export const messageTestEffectSchema = z.object({
  type: z.literal('edition.message_test_requested'),
  payload: testMessageSchema.extend({ editionId: id }),
});

export const MAPPOOL_RELEASED_EFFECT = mappoolReleasedEffectSchema.shape.type.value;
export const MESSAGE_TEST_EFFECT = messageTestEffectSchema.shape.type.value;

export const outboxEffectSchema = z.union([
  rosterEffectSchema, inviteEffectSchema, matchAnnouncementEffectSchema, mappoolReleasedEffectSchema,
  messageTestEffectSchema,
]);

export const outboxJobSchema = z.object({ type: z.string(), payload: z.unknown() });
export type OutboxJob = z.infer<typeof outboxJobSchema>;
