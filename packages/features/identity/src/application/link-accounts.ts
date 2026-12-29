import type { AuditWriter } from '@osutourney/audit';
import { parseUserId } from '@osutourney/contracts/ids';
import { DomainError } from '@osutourney/domain-kit';
import type { DiscordUserInput, OsuUserInput, User, UserRepository } from '../domain/index.js';
import { redactUserForAudit } from './token-crypto.js';

async function requireUser(repo: UserRepository, userId: string): Promise<User> {
  const id = parseUserId(userId);
  const user = id ? await repo.findById(id) : undefined;
  if (!user) throw DomainError.notFound('User not found');
  return user;
}

/** osu! is the primary identity: the osu! id decides which account signs in. */
export async function signInWithOsu(repo: UserRepository, audit: AuditWriter, input: OsuUserInput) {
  const user = await repo.upsertOsu(input);
  await audit({
    actor_id: String(user.id),
    action: 'identity.osu.upsert',
    entityType: 'user',
    entityId: String(user.id),
    after: redactUserForAudit(user),
  });
  return user;
}

/** For accounts created with Discord before osu! became the sign-in provider. */
export async function linkOsuAccount(
  repo: UserRepository, audit: AuditWriter, userId: string, input: OsuUserInput,
) {
  const current = await requireUser(repo, userId);
  if (current.osuId && current.osuId !== input.osuId) {
    throw DomainError.conflict('This account already has another osu! account', 'OSU_IN_USE');
  }
  const owner = await repo.findByOsuId(input.osuId);
  if (owner && owner.id !== current.id) {
    throw DomainError.conflict('That osu! account belongs to another user', 'OSU_IN_USE');
  }
  const user = await repo.linkOsu(current.id, input);
  if (!user) throw DomainError.notFound('User not found');
  await audit({
    actor_id: userId, action: 'identity.osu.link', entityType: 'user', entityId: userId, after: { osuId: input.osuId },
  });
  return user;
}

/**
 * Links Discord to the signed-in account.
 *
 * When that Discord belongs to an account from before osu! sign-in (no osu! id), the caller has
 * proven ownership of both, so the osu! identity moves into the older account and its history is
 * kept. The returned user can therefore differ from `userId`: the session must follow it.
 */
export async function linkDiscordAccount(
  repo: UserRepository, audit: AuditWriter, userId: string, input: DiscordUserInput,
) {
  const current = await requireUser(repo, userId);
  const owner = await repo.findByDiscordId(input.discordId);

  if (!owner || owner.id === current.id) {
    const user = await repo.linkDiscord(current.id, input);
    if (!user) throw DomainError.notFound('User not found');
    await audit({
      actor_id: userId,
      action: 'identity.discord.link',
      entityType: 'user',
      entityId: userId,
      before: { discordId: current.discordId },
      after: { discordId: input.discordId },
    });
    return user;
  }

  const claimable = !current.discordId && current.osuId !== null && !owner.osuId && !owner.disabled;
  if (!claimable || await repo.hasActivity(current.id)) {
    throw DomainError.conflict('That Discord account belongs to another user', 'DISCORD_IN_USE');
  }
  const user = await repo.moveOsuIdentity(current.id, owner.id, input);
  if (!user) throw DomainError.conflict('That Discord account belongs to another user', 'DISCORD_IN_USE');
  await audit({
    actor_id: String(user.id),
    action: 'identity.account.claim',
    entityType: 'user',
    entityId: String(user.id),
    before: { replacedUserId: current.id },
    after: { osuId: user.osuId, discordId: user.discordId },
  });
  return user;
}
