import { parseUserId } from '@osutourney/contracts/ids';
import { DomainError } from '@osutourney/domain-kit';
import type { StagingAccessStore } from './stores.js';

export type * from './stores.js';
export { createStagingAccessStore } from './infrastructure/store.js';

export type StagingGrantInput = {
  user_id?: number;
  discord_id?: string;
  granted_by?: number | null;
  reason?: string | null;
  expiresAt?: Date | null;
};

export type StagingDenyInput = {
  user_id?: number;
  discord_id?: string;
};

/** Who did what; the actor comes from the request context. */
type AuditPort = (input: { action: string; entityType: string; entityId: string; after?: unknown }) => Promise<void>;

const EXEMPT_PREFIXES = [
  '/auth/',
  '/health',
  '/internal/',
  '/discord/bot/',
  '/site/',
  '/uploads/',
  '/webhooks/',
  '/realtime',
  '/bot-commands',
];

const EXEMPT_EXACT = new Set([
  '/staging-access/me',
  '/staging-access/status',
  '/health',
]);

export function isStagingExemptPath(path: string): boolean {
  const clean = path.split('?')[0] || '/';
  if (EXEMPT_EXACT.has(clean)) return true;
  return EXEMPT_PREFIXES.some((prefix) => clean === prefix || clean.startsWith(prefix));
}

export class StagingAccessService {
  constructor(
    private readonly store: StagingAccessStore,
    private readonly enabled: boolean,
    private readonly audit: AuditPort,
    /** Who signs in with a Discord account; identity answers it. */
    private readonly userOfDiscord: (discordId: string) => Promise<number | null>,
  ) {}

  private async log<T extends { id: number }>(action: string, row: T | undefined): Promise<T | undefined> {
    if (row) await this.audit({ action: `staging-access.${action}`, entityType: 'staging_access', entityId: String(row.id), after: row });
    return row;
  }

  isGateEnabled() {
    return this.enabled;
  }

  getStatus() {
    return { enabled: this.enabled, gateEnabled: this.enabled, open: !this.enabled };
  }

  async isAllowed(user_id: string | number | undefined | null): Promise<boolean> {
    const uid = parseUserId(user_id);
    if (uid == null) return false;
    const grant = await this.findActiveGrant(uid);
    return Boolean(grant);
  }

  async getMe(user_id: string | number) {
    if (!this.enabled) return { allowed: true, reason: 'disabled', gateEnabled: false };
    const uid = parseUserId(user_id);
    if (uid == null) return { allowed: false, grant: null, gateEnabled: true };
    const grant = await this.findActiveGrant(uid);
    return { allowed: Boolean(grant), grant, gateEnabled: true };
  }

  async list() {
    return this.store.grants();
  }

  async resolveUserId(input: { user_id?: number; discord_id?: string }): Promise<number> {
    const direct = parseUserId(input.user_id);
    if (direct != null && direct > 0) return direct;
    const discordId = input.discord_id?.trim();
    if (!discordId) throw DomainError.invalid('user_id or discord_id is required');
    const userId = await this.userOfDiscord(discordId);
    if (userId == null) throw DomainError.notFound('User not found for discord_id');
    return userId;
  }

  async allow(input: StagingGrantInput) {
    const user_id = await this.resolveUserId(input);
    const existing = await this.store.latestGrant(user_id);
    if (existing) {
      const row = await this.store.updateGrant(existing.id, {
        granted_by: input.granted_by ?? existing.granted_by,
        reason: input.reason ?? existing.reason,
        expiresAt: input.expiresAt === undefined ? existing.expiresAt : input.expiresAt,
        revokedAt: null,
        updatedAt: new Date(),
      });
      return this.log('allow', row);
    }
    const row = await this.store.insertGrant({
      user_id,
      granted_by: input.granted_by ?? null,
      reason: input.reason ?? null,
      expiresAt: input.expiresAt ?? null,
    });
    return this.log('allow', row);
  }

  async deny(input: StagingDenyInput | string | number) {
    const user_id = typeof input === 'string' || typeof input === 'number'
      ? parseUserId(input)
      : await this.resolveUserId(input);
    if (user_id == null) return { revoked: false };
    const existing = await this.findActiveGrant(user_id);
    if (!existing) return { revoked: false };
    const row = await this.store.updateGrant(existing.id, { revokedAt: new Date(), updatedAt: new Date() });
    await this.log('deny', row);
    return { revoked: Boolean(row), grant: row };
  }

  private findActiveGrant(user_id: number) {
    return this.store.activeGrant(user_id, new Date());
  }
}
