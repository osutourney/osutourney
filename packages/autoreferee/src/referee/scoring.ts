import { filterAvailableSlots } from '../draft/slots.js';
import { type DraftSide, type MappoolSlot } from '../draft/types.js';
import { DEFAULT_MOD_MULTIPLIERS, applyModMultipliers } from '../score/mod-score.js';
import { type MapGame, type MapScoreLine } from './types.js';
import {
  type Internal,
  clearReadyPoll,
  clearTimer,
  guard,
  SCORE_TIMEOUT_MS,
  isQualFormat,
  announce,
  statusLine,
  setPhase,
  startTimer,
  abortIrcTimer,
  setLobbyMap,
  modNames,
  modTag,
} from './state.js';
import { isMapPhase, beginReadyGate } from './start-gate.js';
import { onMatchAborted, clearLagAbortVote, resetAbortsForNewMap } from './aborts.js';
import { sideForUser, rosterSubs, playerLabel, nameKey, isPlayer } from './players.js';
import { promptDraftStep } from './drafting.js';
import type { QualReplayItem } from './match-referee.js';

/** Map results, replays, tiebreaker and the end of the match. */

/** Lobby team as Bancho reports it: a color or its number. */
function sideFromTeamTag(team: string | undefined): DraftSide | undefined {
  if (team === 'blue' || team === '2') return 'blue';
  if (team === 'red' || team === '1') return 'red';
  return undefined;
}

export async function onMapFinished(
  ctx: Internal,
  scores: Array<{ osuId: string; score: number; team?: string; username?: string; mods?: string[] }>,
) {
  // A second "finished" line must not ask for the scores again.
  if (!isMapPhase(ctx) || ctx.awaitingScoreApply) return;
  // Abort must not be treated as a scored finish.
  if (ctx.abortPending) {
    await onMatchAborted(ctx, { reason: 'abort_pending_finish_ignored', byBot: true });
    return;
  }
  clearReadyPoll(ctx);
  clearTimer(ctx);
  clearLagAbortVote(ctx);
  ctx.mapInProgress = false;
  ctx.mapStartedAt = undefined;
  ctx.abortPending = false;

  await awaitScores(ctx, scores);
}

/** Asks the host for the scores of the map that ended, and goes on without them if they never come. */
export async function awaitScores(ctx: Internal, scores: MapScoreLine[]) {
  const disconnected = [...ctx.leftDuringMap];
  ctx.awaitingScoreApply = true;
  ctx.awaitingScoreSince = new Date().toISOString();
  ctx.emitter.emit('map_finished', {
    mpId: ctx.mpId ?? '',
    channel: ctx.channel,
    slot: ctx.currentSlot?.slot,
    beatmapId: ctx.currentSlot?.beatmapId,
    disconnectedOsuIds: disconnected,
    ircScores: scores,
  });

  // FakeIRC / tests often provide scores inline — apply immediately.
  // Live host fetches osu API and dispatches `score.apply`.
  if (scores.length > 0) {
    await applyMapScores(ctx, scores);
  } else {
    // Host fetch timeout — advance with DC zeros / empty sheet (no IRC timer noise).
    clearTimer(ctx);
    ctx.timer = setTimeout(() => {
      guard(ctx, 'score_timeout', async () => {
        if (ctx.awaitingScoreApply) await applyMapScores(ctx, []);
      });
    }, SCORE_TIMEOUT_MS);
  }
}

