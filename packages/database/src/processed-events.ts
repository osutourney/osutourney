/** Postgres 23505, thrown by the driver or wrapped by Drizzle as the `cause`. */
export function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const { code, cause } = error as { code?: unknown; cause?: unknown };
  return String(code ?? '') === '23505' || isUniqueViolation(cause);
}
