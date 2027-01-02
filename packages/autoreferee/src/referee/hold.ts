import { type AutorefSnapshot, type RefereePhase } from './types.js';
import {
  type Internal,
  abortIrcTimer,
  announce,
  isQualFormat,
  setLobbyMap,
  setPhase,
} from './state.js';
import { sideForUser, isPlayer, nameKey, teamName } from './players.js';
import { parseRefereeChat } from './chat.js';
import { isMapPhase, beginReadyGate } from './start-gate.js';
import { beginJoin, beginWarmupVote, beginRollChoice, settleFirstTurn } from './opening.js';
import { promptDraftStep } from './drafting.js';
import {
  advanceByScore,
  advancePlayAll,
  applyMapScores,
  askOptionalTiebreaker,
  awaitScores,
  onMapFinished,
  playTiebreaker,
  promptNextQualReplay,
  safeClose,
} from './scoring.js';
import type { QualReplayItem } from './match-referee.js';

/** Stopping the bot for people to run the room, and picking a match up again. */

export function isReferee(ctx: Internal, user: string, osuId?: string): boolean {
  const needle = nameKey(osuId ?? user);
  return ctx.opts.referees.some((referee) => isPlayer(referee, needle));
}

/** Players of the match and its staff may stop the bot. */
export function maySetPanic(ctx: Internal, user: string, osuId?: string): boolean {
  return sideForUser(ctx, user, osuId) !== undefined || isReferee(ctx, user, osuId);
}

/** Gives every staff member of the lobby the `!mp` commands of the room. */
export async function addReferees(ctx: Internal) {
  if (!ctx.channel) return;
  // Bancho takes 8 referees per room, and whoever opened it is one.
  for (const referee of ctx.opts.referees.slice(0, 7)) {
    await ctx.irc.addref(ctx.channel, referee.osuId);
  }
}

export async function holdMatch(ctx: Internal, by: string) {
  if (ctx.held || !ctx.channel) return;
  ctx.held = true;
  ctx.heldBy = by;
  ctx.heldFinish = undefined;
  ctx.heldScores = undefined;
  ctx.heldGame = undefined;
  ctx.heldMaps = 0;
  ctx.pendingLagAbort = undefined;
  if (ctx.activeTimeout) {
    ctx.phase = ctx.activeTimeout.resumePhase;
    ctx.activeTimeout = undefined;
  }
  await abortIrcTimer(ctx);
  await addReferees(ctx);
  await announce(ctx, `Referee stopped by ${by}. Staff has been called and can use !mp. Give it back with !bot (score: !score red blue).`);
  setPhase(ctx, ctx.phase, 'held');
  ctx.emitter.emit('hold', { by });
}

/** `!score` while stopped: the maps people played count for the bot too. */
export async function setHeldScore(ctx: Internal, red: number, blue: number) {
  if (!ctx.held || isQualFormat(ctx.rules)) return;
  const max = ctx.rules.firstTo;
  if (![red, blue].every((value) => Number.isInteger(value) && value >= 0 && value <= max)) {
    await announce(ctx, `The score goes from 0 to ${max}.`);
    return;
  }
  ctx.heldMaps += red + blue - (ctx.draft.score.red + ctx.draft.score.blue);
  // Only one map more for one side says who won the latest map.
  const gained = { red: red - ctx.draft.score.red, blue: blue - ctx.draft.score.blue };
  if (gained.red !== 0 || gained.blue !== 0) {
    const single = Math.abs(gained.red) + Math.abs(gained.blue) === 1 && gained.red >= 0 && gained.blue >= 0;
    const side = gained.red === 1 ? 'red' : 'blue';
    ctx.draft.lastMapWinner = single ? side : undefined;
    ctx.draft.secondStarter = undefined;
  }
  ctx.draft.score = { red, blue };
  await announce(ctx, `${teamName(ctx, 'red')} ${red} - ${blue} ${teamName(ctx, 'blue')}.`);
  ctx.emitter.emit('score', { red, blue });
}

/** The only words the bot listens to while stopped. */
export async function onHeldChat(ctx: Internal, action: { user: string; message: string; osuId?: string }) {
  const parsed = parseRefereeChat(action.message);
  if (parsed.kind !== 'release' && parsed.kind !== 'score_set') return;
  if (!isReferee(ctx, action.user, action.osuId)) {
    await announce(ctx, 'Only the staff can do that.');
    return;
  }
  if (parsed.kind === 'release') await releaseMatch(ctx, action.user);
  else await setHeldScore(ctx, parsed.red, parsed.blue);
}

