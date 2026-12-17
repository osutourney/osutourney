import { z } from 'zod';

/** Domain entity id (bigint identity). Accepts number or numeric string. */
export const idSchema = z.coerce.number().int().positive();
export type DomainId = number;

export const optionalDate = z.coerce.date().nullable().optional();

export function parseEntityId(ref: string | number | null | undefined): DomainId | null {
  if (ref == null) return null;
  if (typeof ref === 'number') {
    return Number.isInteger(ref) && ref > 0 ? ref : null;
  }
  const trimmed = String(ref).trim();
  if (!/^\d{1,18}$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** JWT `sub` / route user ref → DB `users.id`. */
export function parseUserId(ref: string | number | null | undefined): DomainId | null {
  return parseEntityId(ref);
}
