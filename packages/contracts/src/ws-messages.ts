import { z } from 'zod';
import { idSchema } from './ids.js';
import { messageVersionSchema } from './messaging.js';

export const wsPingSchema = z.object({
  message: z.string().min(1).max(200).default('ping'),
});

export type WsPing = z.infer<typeof wsPingSchema>;

/** Cosmetic identity supplied by the client; userId always comes from the JWT. */
export const presenceAvatarInputSchema = z.object({
  name: z.string().min(1).max(64).optional(),
  avatarUrl: z.string().max(512).nullable().optional(),
});
export type PresenceAvatarInput = z.infer<typeof presenceAvatarInputSchema>;

export const presenceAvatarSchema = z.object({
  userId: z.string().min(1),
  name: z.string().min(1),
  avatarUrl: z.string().nullable(),
  socketId: z.string().optional(),
});
export type PresenceAvatar = z.infer<typeof presenceAvatarSchema>;

export const presenceSnapshotSchema = z.object({
  room: z.string().min(1),
  users: z.array(presenceAvatarSchema),
});
export type PresenceSnapshot = z.infer<typeof presenceSnapshotSchema>;

export const wsRoomSubscriptionSchema = z.object({
  edition_id: idSchema.optional(),
  lobby_id: idSchema.optional(),
  room: z.string().regex(/^(edition|lobby|bracket-node|match|team-workspace|team-sheet|team|user|round|mappool):\d+$/i).optional(),
  presence: presenceAvatarInputSchema.optional(),
}).refine((value) => [value.edition_id, value.lobby_id, value.room].filter(Boolean).length === 1, {
  message: 'exactly one room id is required',
});

export const realtimeEnvelopeSchema = z.object({
  v: messageVersionSchema,
  room: z.string().min(1),
  event: z.string().min(1),
  data: z.unknown(),
});
