import type { DiscordProvisioner } from '../domain/discord-provisioner.js';

export function createDiscordProvisioner(token: string): DiscordProvisioner {
  return async (method, path, body) => {
    try {
      const response = await fetch(`https://discord.com/api/v10${path}`, {
        method,
        headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        return { ok: false, error: `${response.status}${detail ? `:${detail.slice(0, 120)}` : ''}` };
      }
      return { ok: true, data: await response.json() as { id?: string } };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  };
}
