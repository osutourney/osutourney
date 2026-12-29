import { type DraftSide } from '../draft/types.js';
import { type Internal, announce, clearReadyPoll, clearTimer, isQualFormat } from './state.js';
import { isMapPhase, beginReadyGate } from './start-gate.js';
import { resolveOsuId } from './players.js';

/** Lag aborts, bot aborts and players leaving mid-map. */

export function clearLagAbortVote(ctx: Internal) {
  ctx.pendingLagAbort = undefined;
}

export function withinPlayerLagAbortWindow(ctx: Internal): boolean {
  if (!ctx.mapInProgress || !ctx.mapStartedAt) return false;
  const windowMs = ctx.rules.timers.playerLagAbortSec * 1000;
  if (windowMs <= 0) return false;
  return Date.now() - ctx.mapStartedAt <= windowMs;
}

/** Sides that must ack a lag abort (configured teams with at least one player). */
export function requiredLagAbortSides(ctx: Internal): DraftSide[] {
  const sides: DraftSide[] = [];
  if ((ctx.opts.teams.red?.players?.length ?? 0) > 0) sides.push('red');
  if ((ctx.opts.teams.blue?.players?.length ?? 0) > 0) sides.push('blue');
  return sides;
}

export async function handleLagAbortCommand(ctx: Internal, side: DraftSide, user: string) {
  if (!ctx.mapInProgress) {
    await announce(ctx, 'No map in progress to abort.');
    return;
  }
  if (!withinPlayerLagAbortWindow(ctx)) {
    await announce(ctx, 'Lag abort window expired — map continues.');
    return;
  }
  if (ctx.abortPending) {
    await announce(ctx, 'Abort already in progress.');
    return;
  }
  if (ctx.abortsThisMap >= ctx.rules.maxAbortsPerMap) {
    await announce(ctx, `No more aborts (${ctx.rules.maxAbortsPerMap}/${ctx.rules.maxAbortsPerMap}).`);
    return;
  }

  const required = requiredLagAbortSides(ctx);
  if (!required.length) {
    await announce(ctx, 'No teams configured for lag abort.');
    return;
  }
  if (!required.includes(side)) {
    await announce(ctx, 'Only rostered team players may request lag abort.');
    return;
  }

  if (!ctx.pendingLagAbort) {
    const windowSec = ctx.rules.timers.playerLagAbortSec;
    const remainingSec = ctx.mapStartedAt
      ? Math.max(1, Math.ceil((ctx.mapStartedAt + windowSec * 1000 - Date.now()) / 1000))
      : windowSec;
    ctx.pendingLagAbort = {
      requester: user,
      required: new Set(required),
      acks: new Set([side]),
      deadlineAt: (ctx.mapStartedAt ?? Date.now()) + windowSec * 1000,
    };
    const waiting = required.filter((row) => row !== side);
    if (!waiting.length) {
      clearLagAbortVote(ctx);
      await requestBotAbort(ctx, `player lag abort (${user})`);
      return;
    }
    await announce(
      ctx,
      `Lag abort requested by ${user} (${side}). Need !yes from: ${waiting.join(', ')} (${remainingSec}s).`,
    );
    return;
  }

  // Existing vote: treat another !abort as a yes for this side.
  await ackLagAbortSide(ctx, side, user);
}

export async function ackLagAbortSide(ctx: Internal, side: DraftSide, user: string) {
  const vote = ctx.pendingLagAbort;
  if (!vote) return;
  if (Date.now() > vote.deadlineAt || !withinPlayerLagAbortWindow(ctx)) {
    clearLagAbortVote(ctx);
    await announce(ctx, 'Lag abort window expired — map continues.');
    return;
  }
  if (!vote.required.has(side)) {
    await announce(ctx, `${side} is not part of this abort vote.`);
    return;
  }
  vote.acks.add(side);
  const remaining = [...vote.required].filter((row) => !vote.acks.has(row));
  if (remaining.length) {
    await announce(ctx, `${side} accepted lag abort (${user}). Waiting: ${remaining.join(', ')}.`);
    return;
  }
  clearLagAbortVote(ctx);
  await requestBotAbort(ctx, `player lag abort (consensus)`);
}

export async function declineLagAbort(ctx: Internal, side: DraftSide) {
  if (!ctx.pendingLagAbort) return;
  if (!ctx.pendingLagAbort.required.has(side)) {
    await announce(ctx, `${side} is not part of this abort vote.`);
    return;
  }
  clearLagAbortVote(ctx);
  await announce(ctx, `${side} declined lag abort — map continues.`);
}

export function resetAbortsForNewMap(ctx: Internal) {
  ctx.abortsThisMap = 0;
  ctx.abortPending = false;
}

export function withinAbortGrace(ctx: Internal): boolean {
  if (!ctx.mapInProgress || !ctx.mapStartedAt) return false;
  const graceMs = ctx.rules.timers.abortGraceSec * 1000;
  if (graceMs <= 0) return false;
  return Date.now() - ctx.mapStartedAt <= graceMs;
}

export async function requestBotAbort(ctx: Internal, reason: string) {
  if (!ctx.channel || ctx.abortPending) return;
  if (ctx.abortsThisMap >= ctx.rules.maxAbortsPerMap) {
    await announce(ctx, `No more aborts (${ctx.rules.maxAbortsPerMap}/${ctx.rules.maxAbortsPerMap}).`);
    return;
  }
  ctx.abortPending = true;
  ctx.lastAbortReason = reason;
  await announce(ctx, `Abort: ${reason}`, { irc: false });
  await ctx.irc.mpAbort(ctx.channel);
}

/** Referee or bot abort — does NOT score the map; reopen ready gate. */
export async function onMatchAborted(
  ctx: Internal,
  input: { reason: string; byBot: boolean },
) {
  if (!isMapPhase(ctx)) return;
  // Ignore duplicate Bancho "Aborted" lines after we already reopened ready.
  if (!ctx.mapInProgress && !ctx.abortPending) return;

  clearReadyPoll(ctx);
  clearTimer(ctx);
  clearLagAbortVote(ctx);
  ctx.mapInProgress = false;
  ctx.mapStartedAt = undefined;
  ctx.abortPending = false;
  ctx.abortsThisMap += 1;
  const max = ctx.rules.maxAbortsPerMap;
  ctx.emitter.emit('abort', {
    reason: input.reason,
    abortsThisMap: ctx.abortsThisMap,
    maxAbortsPerMap: max,
    byBot: input.byBot,
  });
  await announce(ctx, `Aborted ${ctx.abortsThisMap}/${max} — ready up.`);
  await beginReadyGate(ctx, {
    readySec: ctx.rules.timers.abortReadySec,
    graceSec: ctx.rules.timers.downloadGraceSec,
    label: `Ready (${ctx.abortsThisMap}/${max} aborts).`,
  });
}

export async function onPlayerLeftDuringMap(ctx: Internal, username: string) {
  if (!ctx.mapInProgress) return;
  const osuId = resolveOsuId(ctx, username);
  if (!withinAbortGrace(ctx)) {
    ctx.leftDuringMap.add(osuId);
    if (isQualFormat(ctx.rules) && ctx.currentSlot) {
      await announce(ctx, `${username} DC after grace — map continues; replay offered later.`);
    } else {
      await announce(ctx, `${username} DC after grace — score 0 for this map.`);
    }
    return;
  }
  await requestBotAbort(ctx, `${username} left within abort grace`);
}
