/** One call to Discord while a setup is applied; a refusal is an answer, not an exception. */
export type DiscordProvisioner = (
  method: 'GET' | 'POST' | 'PATCH', path: string, body?: unknown,
) => Promise<{ ok: true; data: { id?: string } } | { ok: false; error: string }>;
