import { z } from 'zod';

/** What staff can copy or have the bot post about a match; each is also a message template. */
export const MATCH_NOTICES = ['match_results', 'match_ping', 'stream_started'] as const;
export const matchNoticeSchema = z.enum(MATCH_NOTICES);
export type MatchNotice = z.infer<typeof matchNoticeSchema>;

/** Why the bot cannot post a notice. */
export const ANNOUNCEMENT_BLOCKS = ['no_teams', 'disabled', 'no_stream', 'no_bot', 'no_server', 'no_channel'] as const;
export const announcementBlockSchema = z.enum(ANNOUNCEMENT_BLOCKS);
export type AnnouncementBlock = z.infer<typeof announcementBlockSchema>;

/** What the bot did last with a notice, kept in `matches.result`. */
export const announcementStateSchema = z.object({
  status: z.enum(['queued', 'sent', 'failed']),
  requestedAt: z.string().optional(),
  sentAt: z.string().optional(),
  channelId: z.string().optional(),
  messageId: z.string().optional(),
  /** Discord's HTTP status when it refused. */
  error: z.string().optional(),
  /** A card the bot keeps redrawing while the match is played. */
  live: z.boolean().optional(),
  /** What the card showed last, to edit only on change. */
  hash: z.string().optional(),
});
export type AnnouncementState = z.infer<typeof announcementStateSchema>;

/** What the bot keeps per match: the notices staff send and the advancement it announces by itself. */
export type AnnouncementSlot = MatchNotice | 'bracket';

/** One key per notice, so saving one never overwrites another. */
export const announcementKey = (notice: AnnouncementSlot) => `announcement_${notice}`;

/** The button that follows a match, as Discord sends it back when pressed. */
export const followMatchButtonId = (matchId: number) => `follow:match:${matchId}`;
export const parseFollowMatchButtonId = (customId: string) => {
  const id = Number(/^follow:match:(\d{1,15})$/.exec(customId)?.[1]);
  return id > 0 ? id : null;
};

export function readAnnouncementState(result: unknown, notice: AnnouncementSlot): AnnouncementState | null {
  const value = result && typeof result === 'object'
    ? (result as Record<string, unknown>)[announcementKey(notice)] : undefined;
  const parsed = announcementStateSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export const matchAnnouncementViewSchema = z.object({
  notice: matchNoticeSchema,
  /** The message to paste, already drawn. */
  text: z.string(),
  blocked: announcementBlockSchema.nullable(),
  state: announcementStateSchema.nullable(),
});
export type MatchAnnouncementView = z.infer<typeof matchAnnouncementViewSchema>;
