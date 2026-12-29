import { type DraftSide } from '../draft/types.js';
import { validateFmRules } from '../score/mod-score.js';
import { type Internal, isQualFormat, announce, clearReadyPoll, clearTimer, startTimer, sleep } from './state.js';
import { sideForUser, teamName, nameKey } from './players.js';
import { clearLagAbortVote } from './aborts.js';

/** Ready checks and everything that can stop a map from starting. */

/** Ready lines are checked at once; this only covers the ones that were missed. Every lobby shares the send limit. */
export const READY_POLL_MS = 5_000;

/** All present players ready + format/lineup rules. Verified via `!mp settings`. */
export function lineupReadyForStart(
  ctx: Internal,
  players: Array<{ ready: boolean; team?: string; username?: string; osuId: string }>,
): boolean {
  if (players.length === 0) return false;
  if (players.some((row) => !row.ready)) return false;

  if (ctx.rules.format === 'qualifier' || ctx.rules.format === 'play_all') {
    return players.length >= 1;
  }

  const red = players.filter((row) =>
    row.team === 'red' || sideForUser(ctx, row.username, row.osuId) === 'red').length;
  const blue = players.filter((row) =>
    row.team === 'blue' || sideForUser(ctx, row.username, row.osuId) === 'blue').length;
  const pps = ctx.rules.playersPerSide;
  if (ctx.rules.lineupMode === 'strict') {
    return red >= pps && blue >= pps;
  }
  // flexible: both sides represented (or continue already handled elsewhere)
  return red >= 1 && blue >= 1;
}

export type LobbyPlayer = { team?: string; username?: string; osuId: string; mods?: string[] };

/** What the tiers of a side are missing to play the current map, or what they cannot do in it. */
export function tierBlock(ctx: Internal, players: readonly LobbyPlayer[]): string | undefined {
  if (isQualFormat(ctx.rules)) return undefined;
  const closedTier = ctx.draft.script.find((phase) => phase.type === 'player_ban')?.tier;
  const problems: string[] = [];
  for (const side of ['red', 'blue'] as const) {
    const name = teamName(ctx, side);
    const roster = ctx.opts.teams[side]?.players ?? [];
    const present = players.flatMap((row) => roster.find((player) =>
      nameKey(player.osuId) === nameKey(row.osuId)
      || (player.username && row.username && nameKey(player.username) === nameKey(row.username))) ?? []);
    for (const tier of ctx.rules.lineupTiers) {
      const count = present.filter((player) => player.tier === tier.name).length;
      if (count < tier.min) problems.push(`${name} needs ${tier.min - count} more ${tier.name}`);
      if (tier.max != null && count > tier.max) problems.push(`${name} has ${count}×${tier.name} (max ${tier.max})`);
    }
    const closed = closedTier && ctx.draft.playerBans
      .some((entry) => entry.side !== side && entry.slot === ctx.currentSlot?.slot);
    const barred = closed ? present.filter((player) => player.tier === closedTier) : [];
    if (barred.length) {
      problems.push(`${barred.map((player) => player.username ?? player.osuId).join(', ')} cannot play ${ctx.currentSlot!.slot}`);
    }
  }
  return problems.length ? `Lineup: ${problems.join('; ')}.` : undefined;
}

/** Why the map cannot start with the players in the lobby: their tiers or their mods. */
export function mapStartBlock(ctx: Internal, players: readonly LobbyPlayer[]): string | undefined {
  const tiers = tierBlock(ctx, players);
  if (tiers) return tiers;
  const slot = ctx.currentSlot;
  if (!slot?.freemod || !slot.fmRules) return undefined;
  const fm = validateFmRules(
    players.map((row) => ({ mods: row.mods ?? [], team: row.team ?? sideForUser(ctx, row.username, row.osuId) })),
    slot.fmRules,
  );
  return fm.ok ? undefined : fm.detail ?? 'FM composition invalid.';
}

/** Tells the teams once why the map does not start. */
export async function announceStartBlock(ctx: Internal, reason: string) {
  if (ctx.lastStartBlock === reason) return;
  ctx.lastStartBlock = reason;
  await announce(ctx, reason);
}

/** Phases with a map on the table. A replay only counts once its player accepted it. */
export function isMapPhase(ctx: Internal): boolean {
  return ctx.phase === 'playing' || ctx.phase === 'playing_all' || ctx.phase === 'tb_mandatory'
    || (ctx.phase === 'qual_replay' && ctx.replayAccepted);
}

export async function markMapStarted(ctx: Internal) {
  // Nothing of the ready window may fire in the middle of the map.
  clearReadyPoll(ctx);
  clearTimer(ctx);
  // A staff start ends a timeout: its timer was just cleared.
  ctx.activeTimeout = undefined;
  ctx.mapInProgress = true;
  ctx.mapStartedAt = Date.now();
  ctx.abortPending = false;
  ctx.leftDuringMap = new Set();
  clearLagAbortVote(ctx);
  // The host saves the state on every phase event: a new worker must know that a map is on.
  ctx.emitter.emit('phase', { phase: ctx.phase, detail: 'map_started' });
}

