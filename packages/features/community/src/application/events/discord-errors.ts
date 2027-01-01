/** A refusal that will not change by asking again: no permission, bad data. */
export function isFinalDiscordError(error: unknown): boolean {
  const status = (error as { status?: number } | null)?.status;
  return status != null && status >= 400 && status < 500 && status !== 429;
}
