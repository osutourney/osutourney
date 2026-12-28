import { type DraftSide } from '../draft/types.js';
import type { Internal } from './state.js';

/** Who is who in the lobby. */

export function resolveOsuId(ctx: Internal, usernameOrId: string): string {
  const needle = nameKey(usernameOrId);
  for (const team of [ctx.opts.teams.red, ctx.opts.teams.blue]) {
    for (const player of team?.players ?? []) {
      if (isPlayer(player, needle)) return player.osuId;
    }
  }
  return ctx.seenIds.get(needle) ?? usernameOrId;
}

export function allInvites(ctx: Internal): string[] {
  if (ctx.opts.invites?.length) return ctx.opts.invites;
  const ids: string[] = [];
  for (const team of [ctx.opts.teams.red, ctx.opts.teams.blue]) {
    for (const player of team?.players ?? []) {
      ids.push(player.username ?? player.osuId);
    }
  }
  return [...new Set(ids)];
}

/** Bancho writes the spaces of a name as underscores. */
export function nameKey(value: string): string {
  return value.trim().toLowerCase().replace(/ /g, '_');
}

export function isPlayer(player: { osuId: string; username?: string }, needle: string): boolean {
  return nameKey(player.osuId) === needle || (player.username != null && nameKey(player.username) === needle);
}

export function teamName(ctx: Internal, side: DraftSide): string {
  return ctx.opts.teams[side]?.name ?? (side === 'red' ? 'Red' : 'Blue');
}

export function sideForUser(ctx: Internal, user?: string, osuId?: string): DraftSide | undefined {
  const needle = nameKey(osuId ?? user ?? '');
  if (!needle) return undefined;
  for (const side of ['red', 'blue'] as const) {
    if (ctx.opts.teams[side]?.players.some((player) => isPlayer(player, needle))) return side;
  }
  if (ctx.opts.captains?.redOsuId?.toLowerCase() === needle) return 'red';
  if (ctx.opts.captains?.blueOsuId?.toLowerCase() === needle) return 'blue';
  return undefined;
}

export function isCaptain(ctx: Internal, side: DraftSide, user?: string, osuId?: string): boolean {
  const cap = side === 'red' ? ctx.opts.captains?.redOsuId : ctx.opts.captains?.blueOsuId;
  const needle = nameKey(osuId ?? user ?? '');
  if (cap && cap.toLowerCase() === needle) return true;
  const player = ctx.opts.teams[side]?.players.find((row) => isPlayer(row, needle));
  return Boolean(player?.isCaptain || (!cap && player));
}

export function rosterSubs(ctx: Internal, team?: string): string[] {
  const side = team === 'blue' ? 'blue' : team === 'red' ? 'red' : undefined;
  const roster = side === 'blue'
    ? ctx.opts.teams.blue?.players ?? []
    : side === 'red'
      ? ctx.opts.teams.red?.players ?? []
      : [...(ctx.opts.teams.red?.players ?? []), ...(ctx.opts.teams.blue?.players ?? [])];
  return roster.map((p) => p.osuId);
}

export function playerLabel(ctx: Internal, osuId: string): string {
  for (const team of [ctx.opts.teams.red, ctx.opts.teams.blue]) {
    const hit = team?.players.find((p) => p.osuId === osuId);
    if (hit) return hit.username ?? osuId;
  }
  return osuId;
}