export async function tryStartIfReady(ctx: Internal): Promise<boolean> {
  // A timeout holds the map: a Ready line during it must not start it.
  if (ctx.closed || ctx.held || !ctx.channel || ctx.mapInProgress || ctx.awaitingScoreApply || !isMapPhase(ctx)) return false;
  if (ctx.activeTimeout) return false;
  // Every Ready line asks for a check: one at a time is enough.
  if (ctx.checkingReady) return false;
  ctx.checkingReady = true;
  try {
    // Always re-check with !mp settings against lineup/format rules before starting.
    const inspected = await ctx.irc.inspectLobbyReady(ctx.channel);
    if (ctx.closed || ctx.held || ctx.mapInProgress || ctx.activeTimeout || !isMapPhase(ctx)) return false;
    for (const row of inspected.players) if (row.username) ctx.seenIds.set(nameKey(row.username), row.osuId);
    if (!lineupReadyForStart(ctx, inspected.players)) {
      await announce(ctx, 'Ready — lineup check failed.', { irc: false });
      return false;
    }
    const block = mapStartBlock(ctx, inspected.players);
    if (block) {
      await announceStartBlock(ctx, block);
      return false;
    }
    // Abort ready countdown (!mp aborttimer + local timer) then start.
    clearReadyPoll(ctx);
    clearTimer(ctx);
    await ctx.irc.mpAbortTimer(ctx.channel);
    await markMapStarted(ctx);
    await ctx.irc.startMatch(ctx.channel, 5);
    await announce(ctx, 'Starting.', { irc: false });
    return true;
  } catch (cause) {
    ctx.emitter.emit('error', { message: 'ready_check_failed', cause });
    return false;
  } finally {
    ctx.checkingReady = false;
  }
}

export function armReadyPoll(ctx: Internal) {
  clearReadyPoll(ctx);
  ctx.readyPoll = setInterval(() => {
    void tryStartIfReady(ctx);
  }, READY_POLL_MS);
}

/** Ready window: poll `!mp settings`; start early when lineup is ready. */
export async function beginReadyGate(
  ctx: Internal,
  opts?: { readySec?: number; graceSec?: number; label?: string },
) {
  if (!ctx.channel || ctx.held) return;
  ctx.mapInProgress = false;
  ctx.mapStartedAt = undefined;
  ctx.abortPending = false;
  ctx.lastStartBlock = undefined;
  const readySec = opts?.readySec ?? ctx.rules.timers.downloadReadySec;
  const graceSec = opts?.graceSec ?? ctx.rules.timers.downloadGraceSec;
  const label = opts?.label ?? 'Ready up.';
  await announce(ctx, label);
  await startTimer(ctx, readySec, async () => {
    const started = await tryStartIfReady(ctx);
    if (started || ctx.mapInProgress) return;
    await announce(ctx, 'Ready timeout — grace.', { irc: false });
    await startTimer(ctx, graceSec, async () => {
      const ok = await tryStartIfReady(ctx);
      if (ok || ctx.mapInProgress) return;
      // Last resort so qual smoke does not stall forever (skip if tiers or FM are still invalid).
      const inspected = await ctx.irc.inspectLobbyReady(ctx.channel!);
      const block = mapStartBlock(ctx, inspected.players);
      if (block) {
        await announceStartBlock(ctx, block);
        return;
      }
      clearReadyPoll(ctx);
      await markMapStarted(ctx);
      await announce(ctx, 'Grace ended — starting.', { irc: false });
      await ctx.irc.startMatch(ctx.channel!, 5);
    });
    armReadyPoll(ctx);
  });
  armReadyPoll(ctx);
  // Immediate check (players may already be Ready from previous map).
  await sleep(400);
  await tryStartIfReady(ctx);
}

/** Both sides accepted to play short-handed: the rules of tiers and mods still hold. */
export async function startShortHanded(ctx: Internal) {
  if (!ctx.channel) return;
  ctx.pendingContinue.clear();
  const inspected = await ctx.irc.inspectLobbyReady(ctx.channel);
  const block = mapStartBlock(ctx, inspected.players);
  if (block) {
    await announce(ctx, block);
    return;
  }
  await announce(ctx, 'Short-handed start confirmed.');
  await markMapStarted(ctx);
  await ctx.irc.startMatch(ctx.channel, 5);
}

export async function handleStartGate(ctx: Internal, override = false) {
  // Before a map is chosen, or while one is on, there is nothing to start.
  if (!ctx.channel || ctx.mapInProgress || ctx.awaitingScoreApply || !isMapPhase(ctx)) return;
  if (ctx.activeTimeout && !override) {
    await announce(ctx, 'Wait for the timeout to end.');
    return;
  }
  const inspected = await ctx.irc.inspectLobbyReady(ctx.channel);
  if (!override) {
    const notReady = inspected.players.filter((row) => !row.ready);
    if (inspected.players.length === 0 || notReady.length) {
      await announce(ctx, 'Not all Ready.');
      return;
    }
    const red = inspected.players.filter((row) => row.team === 'red' || sideForUser(ctx, row.username, row.osuId) === 'red').length;
    const blue = inspected.players.filter((row) => row.team === 'blue' || sideForUser(ctx, row.username, row.osuId) === 'blue').length;
    const pps = ctx.rules.playersPerSide;
    const incomplete: DraftSide[] = [];
    if (ctx.rules.format === 'team_match') {
      if (red < pps) incomplete.push('red');
      if (blue < pps) incomplete.push('blue');
    }
    if (incomplete.length) {
      if (ctx.rules.lineupMode === 'strict') {
        await announce(ctx, `Lineup incomplete. Need ${pps}/side.`);
        return;
      }
      ctx.pendingContinue = new Set(incomplete);
      ctx.continueAcks = new Set();
      await announce(ctx, `Incomplete (${incomplete.join(', ')}). Type !continue.`);
      return;
    }
    const block = mapStartBlock(ctx, inspected.players);
    if (block) {
      await announce(ctx, block);
      return;
    }
  }
  await markMapStarted(ctx);
  await ctx.irc.startMatch(ctx.channel, 5);
}