export async function releaseMatch(ctx: Internal, by: string) {
  if (!ctx.held) return;
  ctx.held = false;
  ctx.heldBy = undefined;
  const finish = ctx.heldFinish;
  const scores = ctx.heldScores;
  const game = ctx.heldGame;
  const counted = ctx.heldMaps;
  ctx.heldFinish = undefined;
  ctx.heldScores = undefined;
  ctx.heldGame = undefined;
  ctx.heldMaps = 0;
  await announce(ctx, `Referee back (${by}).`);
  ctx.emitter.emit('release', { by });
  setPhase(ctx, ctx.phase, 'resumed');

  // People already played the map on the table and counted it.
  if (counted > 0) {
    ctx.mapInProgress = false;
    ctx.mapStartedAt = undefined;
    ctx.awaitingScoreApply = false;
    ctx.draft.mapsPlayed += counted;
    ctx.currentSlot = undefined;
    const phase = ctx.draft.script[ctx.draft.scriptIndex];
    if (phase?.type === 'pick_play' && phase.until.kind === 'maps_played' && ctx.draft.mapsPlayed >= phase.until.count) {
      ctx.draft.scriptIndex += 1;
      ctx.draft.actionsDoneInPhase = 0;
    }
    await advanceByScore(ctx);
    return;
  }
  if (scores) {
    ctx.awaitingScoreApply = true;
    await applyMapScores(ctx, scores, game);
    return;
  }
  if (finish) {
    await onMapFinished(ctx, finish);
    return;
  }
  if (ctx.awaitingScoreApply) {
    await awaitScores(ctx, []);
    return;
  }
  if (ctx.mapInProgress) {
    await announce(ctx, 'Waiting for the map to finish.');
    return;
  }
  await continuePhase(ctx, ctx.phase);
}

/** Staff turned the bot on again for a room they may have been running by hand. */
export async function takeBack(
  ctx: Internal,
  phase: RefereePhase,
  snap: AutorefSnapshot | undefined,
  score?: { red: number; blue: number },
) {
  const current = ctx.draft.score;
  const changed = score && (score.red !== current.red || score.blue !== current.blue);
  if (!changed && !ctx.held) {
    await announce(ctx, 'Referee back.');
    await continuePhase(ctx, phase, snap);
    return;
  }
  ctx.held = true;
  if (changed) await setHeldScore(ctx, score.red, score.blue);
  await releaseMatch(ctx, 'staff');
}

/** Puts back what the previous worker had saved. */
export function restoreSnapshot(ctx: Internal, snap?: AutorefSnapshot) {
  if (!snap) return;
  if (snap.draft) Object.assign(ctx.draft, snap.draft);
  if (snap.score) ctx.draft.score = { ...snap.score };
  if (snap.mapsPlayed != null) ctx.draft.mapsPlayed = snap.mapsPlayed;
  if (snap.timeoutsUsed) ctx.timeoutsUsed = { ...snap.timeoutsUsed };
  ctx.abortsThisMap = snap.abortsThisMap ?? 0;
  ctx.replayAccepted = snap.replayAccepted ?? false;
  ctx.currentSlot = ctx.pool.find((row) => row.slot === snap.currentSlot);
  ctx.qualReplayQueue = [
    // The question to the player was open: ask it again.
    ...(snap.currentReplay ? [snap.currentReplay] : []),
    ...(snap.qualReplayQueue ?? []),
  ] as QualReplayItem[];
  // Stopped before the restart: it stays stopped, and remembers what it was waiting for.
  ctx.held = snap.held ?? false;
  ctx.heldBy = snap.heldBy ?? undefined;
  if (ctx.held) {
    ctx.mapInProgress = snap.mapInProgress ?? false;
    ctx.awaitingScoreApply = snap.awaitingScoreApply ?? false;
  }
}

/** Goes on from the phase in which the previous worker, or the staff, left the match. */
export async function continuePhase(ctx: Internal, phase: RefereePhase, snap?: AutorefSnapshot) {
  if (ctx.currentSlot && isMapPhase(ctx)) {
    if (snap?.awaitingScoreApply) {
      await awaitScores(ctx, []);
      return;
    }
    // Still being played: its end is read as usual, and nothing restarts it meanwhile.
    if (snap?.mapInProgress) {
      ctx.mapInProgress = true;
      ctx.mapStartedAt = Date.now();
      await announce(ctx, 'Referee back. Waiting for the map to finish.');
      return;
    }
    await setLobbyMap(ctx, ctx.currentSlot);
    await beginReadyGate(ctx);
    return;
  }
  switch (phase) {
    case 'setup':
    case 'joining':
      return beginJoin(ctx);
    case 'warmup_vote':
    case 'warmups':
      return beginWarmupVote(ctx);
    case 'roll_choice':
      return ctx.draft.rollWinner ? settleFirstTurn(ctx, ctx.draft.rollWinner) : beginRollChoice(ctx);
    case 'drafting':
    case 'playing':
      return promptDraftStep(ctx);
    case 'playing_all':
      return advancePlayAll(ctx);
    case 'qual_replay':
      return promptNextQualReplay(ctx);
    case 'tb_mandatory':
      return playTiebreaker(ctx);
    case 'tb_optional':
      return askOptionalTiebreaker(ctx);
    default:
      // Already decided: there is nothing left to referee.
      await safeClose(ctx);
  }
}
