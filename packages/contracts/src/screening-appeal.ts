import { z } from 'zod';

/**
 * A screened player appeals from the tournament site (never from Discord).
 * Messages (with their attachments) live in `screenings.appeal_messages`; files live in blob storage.
 */
export const APPEAL_MAX_FILES = 3;
export const APPEAL_MAX_FILE_BYTES = 10 * 1024 * 1024;
export const APPEAL_MAX_MESSAGES = 30;
export const APPEAL_MESSAGE_MAX_LENGTH = 4000;

/** Evidence formats we accept: screenshots, documents, clips, text logs and osu! replays. */
export const APPEAL_FILE_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.pdf': 'application/pdf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.txt': 'text/plain',
  '.osr': 'application/octet-stream',
};

export const APPEAL_FILE_ACCEPT = Object.keys(APPEAL_FILE_TYPES).join(',');

export const APPEAL_AUTHOR_ROLES = ['player', 'staff'] as const;
export const APPEAL_CHANNELS = ['web', 'dashboard'] as const;
export const APPEAL_DECISIONS = ['accepted', 'denied'] as const;
export const APPEAL_STATUSES = ['pending', ...APPEAL_DECISIONS] as const;

export const screeningAppealAttachmentSchema = z.object({
  name: z.string().min(1).max(200),
  url: z.string().min(1).max(2048),
  contentType: z.string().min(1).max(100),
  size: z.number().int().nonnegative(),
});
export type ScreeningAppealAttachment = z.infer<typeof screeningAppealAttachmentSchema>;

export const screeningAppealMessageSchema = z.object({
  author_id: z.number().int().positive(),
  authorRole: z.enum(APPEAL_AUTHOR_ROLES).default('staff'),
  via: z.enum(APPEAL_CHANNELS).default('dashboard'),
  message: z.string().trim().min(1).max(APPEAL_MESSAGE_MAX_LENGTH),
  attachments: z.array(screeningAppealAttachmentSchema).max(APPEAL_MAX_FILES).default([]),
  createdAt: z.string(),
});
export type ScreeningAppealMessage = z.infer<typeof screeningAppealMessageSchema>;

/** Text part of the multipart body a player sends from the tournament site. */
export const playerScreeningAppealSchema = z.object({
  message: z.string().trim().min(1).max(APPEAL_MESSAGE_MAX_LENGTH),
});

/** Staff review: reply to the player, close the appeal with a decision, or both. */
export const reviewScreeningAppealSchema = z.object({
  decision: z.enum(APPEAL_DECISIONS).optional(),
  message: z.string().trim().min(1).max(APPEAL_MESSAGE_MAX_LENGTH).optional(),
}).refine((value) => value.decision !== undefined || value.message !== undefined, {
  message: 'Provide a decision, a message, or both',
});
export type ReviewScreeningAppealDto = z.infer<typeof reviewScreeningAppealSchema>;

export type AppealFileCheck = 'ok' | 'empty' | 'too_large' | 'unsupported_type';

export function appealFileExtension(name: string): string {
  const index = name.lastIndexOf('.');
  return index < 0 ? '' : name.slice(index).toLowerCase();
}

export function appealContentType(name: string): string | null {
  return APPEAL_FILE_TYPES[appealFileExtension(name)] ?? null;
}

/** The type comes from the extension, never from the browser-provided MIME type. */
export function checkAppealFile(file: { name: string; size: number }): AppealFileCheck {
  if (file.size <= 0) return 'empty';
  if (file.size > APPEAL_MAX_FILE_BYTES) return 'too_large';
  return appealContentType(file.name) ? 'ok' : 'unsupported_type';
}

/** Edition statuses in which appeals can be filed and decided; from `active` on the roster is closed. */
export const APPEAL_OPEN_EDITION_STATUSES = ['draft', 'registration', 'screening', 'assignment'] as const;

export function appealsOpenForEdition(status: unknown): boolean {
  return typeof status === 'string' && (APPEAL_OPEN_EDITION_STATUSES as readonly string[]).includes(status);
}

/**
 * Appeals can be filed while the screening is appealable, no decision was made yet and, when the
 * edition status is known, the edition has not started.
 */
export function canFileAppeal(
  screening: { appealable?: unknown; appealStatus?: unknown },
  editionStatus?: unknown,
): boolean {
  if (screening.appealable !== true) return false;
  if (editionStatus !== undefined && !appealsOpenForEdition(editionStatus)) return false;
  return screening.appealStatus !== 'accepted' && screening.appealStatus !== 'denied';
}
