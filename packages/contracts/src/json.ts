import { z } from 'zod';

export type JsonObject = Record<string, unknown>;

/** Empty object when value is not a plain object. */
export function asRecord(value: unknown): JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonObject)
    : {};
}

/** http(s) URL with configurable max length (default 2048). */
export function httpUrlSchema(max = 2048) {
  return z.string().url().max(max).refine(
    (value) => /^https?:\/\//i.test(value),
    { message: 'must be an http(s) URL' },
  );
}

/**
 * Strip script/HTML/javascript: from free text (portal props, rich text).
 * Owning helper for plain-text sanitize — do not reimplement in features/apps.
 */
export function sanitizePlainText(value: unknown, max = 20_000): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]*>/g, '')
    .replace(/javascript\s*:/gi, '')
    .slice(0, max);
}

/**
 * Portal CTA / button links: http(s) or safe relative paths
 * (e.g. `register`, `/pages/rules`).
 */
export const portalLinkUrlSchema = z.string().max(2048).refine(
  (value) => {
    if (/javascript\s*:/i.test(value)) return false;
    if (/^https?:\/\//i.test(value)) {
      try {
        return Boolean(new URL(value));
      } catch {
        return false;
      }
    }
    return /^(\/|\.\/|[A-Za-z0-9])[\w./\-?#=&%]*$/.test(value);
  },
  { message: 'must be http(s) or a safe relative path' },
);

export function sanitizePortalLinkUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const trimmed = value.trim().slice(0, 2048);
  const parsed = portalLinkUrlSchema.safeParse(trimmed);
  return parsed.success ? parsed.data : null;
}
