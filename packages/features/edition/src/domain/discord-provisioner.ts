/** One call to Discord while a setup is checked or applied; a refusal is an answer, not an exception. */
export type DiscordProvisioner = (
  method: 'GET' | 'POST' | 'PATCH', path: string, body?: unknown,
) => Promise<{ ok: true; data: unknown } | { ok: false; error: string }>;