export async function applyMapScores(ctx: Internal, scores: MapScoreLine[], game?: MapGame) {
  if (!ctx.awaitingScoreApply) return;
  clearTimer(ctx);
  ctx.awaitingScoreApply = false;
  ctx.awaitingScoreSince = undefined;

  const slot = ctx.currentSlot;
  const multipliers = { ...(ctx.rules.modMultipliers ?? DEFAULT_MOD_MULTIPLIERS), ...slot?.modMultipliers };
  const disconnected = new Set(ctx.leftDuringMap);
  ctx.leftDuringMap = new Set();

  let settingsMods = new Map<string, string[]>();
  if (slot?.freemod && ctx.channel) {
    try {
      const inspected = await ctx.irc.inspectLobbyReady(ctx.channel);
      settingsMods = new Map(inspected.players.map((row) => [row.osuId, row.mods ?? []]));
    } catch {
      // best-effort
    }
  }

  const byId = new Map<string, MapScoreLine>();
  for (const row of scores) byId.set(row.osuId, row);
  if (!byId.size && !disconnected.size && ctx.phase !== 'qual_replay') {
    await replayMap(ctx, 'No scores received');
    return;
  }

  // Qual: DC'd players skip this attempt and enter replay queue (missing score later).
  if (isQualFormat(ctx.rules) && slot && disconnected.size && ctx.phase !== 'qual_replay') {
    for (const osuId of disconnected) {
      byId.delete(osuId);
      const team = sideForUser(ctx, osuId, osuId);
      const already = ctx.qualReplayQueue.some(
        (item) => item.forOsuId === osuId && item.slot === slot.slot && item.beatmapId === slot.beatmapId,
      );
      if (!already) {
        ctx.qualReplayQueue.push({
          slot: slot.slot,
          beatmapId: slot.beatmapId,
          freemod: Boolean(slot.freemod),
          mods: slot.mods,
          fmRules: slot.fmRules,
          forOsuId: osuId,
          team,
          label: slot.slot,
        });
      }
    }
  }

  // Match (and declined/failed presence): force DC score 0 (acc WC → 0 as well).
  if (!isQualFormat(ctx.rules) || ctx.phase === 'qual_replay') {
    for (const osuId of disconnected) {
      byId.set(osuId, { osuId, score: 0, mods: [], team: sideForUser(ctx, osuId, osuId) });
    }
  }

  // Qual replay: only credit the replaying player (or sub who finished).
  if (ctx.phase === 'qual_replay' && ctx.currentReplay) {
    const target = ctx.currentReplay.forOsuId;
    const allowed = new Set([target, ...rosterSubs(ctx, ctx.currentReplay.team)]);
    for (const key of [...byId.keys()]) {
      if (!allowed.has(key) && key !== target) byId.delete(key);
    }
    // If target DC'd again during replay, re-queue (ask again later; no 0 yet).
    if (disconnected.has(target) || ![...byId.keys()].some((id) => allowed.has(id))) {
      ctx.qualReplayQueue.push({ ...ctx.currentReplay });
      ctx.currentReplay = undefined;
      await announce(ctx, `${playerLabel(ctx, target)} DC on replay — queued again.`);
      await promptNextQualReplay(ctx);
      return;
    }
  }

  const adjusted = [...byId.values()].map((row) => {
    const mods = row.mods?.length ? row.mods : settingsMods.get(row.osuId) ?? [];
    const rawScore = disconnected.has(row.osuId) && !isQualFormat(ctx.rules) ? 0 : row.score;
    const forcedZero = disconnected.has(row.osuId) && !isQualFormat(ctx.rules);
    const modded = (slot?.freemod || mods.length) ? applyModMultipliers(rawScore, mods, multipliers) : rawScore;
    const score = forcedZero ? 0 : modded;
    return {
      osuId: row.osuId,
      username: row.username,
      team: row.team,
      mods,
      rawScore,
      score,
      disconnected: forcedZero || undefined,
      accuracy: row.accuracy,
      maxCombo: row.maxCombo,
      statistics: row.statistics,
    };
  });

  let red = 0;
  let blue = 0;
  for (const row of adjusted) {
    const side = sideFromTeamTag(row.team) ?? sideForUser(ctx, row.osuId, row.osuId);
    if (side === 'red') red += row.score;
    if (side === 'blue') blue += row.score;
  }
  if (!isQualFormat(ctx.rules) && red === blue) {
    await replayMap(ctx, `Tie (${red} - ${blue})`);
    return;
  }
  const mapWinner: DraftSide = red > blue ? 'red' : 'blue';
  if (!isQualFormat(ctx.rules)) {
    ctx.draft.score[mapWinner] += 1;
    ctx.draft.lastMapWinner = mapWinner;
    ctx.draft.secondStarter = undefined;
  }
  if (ctx.phase !== 'qual_replay') {
    ctx.draft.mapsPlayed += 1;
  }
  ctx.emitter.emit('score', {
    red: ctx.draft.score.red,
    blue: ctx.draft.score.blue,
    mapScores: adjusted,
    slot: slot?.slot,
    beatmapId: slot?.beatmapId,
    game,
  });

  if (ctx.phase === 'qual_replay') {
    ctx.currentReplay = undefined;
    await promptNextQualReplay(ctx);
    return;
  }

  if (isQualFormat(ctx.rules)) {
    await advancePlayAll(ctx);
    return;
  }

  await announce(ctx, statusLine(ctx.opts, ctx.draft.score, ctx.rules.bestOf, `Map: ${mapWinner}`));

  await advanceByScore(ctx);
}

