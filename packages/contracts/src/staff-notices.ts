/**
 * What crosses from the staff shift sweep (worker) to the notice templates (notify) and back from
 * the buttons of a notice (the bot, in the API).
 */
import { z } from 'zod';

export const shiftNoticeKindSchema = z.enum(['moved', 'reminder', 'unanswered', 'vacancy', 'covered', 'backup']);
export type ShiftNoticeKind = z.infer<typeof shiftNoticeKindSchema>;

/** The `vars` of the `staff_shift` notification template. */
export const staffShiftNoticeVarsSchema = z.object({
  event: shiftNoticeKindSchema,
  shiftId: z.number().int().positive(),
  role: z.string(),
  matchup: z.string(),
  editionName: z.string(),
  /** Unix seconds; 0 when the match has no time. */
  at: z.number().int().nonnegative(),
  who: z.string().optional(),
});
export type StaffShiftNoticeVars = z.infer<typeof staffShiftNoticeVarsSchema>;

export const shiftButtonActionSchema = z.enum(['yes', 'no', 'take']);
export type ShiftButtonAction = z.infer<typeof shiftButtonActionSchema>;

/** The `custom_id` of a button. Notices already sent keep it, so its shape does not change. */
export const shiftButtonId = (action: ShiftButtonAction, shiftId: number) => `shift:${action}:${shiftId}`;

export function parseShiftButtonId(customId: string): { action: ShiftButtonAction; shiftId: number } | null {
  const [prefix, action, id, ...rest] = customId.split(':');
  const parsed = shiftButtonActionSchema.safeParse(action);
  if (prefix !== 'shift' || rest.length || !parsed.success || !/^\d+$/.test(id ?? '')) return null;
  return { action: parsed.data, shiftId: Number(id) };
}