/** What comes after a map of a team match, from the score it left. */
export async function advanceByScore(ctx: Internal) {
  // One map away for both: the last one is the tiebreaker, when the pool has it.
  const tied = ctx.draft.score.red === ctx.rules.firstTo - 1 && ctx.draft.score.blue === ctx.rules.firstTo - 1;
  if (tied && ctx.pool.some((row) => row.tiebreaker)) {
    await playTiebreaker(ctx);
    return;
  }
  if (ctx.draft.score.red >= ctx.rules.firstTo || ctx.draft.score.blue >= ctx.rules.firstTo) {
    if (ctx.rules.optionalTb && ctx.phase !== 'tb_mandatory') {
      await askOptionalTiebreaker(ctx);
      return;
    }
    await finishMatch(ctx, 'first_to');
    return;
  }

  const phase = ctx.draft.script[ctx.draft.scriptIndex];
  if (phase?.type === 'pick_play') {
    if (phase.until.kind === 'maps_played' && ctx.draft.mapsPlayed >= phase.until.count) {
      ctx.draft.scriptIndex += 1;
      ctx.draft.actionsDoneInPhase = 0;
    }
  }
  setPhase(ctx, 'drafting');
  await promptDraftStep(ctx);
}

/** Nobody can be given this map: the same one is played again. */
export async function replayMap(ctx: Internal, reason: string) {
  await announce(ctx, `${reason}: the map is played again.`);
  resetAbortsForNewMap(ctx);
  await beginReadyGate(ctx);
}

export async function promptNextQualReplay(ctx: Internal) {
  const next = ctx.qualReplayQueue.shift();
  if (!next) {
    await finishMatch(ctx, 'play_all_done');
    return;
  }
  ctx.currentReplay = next;
  ctx.replayAccepted = false;
  setPhase(ctx, 'qual_replay', next.slot);
  const name = playerLabel(ctx, next.forOsuId);
  await announce(
    ctx,
    `${name}: replay ${next.slot}? !yes (or team/sub) / !no → 0. Skipping = 0.`,
  );
  await startTimer(ctx, ctx.rules.timers.downloadReadySec, async () => {
    // Timeout = decline
    await declineQualReplay(ctx, next);
  });
}

export function canAnswerReplay(ctx: Internal, item: QualReplayItem, user?: string, osuId?: string): boolean {
  const needle = nameKey(osuId ?? user ?? '');
  if (!needle) return false;
  if (nameKey(item.forOsuId) === needle) return true;
  const side = item.team ?? sideForUser(ctx, user, osuId);
  if (!side) return false;
  const team = side === 'red' ? ctx.opts.teams.red : ctx.opts.teams.blue;
  return Boolean(team?.players.some((player) => isPlayer(player, needle)));
}

export async function acceptQualReplay(ctx: Internal, item: QualReplayItem) {
  await abortIrcTimer(ctx);
  ctx.replayAccepted = true;
  const slot: MappoolSlot = {
    slot: item.slot,
    beatmapId: item.beatmapId,
    mods: item.mods,
    freemod: item.freemod,
    fmRules: item.fmRules,
    modMultipliers: ctx.pool.find((row) => row.slot === item.slot)?.modMultipliers,
    unbannable: false,
    unprotectable: false,
    tiebreaker: false,
  };
  resetAbortsForNewMap(ctx);
  await setLobbyMap(ctx, slot);
  await announce(ctx, `Replay ${item.slot} for ${playerLabel(ctx, item.forOsuId)} — ready up.`);
  await beginReadyGate(ctx, {
    label: `Replay ${item.slot} ready.`,
  });
}

export async function declineQualReplay(ctx: Internal, item: QualReplayItem) {
  await abortIrcTimer(ctx);
  ctx.currentReplay = undefined;
  ctx.emitter.emit('score', {
    red: ctx.draft.score.red,
    blue: ctx.draft.score.blue,
    mapScores: [{
      osuId: item.forOsuId,
      score: 0,
      rawScore: 0,
      mods: [],
      team: item.team,
      disconnected: true,
    }],
    slot: item.slot,
    beatmapId: item.beatmapId,
  });
  await announce(ctx, `${playerLabel(ctx, item.forOsuId)} declined ${item.slot} → 0.`);
  await promptNextQualReplay(ctx);
}

export async function playTiebreaker(ctx: Internal) {
  const tb = ctx.pool.find((row) => row.tiebreaker) ?? filterAvailableSlots(ctx.pool, ctx.draft, 'pick')[0];
  if (!tb) {
    await finishMatch(ctx, 'no_tb_map');
    return;
  }
  ctx.currentSlot = tb;
  setPhase(ctx, 'tb_mandatory', tb.slot);
  resetAbortsForNewMap(ctx);
  await setLobbyMap(ctx, tb);
  {
    const a = ctx.opts.teams.red?.name ?? 'Red';
    const b = ctx.opts.teams.blue?.name ?? 'Blue';
    await announce(
      ctx,
      `${a} | ${ctx.draft.score.red} - ${ctx.draft.score.blue} | ${b} // Bo${ctx.rules.bestOf}, we are going to tiebreaker!`,
    );
  }
  await announce(ctx, `TB: ${tb.slot}${modTag(tb)}`);
  await beginReadyGate(ctx);
}

export async function beginPlayAll(ctx: Internal) {
  setPhase(ctx, 'playing_all');
  ctx.draft.scriptIndex = 0;
  await advancePlayAll(ctx);
}

export async function advancePlayAll(ctx: Internal) {
  const playable = ctx.pool.filter((row) => !row.tiebreaker);
  const runs = ctx.rules.qualPoolRuns;
  const totalMaps = playable.length * runs;
  if (!playable.length || ctx.draft.mapsPlayed >= totalMaps) {
    if (ctx.qualReplayQueue.length) {
      await promptNextQualReplay(ctx);
      return;
    }
    await finishMatch(ctx, 'play_all_done');
    return;
  }
  const next = playable[ctx.draft.mapsPlayed % playable.length]!;
  const run = Math.floor(ctx.draft.mapsPlayed / playable.length) + 1;
  ctx.currentSlot = next;
  setPhase(ctx, 'playing_all', next.slot);
  resetAbortsForNewMap(ctx);
  await setLobbyMap(ctx, next);
  const mods = modNames(next);
  const modSuffix = mods.length ? ` ${mods.join(' ')}` : '';
  const runSuffix = runs > 1 ? ` (run ${run}/${runs})` : '';
  await announce(ctx, `${next.slot}${modSuffix}${runSuffix}`);
  await beginReadyGate(ctx);
}

export async function finishForfeit(
  ctx: Internal,
  input: { side?: DraftSide; both?: boolean; reason: string },
) {
  await abortIrcTimer(ctx);
  setPhase(ctx, 'forfeit', input.reason);
  ctx.emitter.emit('forfeit', input);
  let winner: DraftSide | undefined;
  if (input.both) {
    const redSeed = ctx.opts.teams.red?.seed ?? 999;
    const blueSeed = ctx.opts.teams.blue?.seed ?? 999;
    winner = redSeed <= blueSeed ? 'red' : 'blue';
  } else if (input.side === 'red') winner = 'blue';
  else if (input.side === 'blue') winner = 'red';
  ctx.emitter.emit('finished', {
    winner,
    score: ctx.draft.score,
    reason: input.reason,
  });
  await announce(ctx, `Forfeit: ${input.reason}${winner ? ` — winner ${winner}` : ''}`);
  await safeClose(ctx);
}

export async function finishMatch(ctx: Internal, reason: string) {
  await abortIrcTimer(ctx);
  if (isQualFormat(ctx.rules)) {
    setPhase(ctx, 'finished', reason);
    ctx.emitter.emit('finished', {
      winner: undefined,
      score: ctx.draft.score,
      reason,
    });
    const closeSec = ctx.rules.timers.qualCloseSec;
    await announce(ctx, `Qualifiers complete. Closing in ${closeSec}s.`);
    if (closeSec <= 0) {
      await safeClose(ctx);
      return;
    }
    await startTimer(ctx, closeSec, async () => {
      await safeClose(ctx);
    });
    return;
  }

  const leader: DraftSide = ctx.draft.score.red > ctx.draft.score.blue ? 'red' : 'blue';
  const winner = ctx.draft.score.red === ctx.draft.score.blue ? undefined : leader;
  setPhase(ctx, 'finished', reason);
  const a = ctx.opts.teams.red?.name ?? 'Red';
  const b = ctx.opts.teams.blue?.name ?? 'Blue';
  if (winner) {
    const winnerName = winner === 'red' ? a : b;
    await announce(
      ctx,
      `Congratulations to ${winnerName} for winning the match! GGWP to both! You are now free to leave :)`,
    );
  } else {
    await announce(ctx, `${a} | ${ctx.draft.score.red} - ${ctx.draft.score.blue} | ${b} // draw`);
  }
  ctx.emitter.emit('finished', { winner, score: ctx.draft.score, reason });
  await safeClose(ctx);
}

export async function safeClose(ctx: Internal, opts?: { closeMp?: boolean }) {
  if (ctx.closed) return;
  ctx.closed = true;
  clearReadyPoll(ctx);
  clearTimer(ctx);
  if (opts?.closeMp !== false) {
    try {
      if (ctx.channel) await ctx.irc.closeLobby(ctx.channel);
    } catch {
      // ignore
    }
  }
  ctx.gate.release(ctx.id);
}

export async function askOptionalTiebreaker(ctx: Internal) {
  setPhase(ctx, 'tb_optional');
  await announce(ctx, 'Optional TB? Type !tb or !tb no.');
  await startTimer(ctx, ctx.rules.timers.rollChoiceSec, async () => {
    await finishMatch(ctx, 'first_to_no_tb');
  });
}
