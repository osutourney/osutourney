import { randomUUID } from 'node:crypto';
import { RefereeEmitter } from '../events.js';
import { expandSideOrder } from '../draft/order.js';
import { resolveDraftScript } from '../draft/presets.js';
import { wouldExceedSameModStreak } from '../draft/mod-streak.js';
import { filterAvailableSlots, formatSlotList } from '../draft/slots.js';
import {
  draftSnapshotSchema,
  type DraftEntry,
  type DraftRuntime,
  type DraftScriptPhase,
  type DraftSide,
  type MappoolSlot,
} from '../draft/types.js';
import { isAllPlayersReadyMessage } from '../irc/parse-all-ready.js';
import { teamModeCode, winConditionCode } from '../irc/mp-modes.js';
import type { BanchoIrcClient } from '../irc/types.js';
import {
  DEFAULT_MOD_MULTIPLIERS,
  applyModMultipliers,
  validateFmRules,
} from '../score/mod-score.js';
import {
  createLobbyCapacityGate,
  waitForCapacity,
  type LobbyCapacityGate,
} from './capacity.js';
import { parseRefereeChat } from './chat.js';
import {
  createMatchRefereeOptionsSchema,
  type AutorefSnapshot,
  type CreateMatchRefereeOptions,
  type MapScoreLine,
  type MatchRules,
  type RefereeDispatch,
  type RefereePhase,
  type RefereeStateSnapshot,
} from './types.js';

export type QualReplayItem = {
  slot: string;
  beatmapId: string;
  freemod: boolean;
  mods: string[];
  fmRules?: MappoolSlot['fmRules'];
  forOsuId: string;
  team?: string;
  label: string;
};

export type MatchReferee = {
  readonly id: string;
  start(): Promise<void>;
  close(): Promise<void>;
  /**
   * Stop timers / release capacity without `!mp close`, so a human referee
   * can keep the same multiplayer lobby.
   */
  detach(): Promise<void>;
  dispatch(action: RefereeDispatch): Promise<void>;
  on: RefereeEmitter['on'];
  getState(): RefereeStateSnapshot;
  /** Minimal FSM snapshot for host persistence / failover. */
  getSnapshot(): Record<string, unknown>;
};

type Internal = {
  irc: BanchoIrcClient;
  opts: CreateMatchRefereeOptions;
  rules: MatchRules;
  gate: LobbyCapacityGate;
  emitter: RefereeEmitter;
  id: string;
  phase: RefereePhase;
  channel?: string;
  mpId?: string;
  url?: string;
  timer?: ReturnType<typeof setTimeout>;
  readyPoll?: ReturnType<typeof setInterval>;
  /** Prevent double-advance while a map countdown/play is in flight. */
  mapInProgress: boolean;
  /** When `!mp start 5` was issued (DC grace + lag-abort window measured from here). */
  mapStartedAt?: number;
  /** Aborts used on the current map (bot + referee). */
  abortsThisMap: number;
  /** Bot already sent `!mp abort` — wait for Bancho ack before counting again. */
  abortPending: boolean;
  /** Open player lag-abort vote (`!abort`); independent of DC grace. */
  pendingLagAbort?: {
    requester: string;
    required: Set<DraftSide>;
    acks: Set<DraftSide>;
    deadlineAt: number;
  };
  /** Last reason given for not starting, so the ready poll does not repeat it every 2 s. */
  lastStartBlock?: string;
  /** Last bot abort reason (kept until Bancho ack so the abort event stays informative). */
  lastAbortReason?: string;
  draft: DraftRuntime;
  pool: MappoolSlot[];
  /** Slot currently set in the lobby (for FM gate + score events). */
  currentSlot?: MappoolSlot;
  /** osu! id of each name read from `!mp settings`: leave messages only carry the name. */
  seenIds: Map<string, string>;
  /** Players who left after abort grace during the current map. */
  leftDuringMap: Set<string>;
  /** Waiting for host `score.apply` (osu API) before advancing. */
  awaitingScoreApply: boolean;
  /** When awaitingScoreApply became true (ISO). */
  awaitingScoreSince?: string;
  /** Captain rolls (Bancho `rolled N`). */
  rolls: { red?: number; blue?: number };
  /** Internal re-roll attempts after ties (not announced). */
  rollTieAttempts: number;
  qualReplayQueue: QualReplayItem[];
  currentReplay?: QualReplayItem;
  warmupVotes: { red?: boolean; blue?: boolean };
  /** Whose warmup host turn: red → blue → done. */
  warmupTurn?: DraftSide;
  pendingContinue: Set<DraftSide>;
  continueAcks: Set<DraftSide>;
  /** Match timeouts used per side (`!timeout`). */
  timeoutsUsed: { red: number; blue: number };
  /** A `!mp settings` check is on its way. */
  checkingReady: boolean;
  /** The player (or a teammate) said yes to the replay in turn. */
  replayAccepted: boolean;
  /** Active between-map timeout; resumePhase is restored when it ends. */
  activeTimeout?: { side: DraftSide; resumePhase: RefereePhase };
  closed: boolean;
};

const MAX_ROLL_TIE_ATTEMPTS = 5;
/** Ready lines are checked at once; this only covers the ones that were missed. Every lobby shares the send limit. */
const READY_POLL_MS = 5_000;
/** Longer than the retries of the host against the osu! API. */
const SCORE_TIMEOUT_MS = 45_000;

function isQualFormat(rules: MatchRules): boolean {
  return rules.format === 'qualifier' || rules.format === 'play_all';
}

function modsCommandForSlot(slot: MappoolSlot): string[] {
  if (slot.freemod) return ['Freemod'];
  return slot.mods.filter((mod) => {
    const key = mod.replace(/^\+/, '').trim().toUpperCase();
    return key !== 'FM' && key !== 'FREEMOD';
  });
}

async function setLobbyMap(ctx: Internal, slot: MappoolSlot) {
  ctx.currentSlot = slot;
  await ctx.irc.setMap(ctx.channel!, slot.beatmapId, modsCommandForSlot(slot), slot.mode);
}

function statusLine(
  opts: CreateMatchRefereeOptions,
  score: { red: number; blue: number },
  bestOf: number,
  suffix: string,
) {
  const a = opts.teams.red?.name ?? 'Red';
  const b = opts.teams.blue?.name ?? 'Blue';
  return `${a} | ${score.red} - ${score.blue} | ${b} // Bo${bestOf}, ${suffix}`;
}

/** Spodai Template: protect / ban prompts pasted into MP chat. */
function draftPromptLine(
  kind: 'protect' | 'ban' | 'player_ban', team: string, banOrdinal?: number, tier?: string,
): string {
  if (kind === 'player_ban') return `${team}, choose a map that the rival ${tier} cannot play (!ban <map>)`;
  if (kind === 'protect') {
    return `${team}, you may protect a map (this means it cannot be banned later)`;
  }
  const word = banOrdinal == null || banOrdinal <= 1 ? 'first' : banOrdinal === 2 ? 'second' : 'next';
  return `${team}, your ${word} ban please`;
}

function pickPromptLine(
  opts: CreateMatchRefereeOptions,
  score: { red: number; blue: number },
  bestOf: number,
  team: string,
  pickSeconds: number,
) {
  const a = opts.teams.red?.name ?? 'Red';
  const b = opts.teams.blue?.name ?? 'Blue';
  return `${a} | ${score.red} - ${score.blue} | ${b} // Bo${bestOf}, ${team} you have ${pickSeconds} seconds to pick a map`;
}

/** Domain announce always; IRC only when `irc` is true (default). */
async function announce(ctx: Internal, message: string, opts?: { irc?: boolean }) {
  ctx.emitter.emit('announce', { message });
  if (opts?.irc === false) return;
  if (ctx.channel) await ctx.irc.sendMessage(ctx.channel, message);
}

function snapshot(ctx: Internal): RefereeStateSnapshot {
  return {
    phase: ctx.phase,
    channel: ctx.channel,
    mpId: ctx.mpId,
    url: ctx.url,
    score: { ...ctx.draft.score },
    bestOf: ctx.rules.bestOf,
    firstTo: ctx.rules.firstTo,
  };
}

function fsmSnapshot(ctx: Internal): Record<string, unknown> {
  return {
    phase: ctx.phase,
    score: { ...ctx.draft.score },
    mapsPlayed: ctx.draft.mapsPlayed,
    qualReplayQueue: ctx.qualReplayQueue,
    mpId: ctx.mpId,
    channel: ctx.channel,
    url: ctx.url,
    awaitingScoreApply: ctx.awaitingScoreApply,
    awaitingScoreSince: ctx.awaitingScoreSince ?? null,
    draft: draftSnapshotSchema.parse(ctx.draft),
    currentSlot: ctx.currentSlot?.slot ?? null,
    mapInProgress: ctx.mapInProgress,
    abortsThisMap: ctx.abortsThisMap,
    timeoutsUsed: { ...ctx.timeoutsUsed },
    currentReplay: ctx.currentReplay ?? null,
    updatedAt: new Date().toISOString(),
  };
}

function emitState(ctx: Internal, detail?: string) {
  const state = snapshot(ctx);
  if (detail) state.detail = detail;
  ctx.emitter.emit('state', state);
}

function clearReadyPoll(ctx: Internal) {
  if (ctx.readyPoll) {
    clearInterval(ctx.readyPoll);
    ctx.readyPoll = undefined;
  }
}

function clearTimer(ctx: Internal) {
  if (ctx.timer) {
    clearTimeout(ctx.timer);
    ctx.timer = undefined;
  }
}

async function abortIrcTimer(ctx: Internal) {
  clearReadyPoll(ctx);
  if (ctx.channel) await ctx.irc.mpAbortTimer(ctx.channel);
  clearTimer(ctx);
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** All present players ready + format/lineup rules. Verified via `!mp settings`. */
function lineupReadyForStart(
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

type LobbyPlayer = { team?: string; username?: string; osuId: string; mods?: string[] };

/** What the tiers of a side are missing to play the current map, or what they cannot do in it. */
function tierBlock(ctx: Internal, players: readonly LobbyPlayer[]): string | undefined {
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
function mapStartBlock(ctx: Internal, players: readonly LobbyPlayer[]): string | undefined {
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
async function announceStartBlock(ctx: Internal, reason: string) {
  if (ctx.lastStartBlock === reason) return;
  ctx.lastStartBlock = reason;
  await announce(ctx, reason);
}

/** Phases with a map on the table. A replay only counts once its player accepted it. */
function isMapPhase(ctx: Internal): boolean {
  return ctx.phase === 'playing' || ctx.phase === 'playing_all' || ctx.phase === 'tb_mandatory'
    || (ctx.phase === 'qual_replay' && ctx.replayAccepted);
}

async function markMapStarted(ctx: Internal) {
  // Nothing of the ready window may fire in the middle of the map.
  clearReadyPoll(ctx);
  clearTimer(ctx);
  ctx.mapInProgress = true;
  ctx.mapStartedAt = Date.now();
  ctx.abortPending = false;
  ctx.leftDuringMap = new Set();
  clearLagAbortVote(ctx);
  // The host saves the state on every phase event: a new worker must know that a map is on.
  ctx.emitter.emit('phase', { phase: ctx.phase, detail: 'map_started' });
}

function clearLagAbortVote(ctx: Internal) {
  ctx.pendingLagAbort = undefined;
}

function withinPlayerLagAbortWindow(ctx: Internal): boolean {
  if (!ctx.mapInProgress || !ctx.mapStartedAt) return false;
  const windowMs = ctx.rules.timers.playerLagAbortSec * 1000;
  if (windowMs <= 0) return false;
  return Date.now() - ctx.mapStartedAt <= windowMs;
}

/** Sides that must ack a lag abort (configured teams with at least one player). */
function requiredLagAbortSides(ctx: Internal): DraftSide[] {
  const sides: DraftSide[] = [];
  if ((ctx.opts.teams.red?.players?.length ?? 0) > 0) sides.push('red');
  if ((ctx.opts.teams.blue?.players?.length ?? 0) > 0) sides.push('blue');
  return sides;
}

async function handleLagAbortCommand(ctx: Internal, side: DraftSide, user: string) {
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

async function ackLagAbortSide(ctx: Internal, side: DraftSide, user: string) {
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

async function declineLagAbort(ctx: Internal, side: DraftSide) {
  if (!ctx.pendingLagAbort) return;
  if (!ctx.pendingLagAbort.required.has(side)) {
    await announce(ctx, `${side} is not part of this abort vote.`);
    return;
  }
  clearLagAbortVote(ctx);
  await announce(ctx, `${side} declined lag abort — map continues.`);
}

async function tryStartIfReady(ctx: Internal): Promise<boolean> {
  if (ctx.closed || !ctx.channel || ctx.mapInProgress || ctx.awaitingScoreApply || !isMapPhase(ctx)) return false;
  // Every Ready line asks for a check: one at a time is enough.
  if (ctx.checkingReady) return false;
  ctx.checkingReady = true;
  try {
    // Always re-check with !mp settings against lineup/format rules before starting.
    const inspected = await ctx.irc.inspectLobbyReady(ctx.channel);
    if (ctx.closed || ctx.mapInProgress || !isMapPhase(ctx)) return false;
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

function armReadyPoll(ctx: Internal) {
  clearReadyPoll(ctx);
  ctx.readyPoll = setInterval(() => {
    void tryStartIfReady(ctx);
  }, READY_POLL_MS);
}

/** Ready window: poll `!mp settings`; start early when lineup is ready. */
async function beginReadyGate(
  ctx: Internal,
  opts?: { readySec?: number; graceSec?: number; label?: string },
) {
  if (!ctx.channel) return;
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

function resetAbortsForNewMap(ctx: Internal) {
  ctx.abortsThisMap = 0;
  ctx.abortPending = false;
}

function withinAbortGrace(ctx: Internal): boolean {
  if (!ctx.mapInProgress || !ctx.mapStartedAt) return false;
  const graceMs = ctx.rules.timers.abortGraceSec * 1000;
  if (graceMs <= 0) return false;
  return Date.now() - ctx.mapStartedAt <= graceMs;
}

async function requestBotAbort(ctx: Internal, reason: string) {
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
async function onMatchAborted(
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

function resolveOsuId(ctx: Internal, usernameOrId: string): string {
  const needle = nameKey(usernameOrId);
  for (const team of [ctx.opts.teams.red, ctx.opts.teams.blue]) {
    for (const player of team?.players ?? []) {
      if (isPlayer(player, needle)) return player.osuId;
    }
  }
  return ctx.seenIds.get(needle) ?? usernameOrId;
}

async function onPlayerLeftDuringMap(ctx: Internal, username: string) {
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

async function startTimer(ctx: Internal, seconds: number, onExpire: () => void | Promise<void>) {
  await abortIrcTimer(ctx);
  // A step that was running when the referee closed or detached must not wake it up again.
  if (ctx.closed) return;
  if (ctx.channel) await ctx.irc.mpTimer(ctx.channel, seconds);
  clearTimer(ctx);
  ctx.timer = setTimeout(() => {
    guard(ctx, 'timer', async () => { await onExpire(); });
  }, seconds * 1000);
}

/** Runs a step nobody awaits: an IRC error is reported instead of taking the process down. */
function guard(ctx: Internal, step: string, run: () => Promise<void>): Promise<void> {
  if (ctx.closed) return Promise.resolve();
  return run().catch((cause) => {
    ctx.emitter.emit('error', { message: `${step}_failed`, cause });
  });
}

function setPhase(ctx: Internal, phase: RefereePhase, detail?: string) {
  ctx.phase = phase;
  ctx.emitter.emit('phase', { phase, detail });
  emitState(ctx, detail);
}

function allInvites(ctx: Internal): string[] {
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
function nameKey(value: string): string {
  return value.trim().toLowerCase().replace(/ /g, '_');
}

function isPlayer(player: { osuId: string; username?: string }, needle: string): boolean {
  return nameKey(player.osuId) === needle || (player.username != null && nameKey(player.username) === needle);
}

function teamName(ctx: Internal, side: DraftSide): string {
  return ctx.opts.teams[side]?.name ?? (side === 'red' ? 'Red' : 'Blue');
}

function sideForUser(ctx: Internal, user?: string, osuId?: string): DraftSide | undefined {
  const needle = nameKey(osuId ?? user ?? '');
  if (!needle) return undefined;
  for (const side of ['red', 'blue'] as const) {
    if (ctx.opts.teams[side]?.players.some((player) => isPlayer(player, needle))) return side;
  }
  if (ctx.opts.captains?.redOsuId?.toLowerCase() === needle) return 'red';
  if (ctx.opts.captains?.blueOsuId?.toLowerCase() === needle) return 'blue';
  return undefined;
}

function isCaptain(ctx: Internal, side: DraftSide, user?: string, osuId?: string): boolean {
  const cap = side === 'red' ? ctx.opts.captains?.redOsuId : ctx.opts.captains?.blueOsuId;
  const needle = nameKey(osuId ?? user ?? '');
  if (cap && cap.toLowerCase() === needle) return true;
  const player = ctx.opts.teams[side]?.players.find((row) => isPlayer(row, needle));
  return Boolean(player?.isCaptain || (!cap && player));
}

async function beginJoin(ctx: Internal) {
  setPhase(ctx, 'joining', 'waiting for players');
  const invites = allInvites(ctx);
  for (const target of invites) {
    await ctx.irc.invitePlayer(ctx.channel!, target);
  }
  for (const streamer of ctx.opts.streamers) {
    await ctx.irc.addref(ctx.channel!, streamer);
  }
  await announce(ctx, `Join window ${ctx.rules.timers.joinSec}s — invites sent.`);
  await startTimer(ctx, ctx.rules.timers.joinSec, () => onJoinTimeout(ctx));
}

async function onJoinTimeout(ctx: Internal) {
  const inspected = await ctx.irc.inspectLobbyReady(ctx.channel!);
  const redPresent = inspected.players.some((row) => row.team === 'red' || sideForUser(ctx, row.username, row.osuId) === 'red');
  const bluePresent = inspected.players.some((row) => row.team === 'blue' || sideForUser(ctx, row.username, row.osuId) === 'blue');

  if (ctx.rules.format === 'qualifier' || ctx.rules.format === 'play_all') {
    if (!redPresent && !bluePresent && inspected.players.length === 0) {
      await finishForfeit(ctx, { both: true, reason: 'no_players_joined' });
      return;
    }
    await abortIrcTimer(ctx);
    await beginPlayAll(ctx);
    return;
  }

  if (!redPresent && !bluePresent) {
    await finishForfeit(ctx, { both: true, reason: 'both_teams_noshow' });
    return;
  }
  if (!redPresent) {
    await finishForfeit(ctx, { side: 'red', reason: 'red_noshow' });
    return;
  }
  if (!bluePresent) {
    await finishForfeit(ctx, { side: 'blue', reason: 'blue_noshow' });
    return;
  }

  await abortIrcTimer(ctx);
  await beginWarmupVote(ctx);
}

async function maybeAdvanceOnJoin(ctx: Internal) {
  if (ctx.phase !== 'joining' || ctx.rules.format !== 'team_match') return;
  const inspected = await ctx.irc.inspectLobbyReady(ctx.channel!);
  const red = inspected.players.some((row) => sideForUser(ctx, row.username, row.osuId) === 'red' || row.team === 'red');
  const blue = inspected.players.some((row) => sideForUser(ctx, row.username, row.osuId) === 'blue' || row.team === 'blue');
  if (red && blue) {
    await abortIrcTimer(ctx);
    await beginWarmupVote(ctx);
  }
}

async function beginWarmupVote(ctx: Internal) {
  if (ctx.rules.warmups === false) {
    await beginRollChoice(ctx);
    return;
  }
  ctx.warmupVotes = {};
  setPhase(ctx, 'warmup_vote');
  await announce(ctx, 'Warmups? Type !si or !no (one per team).');
  await startTimer(ctx, ctx.rules.timers.warmupVoteSec, async () => {
    await abortIrcTimer(ctx);
    await beginRollChoice(ctx);
  });
}

async function beginRollChoice(ctx: Internal) {
  setPhase(ctx, 'roll_choice');
  ctx.rolls = {};
  if (ctx.rollTieAttempts === undefined) ctx.rollTieAttempts = 0;
  const a = ctx.opts.teams.red?.name ?? 'Red';
  const b = ctx.opts.teams.blue?.name ?? 'Blue';
  if (ctx.rules.rollOutcome === 'higher_seed_chooses') {
    const red = ctx.opts.teams.red?.seed;
    const blue = ctx.opts.teams.blue?.seed;
    if (red != null && blue != null && red !== blue) {
      const side: DraftSide = red < blue ? 'red' : 'blue';
      await announce(ctx, `${teamName(ctx, side)} has the higher seed and chooses.`);
      await settleFirstTurn(ctx, side);
      return;
    }
  }
  await announce(ctx, `Captains type !roll (${a} / ${b}).`);
  await startTimer(ctx, ctx.rules.timers.rollChoiceSec, async () => {
    if (ctx.rolls.red === undefined) ctx.rolls.red = 0;
    if (ctx.rolls.blue === undefined) ctx.rolls.blue = 0;
    await settleRolls(ctx);
  });
}

async function recordCaptainRoll(ctx: Internal, side: DraftSide, value: number) {
  if (ctx.phase !== 'roll_choice') return;
  if (ctx.rolls[side] !== undefined) return;
  ctx.rolls[side] = value;
  if (ctx.rolls.red !== undefined && ctx.rolls.blue !== undefined) {
    await abortIrcTimer(ctx);
    await settleRolls(ctx);
  }
}

async function settleRolls(ctx: Internal) {
  const red = ctx.rolls.red ?? 0;
  const blue = ctx.rolls.blue ?? 0;
  if (red === blue) {
    ctx.rollTieAttempts = (ctx.rollTieAttempts ?? 0) + 1;
    if (ctx.rollTieAttempts < MAX_ROLL_TIE_ATTEMPTS) {
      // Internal re-roll — do not announce the tied scores.
      ctx.rolls = {};
      await announce(ctx, 'Captains type !roll.');
      await startTimer(ctx, ctx.rules.timers.rollChoiceSec, async () => {
        if (ctx.rolls.red === undefined) ctx.rolls.red = 0;
        if (ctx.rolls.blue === undefined) ctx.rolls.blue = 0;
        await settleRolls(ctx);
      });
      return;
    }
    // Exhausted ties → stable red (still announce final only).
  }
  const winner: DraftSide = red === blue ? 'red' : red > blue ? 'red' : 'blue';
  ctx.rollTieAttempts = 0;
  await announce(ctx, `${teamName(ctx, 'red')} ${red} – ${blue} ${teamName(ctx, 'blue')}.`);
  await settleFirstTurn(ctx, winner);
}

/** What the side that won the roll (or has the higher seed) gets: its choice, or a fixed turn. */
async function settleFirstTurn(ctx: Internal, winner: DraftSide) {
  ctx.draft.rollWinner = winner;
  const hasProtect = (ctx.rules.protectsPerTeam ?? 0) > 0 || ctx.draft.script.some((row) => row.type === 'protect');
  const hasBan = (ctx.rules.bansPerTeam ?? 0) > 0 || ctx.draft.script.some((row) => row.type === 'ban' || row.type === 'player_ban');
  if (!hasProtect && !hasBan) {
    ctx.draft.choice = 'first_pick';
    ctx.draft.firstPickSide = winner;
    await beginDrafting(ctx);
    return;
  }

  const outcome = ctx.rules.rollOutcome ?? 'winner_chooses';
  const presetChoice =
    outcome === 'winner_first_pick' ? 'first_pick' as const
      : outcome === 'winner_first_ban' ? 'first_ban' as const
        : outcome === 'winner_first_protect_ban' && hasProtect ? 'first_protect_ban' as const
          : outcome === 'winner_first_protect_ban' && hasBan ? 'first_ban' as const
            : null;
  if (presetChoice) {
    applyChoice(ctx, presetChoice);
    const label = presetChoice === 'first_pick' ? 'picks first' : presetChoice === 'first_ban' ? 'bans first' : 'protects and bans first';
    await announce(ctx, `${teamName(ctx, winner)} ${label}.`);
    await beginDrafting(ctx);
    return;
  }

  const prompt = hasProtect
    ? 'first protect and ban, or first pick?'
    : hasBan
      ? 'first ban or first pick?'
      : 'you pick first.';
  await announce(ctx, `${teamName(ctx, winner)}, ${prompt}`);
  await startTimer(ctx, ctx.rules.timers.rollChoiceSec, async () => {
    ctx.draft.choice = hasProtect ? 'first_protect_ban' : 'first_ban';
    ctx.draft.firstPickSide = winner === 'red' ? 'blue' : 'red';
    await announce(ctx, 'Choice timeout — defaulting.');
    await beginDrafting(ctx);
  });
}

function applyChoice(ctx: Internal, choice: 'first_protect_ban' | 'first_ban' | 'first_pick') {
  const winner = ctx.draft.rollWinner ?? 'red';
  ctx.draft.choice = choice;
  if (choice === 'first_pick') ctx.draft.firstPickSide = winner;
  else ctx.draft.firstPickSide = winner === 'red' ? 'blue' : 'red';
}

async function beginDrafting(ctx: Internal) {
  await abortIrcTimer(ctx);
  ctx.draft.scriptIndex = 0;
  ctx.draft.actionsDoneInPhase = 0;
  setPhase(ctx, 'drafting');
  await promptDraftStep(ctx);
}

async function promptDraftStep(ctx: Internal) {
  const phase = ctx.draft.script[ctx.draft.scriptIndex];
  if (!phase) {
    await finishMatch(ctx, 'draft_complete');
    return;
  }
  if (phase.type === 'pick_play') {
    setPhase(ctx, 'drafting', 'pick');
    const side = sideOnTurn(ctx, phase);
    const slots = filterAvailableSlots(ctx.pool, ctx.draft, 'pick');
    const team = side === 'red'
      ? (ctx.opts.teams.red?.name ?? 'Red')
      : (ctx.opts.teams.blue?.name ?? 'Blue');
    const pickSec = ctx.rules.timers.draftActionSec;
    await announce(
      ctx,
      pickPromptLine(ctx.opts, ctx.draft.score, ctx.rules.bestOf, team, pickSec),
    );
    await announce(ctx, `slots: ${formatSlotList(slots)}`, { irc: false });
    await startTimer(ctx, pickSec, async () => {
      await announce(ctx, 'Pick timeout.');
    });
    return;
  }

  if (phase.countPerSide <= 0) {
    ctx.draft.scriptIndex += 1;
    await promptDraftStep(ctx);
    return;
  }
  if (phase.type === 'protect' && phase.blind) {
    ctx.draft.blind = { red: [], blue: [] };
    const maps = phase.countPerSide > 1 ? `${phase.countPerSide} protects, one per message` : 'protect';
    await announce(ctx, `Captains, send me your ${maps} in a private message: !protect <map>. They are shown together.`);
    await startTimer(ctx, ctx.rules.timers.draftActionSec, () => revealBlindProtects(ctx));
    return;
  }
  const side = sideOnTurn(ctx, phase);
  const context = phase.type;
  const slots = filterAvailableSlots(ctx.pool, ctx.draft, context, side);
  const team = side === 'red'
    ? (ctx.opts.teams.red?.name ?? 'Red')
    : (ctx.opts.teams.blue?.name ?? 'Blue');
  const banOrdinal = context === 'ban'
    ? ctx.draft.bans.filter((entry) => entry.side === side).length + 1
    : undefined;
  await announce(ctx, draftPromptLine(context, team, banOrdinal, phase.type === 'player_ban' ? phase.tier : undefined));
  await announce(ctx, `slots: ${formatSlotList(slots)}`, { irc: false });
  await startTimer(ctx, ctx.rules.timers.draftActionSec, async () => {
    await announce(ctx, `${phase.type} timeout.`);
  });
}

function sideOnTurn(ctx: Internal, phase: DraftScriptPhase): DraftSide {
  const firstPick = ctx.draft.firstPickSide ?? 'red';
  if (phase.type === 'pick_play') {
    return ctx.draft.picks.length % 2 === 0 ? firstPick : otherSide(firstPick);
  }
  // Whoever picks first leaves the first protect and ban to the rival.
  const first = ctx.draft.firstPickSide ? otherSide(ctx.draft.firstPickSide) : ctx.draft.rollWinner ?? 'red';
  return expandSideOrder(phase.order, phase.countPerSide, first)[ctx.draft.actionsDoneInPhase] ?? first;
}

function otherSide(side: DraftSide): DraftSide {
  return side === 'red' ? 'blue' : 'red';
}

/** Protect phase in progress in which the captains answer in private. */
function blindPhase(ctx: Internal) {
  const phase = ctx.phase === 'drafting' ? ctx.draft.script[ctx.draft.scriptIndex] : undefined;
  return phase?.type === 'protect' && phase.blind ? phase : undefined;
}

/** Keeps the last protects each side sent and shows them once both are complete. */
async function setBlindProtect(ctx: Internal, slotToken: string, side: DraftSide): Promise<string | undefined> {
  const phase = blindPhase(ctx);
  if (!phase) return undefined;
  const slot = filterAvailableSlots(ctx.pool, ctx.draft, 'protect')
    .find((row) => row.slot.toLowerCase() === slotToken.toLowerCase());
  if (!slot) return `You cannot protect ${slotToken.toUpperCase()}.`;
  const kept = [...ctx.draft.blind[side].filter((row) => row.slot !== slot.slot), slot].slice(-phase.countPerSide);
  ctx.draft.blind[side] = kept;
  const reply = `Saved: ${formatSlotList(kept)} (${kept.length}/${phase.countPerSide}).`;
  if (ctx.draft.blind.red.length >= phase.countPerSide && ctx.draft.blind.blue.length >= phase.countPerSide) {
    await revealBlindProtects(ctx);
  }
  return reply;
}

async function revealBlindProtects(ctx: Internal) {
  if (!blindPhase(ctx)) return;
  for (const side of ['red', 'blue'] as const) {
    for (const slot of ctx.draft.blind[side]) {
      ctx.draft.protects.push({ side, slot: slot.slot, beatmapId: slot.beatmapId, kind: 'protect' });
      ctx.draft.log.push('protect');
    }
  }
  const shown = (side: DraftSide) => `${teamName(ctx, side)}: ${formatSlotList(ctx.draft.blind[side])}`;
  await abortIrcTimer(ctx);
  await announce(ctx, `Protects — ${shown('red')} | ${shown('blue')}`);
  ctx.draft.scriptIndex += 1;
  ctx.draft.actionsDoneInPhase = 0;
  await promptDraftStep(ctx);
}

/** Private message to the referee account. Only blind protects use it. */
async function onDirectMessage(ctx: Internal, user: string, message: string) {
  if (ctx.closed || !blindPhase(ctx)) return;
  const side = sideForUser(ctx, user);
  if (!side || !isCaptain(ctx, side, user)) return;
  const parsed = parseRefereeChat(message);
  // `pick` is how a bare map name ("NM1") is read.
  if (parsed.kind !== 'protect' && parsed.kind !== 'pick') return;
  const reply = ctx.activeTimeout ? 'Wait for the timeout to end.' : await setBlindProtect(ctx, parsed.slot, side);
  if (reply) await ctx.irc.sendMessage(user, reply);
}

function canCallTimeout(ctx: Internal): boolean {
  if (ctx.activeTimeout) return false;
  if (ctx.mapInProgress) return false;
  return ctx.phase === 'drafting' || (ctx.phase === 'playing' && !ctx.mapInProgress);
}

async function grantTimeout(ctx: Internal, side: DraftSide, force = false) {
  if (!canCallTimeout(ctx)) {
    await announce(ctx, 'Timeouts are only available between maps.');
    return;
  }
  const max = ctx.rules.timeoutsPerTeam;
  const used = ctx.timeoutsUsed[side];
  if (!force && used >= max) {
    await announce(ctx, `${side} has no timeouts left (${used}/${max}).`);
    return;
  }
  const duration = ctx.rules.timers.timeoutSec;
  ctx.timeoutsUsed[side] = used + 1;
  const remaining = Math.max(0, max - ctx.timeoutsUsed[side]);
  const resumePhase = ctx.phase;
  ctx.activeTimeout = { side, resumePhase };
  await abortIrcTimer(ctx);
  ctx.emitter.emit('timeout', { side, remaining, durationSec: duration });
  await announce(ctx, `Timeout (${side}) — ${duration}s. Remaining: ${remaining}/${max}.`);
  await startTimer(ctx, duration, async () => {
    ctx.activeTimeout = undefined;
    await announce(ctx, 'Timeout ended.');
    if (resumePhase === 'playing' && ctx.currentSlot) {
      await beginReadyGate(ctx, { label: 'Timeout over — ready up.' });
      return;
    }
    if (resumePhase === 'drafting' || ctx.phase === 'drafting') {
      setPhase(ctx, 'drafting');
      await promptDraftStep(ctx);
    }
  });
}

async function undoLastDraftAction(ctx: Internal) {
  if (ctx.mapInProgress) {
    await announce(ctx, 'Cannot undo after the map has started.');
    return;
  }
  if (ctx.activeTimeout) {
    await announce(ctx, 'Finish the timeout before undoing.');
    return;
  }

  // Wrong pick: back out of the ready gate before the map starts.
  if (ctx.phase === 'playing' && ctx.draft.picks.length > 0) {
    const removed = ctx.draft.picks.pop()!;
    await abortIrcTimer(ctx);
    clearReadyPoll(ctx);
    ctx.currentSlot = undefined;
    setPhase(ctx, 'drafting');
    await announce(ctx, `Undid pick ${removed.slot} (${removed.side}).`);
    await promptDraftStep(ctx);
    return;
  }

  if (ctx.phase !== 'drafting') {
    await announce(ctx, 'Nothing to undo.');
    return;
  }

  const kind = ctx.draft.log.at(-1);
  // Once a map was played the bans stand.
  if (!kind || ctx.draft.picks.length > 0) {
    await announce(ctx, 'Nothing to undo.');
    return;
  }
  const inPhase = ctx.draft.actionsDoneInPhase > 0;
  if (!inPhase && ctx.draft.scriptIndex > 0) ctx.draft.scriptIndex -= 1;
  // Blind protects are taken back together: both captains send them again.
  const blind = blindPhase(ctx);
  const count = Math.max(1, blind ? ctx.draft.blind.red.length + ctx.draft.blind.blue.length : 1);
  const list = kind === 'protect' ? ctx.draft.protects : kind === 'ban' ? ctx.draft.bans : ctx.draft.playerBans;
  const removed = list.splice(-count);
  ctx.draft.log.splice(-count);
  const phase = ctx.draft.script[ctx.draft.scriptIndex];
  if (inPhase) ctx.draft.actionsDoneInPhase -= 1;
  else ctx.draft.actionsDoneInPhase = !blind && phase && phase.type !== 'pick_play' ? phase.countPerSide * 2 - 1 : 0;
  await abortIrcTimer(ctx);
  await announce(ctx, `Undid ${kind.replace('_', ' ')} ${removed.map((row) => `${row.slot} (${row.side})`).join(', ')}.`);
  await promptDraftStep(ctx);
}

async function applyDraftAction(
  ctx: Internal,
  action: 'protect' | 'ban' | 'pick',
  slotToken: string,
  side: DraftSide,
) {
  if (ctx.activeTimeout) {
    await announce(ctx, 'Draft paused during timeout.');
    return;
  }
  const current = ctx.draft.script[ctx.draft.scriptIndex];
  const kind = action === 'ban' && current?.type === 'player_ban' ? 'player_ban' : action;
  if (kind === 'protect' && blindPhase(ctx)) {
    // Only staff gets here: captains send theirs in private.
    const reply = await setBlindProtect(ctx, slotToken, side);
    if (reply) ctx.emitter.emit('announce', { message: `${teamName(ctx, side)}: ${reply}` });
    return;
  }
  const found = ctx.pool.find((row) => row.slot.toLowerCase() === slotToken.toLowerCase());
  if (!found) {
    await announce(ctx, `Unknown slot: ${slotToken}`);
    return;
  }
  const available = filterAvailableSlots(ctx.pool, ctx.draft, kind, side);
  if (!available.some((row) => row.slot === found.slot)) {
    await announce(ctx, `Slot not available: ${found.slot}`);
    return;
  }
  if (kind === 'ban' || kind === 'pick') {
    const max = kind === 'ban'
      ? ctx.rules.maxSameModBanStreak
      : ctx.rules.maxSameModPickStreak;
    const prior = kind === 'ban' ? ctx.draft.bans : ctx.draft.picks;
    if (wouldExceedSameModStreak(prior, found.slot, max)) {
      await announce(ctx, `Same-mod ${kind} limit reached for ${found.slot.replace(/[0-9]+$/i, '')}.`);
      return;
    }
  }

  const entry: DraftEntry = {
    side,
    slot: found.slot,
    beatmapId: found.beatmapId,
    kind,
  };
  if (kind === 'protect') ctx.draft.protects.push(entry);
  if (kind === 'ban') ctx.draft.bans.push(entry);
  if (kind === 'player_ban') ctx.draft.playerBans.push(entry);
  if (kind === 'pick') ctx.draft.picks.push(entry);
  else ctx.draft.log.push(kind);

  await abortIrcTimer(ctx);
  await announce(ctx, kind === 'player_ban' && current?.type === 'player_ban'
    ? `${found.slot}: closed to the ${current.tier} of ${teamName(ctx, side === 'red' ? 'blue' : 'red')}`
    : `${kind} ${found.slot} (${side})`);

  if (kind === 'pick') {
    setPhase(ctx, 'playing', found.slot);
    resetAbortsForNewMap(ctx);
    await setLobbyMap(ctx, found);
    await announce(ctx, `Map ${found.slot}${found.freemod ? ' (FM)' : found.mods.length ? ` (${found.mods.join(' ')})` : ''}.`);
    await beginReadyGate(ctx);
    return;
  }

  const phase = ctx.draft.script[ctx.draft.scriptIndex];
  ctx.draft.actionsDoneInPhase += 1;
  if (phase && phase.type !== 'pick_play') {
    const needed = phase.countPerSide * 2;
    if (ctx.draft.actionsDoneInPhase >= needed) {
      ctx.draft.scriptIndex += 1;
      ctx.draft.actionsDoneInPhase = 0;
    }
  }
  await promptDraftStep(ctx);
}

async function onMapFinished(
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
async function awaitScores(ctx: Internal, scores: MapScoreLine[]) {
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

async function applyMapScores(ctx: Internal, scores: MapScoreLine[]) {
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
    const score = forcedZero
      ? 0
      : (slot?.freemod || mods.length)
        ? applyModMultipliers(rawScore, mods, multipliers)
        : rawScore;
    return {
      osuId: row.osuId,
      username: row.username,
      team: row.team,
      mods,
      rawScore,
      score,
      disconnected: forcedZero || undefined,
    };
  });

  let red = 0;
  let blue = 0;
  for (const row of adjusted) {
    const side = (row.team === 'blue' || row.team === '2')
      ? 'blue'
      : (row.team === 'red' || row.team === '1')
        ? 'red'
        : sideForUser(ctx, row.osuId, row.osuId);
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
async function replayMap(ctx: Internal, reason: string) {
  await announce(ctx, `${reason}: the map is played again.`);
  resetAbortsForNewMap(ctx);
  await beginReadyGate(ctx);
}

function rosterSubs(ctx: Internal, team?: string): string[] {
  const side = team === 'blue' ? 'blue' : team === 'red' ? 'red' : undefined;
  const roster = side === 'blue'
    ? ctx.opts.teams.blue?.players ?? []
    : side === 'red'
      ? ctx.opts.teams.red?.players ?? []
      : [...(ctx.opts.teams.red?.players ?? []), ...(ctx.opts.teams.blue?.players ?? [])];
  return roster.map((p) => p.osuId);
}

async function promptNextQualReplay(ctx: Internal) {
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

function playerLabel(ctx: Internal, osuId: string): string {
  for (const team of [ctx.opts.teams.red, ctx.opts.teams.blue]) {
    const hit = team?.players.find((p) => p.osuId === osuId);
    if (hit) return hit.username ?? osuId;
  }
  return osuId;
}

function canAnswerReplay(ctx: Internal, item: QualReplayItem, user?: string, osuId?: string): boolean {
  const needle = nameKey(osuId ?? user ?? '');
  if (!needle) return false;
  if (nameKey(item.forOsuId) === needle) return true;
  const side = item.team ?? sideForUser(ctx, user, osuId);
  if (!side) return false;
  const team = side === 'red' ? ctx.opts.teams.red : ctx.opts.teams.blue;
  return Boolean(team?.players.some((player) => isPlayer(player, needle)));
}

async function acceptQualReplay(ctx: Internal, item: QualReplayItem) {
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

async function declineQualReplay(ctx: Internal, item: QualReplayItem) {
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

async function playTiebreaker(ctx: Internal) {
  const tb = ctx.pool.find((row) => row.tiebreaker) ?? filterAvailableSlots(ctx.pool, ctx.draft, 'pick')[0];
  if (!tb) {
    await finishMatch(ctx, 'no_tb_map');
    return;
  }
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
  await announce(ctx, `TB: ${tb.slot}${tb.freemod ? ' (FM)' : tb.mods.length ? ` (${tb.mods.join(' ')})` : ''}`);
  await beginReadyGate(ctx);
}

async function beginPlayAll(ctx: Internal) {
  setPhase(ctx, 'playing_all');
  ctx.draft.scriptIndex = 0;
  await advancePlayAll(ctx);
}

async function advancePlayAll(ctx: Internal) {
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
  setPhase(ctx, 'playing_all', next.slot);
  resetAbortsForNewMap(ctx);
  await setLobbyMap(ctx, next);
  const modSuffix = next.freemod ? ' FM' : next.mods.length ? ` ${next.mods.join(' ')}` : '';
  const runSuffix = runs > 1 ? ` (run ${run}/${runs})` : '';
  await announce(ctx, `${next.slot}${modSuffix}${runSuffix}`);
  await beginReadyGate(ctx);
}

async function finishForfeit(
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

async function finishMatch(ctx: Internal, reason: string) {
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

  const winner: DraftSide | undefined = ctx.draft.score.red === ctx.draft.score.blue
    ? undefined
    : ctx.draft.score.red > ctx.draft.score.blue ? 'red' : 'blue';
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

async function safeClose(ctx: Internal, opts?: { closeMp?: boolean }) {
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

/** Both sides accepted to play short-handed: the rules of tiers and mods still hold. */
async function startShortHanded(ctx: Internal) {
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

async function handleStartGate(ctx: Internal, override = false) {
  // Before a map is chosen, or while one is on, there is nothing to start.
  if (!ctx.channel || ctx.mapInProgress || ctx.awaitingScoreApply || !isMapPhase(ctx)) return;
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

export function createMatchReferee(
  irc: BanchoIrcClient,
  rawOptions: CreateMatchRefereeOptions,
  deps?: { capacity?: LobbyCapacityGate },
): MatchReferee {
  const opts = createMatchRefereeOptionsSchema.parse(rawOptions);
  const rules = opts.rules;
  const script = resolveDraftScript(rules);
  const emitter = new RefereeEmitter();
  const gate = deps?.capacity ?? createLobbyCapacityGate(4);
  const id = randomUUID();

  const ctx: Internal = {
    irc,
    opts,
    rules,
    gate,
    emitter,
    id,
    phase: 'setup',
    draft: {
      script,
      scriptIndex: 0,
      actionsDoneInPhase: 0,
      protects: [],
      bans: [],
      playerBans: [],
      picks: [],
      log: [],
      blind: { red: [], blue: [] },
      score: { red: 0, blue: 0 },
      mapsPlayed: 0,
    },
    pool: opts.mappool.slots,
    mapInProgress: false,
    abortsThisMap: 0,
    abortPending: false,
    seenIds: new Map(),
    leftDuringMap: new Set(),
    awaitingScoreApply: false,
    rolls: {},
    rollTieAttempts: 0,
    qualReplayQueue: [],
    warmupVotes: {},
    pendingContinue: new Set(),
    continueAcks: new Set(),
    timeoutsUsed: { red: 0, blue: 0 },
    checkingReady: false,
    replayAccepted: false,
    closed: false,
  };
  /** The socket is shared by every match of the account and outlives this one. */
  const isOurs = (channel: string) => !ctx.closed && ctx.channel === channel;

  irc.onChat(async ({ channel, user, message }) => {
    if (!isOurs(channel)) {
      if (!channel.startsWith('#')) await guard(ctx, 'direct_message', () => onDirectMessage(ctx, user, message));
      return;
    }
    emitter.emit('chat', { channel, user, message });
    // Individual ready or BanchoBot "All players are ready" → !mp settings + rules, then start (abort countdown).
    if (/changed to\s+Ready\b/i.test(message) || isAllPlayersReadyMessage(message)) {
      void tryStartIfReady(ctx);
    }
    await guard(ctx, 'chat', () => dispatchInternal(ctx, { type: 'chat', user, message }));
  });

  irc.onMatchFinished(async ({ channel, scores }) => {
    if (!isOurs(channel)) return;
    await guard(ctx, 'map_finished', () => onMapFinished(ctx, scores));
  });

  irc.onMatchAborted(async ({ channel }) => {
    if (!isOurs(channel)) return;
    const reason = ctx.abortPending
      ? (ctx.lastAbortReason ?? 'bot_or_referee_abort')
      : 'referee_abort';
    await guard(ctx, 'abort', () => onMatchAborted(ctx, { reason, byBot: ctx.abortPending }));
  });

  irc.onPlayerJoined(async ({ channel }) => {
    if (!isOurs(channel)) return;
    await guard(ctx, 'player_joined', () => maybeAdvanceOnJoin(ctx));
  });

  irc.onPlayerLeft(async ({ channel, username, osuId }) => {
    if (!isOurs(channel)) return;
    await guard(ctx, 'player_left', () => onPlayerLeftDuringMap(ctx, username ?? osuId));
  });

  return {
    id,
    on: emitter.on.bind(emitter),
    getState: () => snapshot(ctx),
    getSnapshot: () => fsmSnapshot(ctx),
    async start() {
      await waitForCapacity(gate, id);
      if (opts.resume) {
        ctx.channel = opts.resume.channel.startsWith('#')
          ? opts.resume.channel
          : `#mp_${opts.resume.mpId}`;
        ctx.mpId = opts.resume.mpId;
        ctx.url = opts.resume.url ?? `https://osu.ppy.sh/mp/${opts.resume.mpId}`;
        await irc.joinChannel(ctx.channel);
        const snap = opts.resume.snapshot;
        restoreSnapshot(ctx, snap);
        emitter.emit('lobby_created', {
          mpId: ctx.mpId,
          channel: ctx.channel,
          url: ctx.url,
          lobbyName: opts.lobbyName,
        });
        const phase = (snap?.phase as RefereePhase | undefined) ?? 'joining';
        setPhase(ctx, phase, 'resumed');
        await announce(ctx, `Resumed ${ctx.url}`);
        await continuePhase(ctx, phase, snap);
        return;
      }

      setPhase(ctx, 'setup');
      const created = await irc.createMultiLobby(opts.lobbyName);
      ctx.channel = created.channel;
      ctx.mpId = created.mpId;
      ctx.url = created.url;
      emitter.emit('lobby_created', {
        mpId: created.mpId,
        channel: created.channel,
        url: created.url,
        lobbyName: opts.lobbyName,
      });

      const size = Math.min(16, rules.playersPerSide * 2 + rules.mp.extraSlots);
      await irc.setSize(created.channel, size);
      const teamMode = isQualFormat(rules)
        ? teamModeCode(String(rules.mp.teamMode || 'HeadToHead'))
        : teamModeCode(String(rules.mp.teamMode || 'TeamVS'));
      // Qual default HeadToHead when edition left TeamVS accidentally
      const resolvedTeam = isQualFormat(rules) && teamMode === 2
        ? 0
        : teamMode;
      const winCond = winConditionCode(String(rules.mp.winCondition || 'Score'));
      await irc.mpSet(created.channel, `${resolvedTeam} ${winCond}`);
      await announce(ctx, created.url);
      await beginJoin(ctx);
    },
    async close() {
      await safeClose(ctx);
    },
    async detach() {
      await safeClose(ctx, { closeMp: false });
    },
    async dispatch(action) {
      await dispatchInternal(ctx, action);
    },
  };
}

/** Puts back what the previous worker had saved. */
function restoreSnapshot(ctx: Internal, snap?: AutorefSnapshot) {
  if (!snap) return;
  if (snap.draft) Object.assign(ctx.draft, snap.draft);
  if (snap.score) ctx.draft.score = { ...snap.score };
  if (snap.mapsPlayed != null) ctx.draft.mapsPlayed = snap.mapsPlayed;
  if (snap.timeoutsUsed) ctx.timeoutsUsed = { ...snap.timeoutsUsed };
  ctx.abortsThisMap = snap.abortsThisMap ?? 0;
  ctx.currentSlot = ctx.pool.find((row) => row.slot === snap.currentSlot);
  ctx.qualReplayQueue = [
    // The question to the player was open: ask it again.
    ...(snap.currentReplay ? [snap.currentReplay] : []),
    ...(snap.qualReplayQueue ?? []),
  ] as QualReplayItem[];
}

/** Goes on from the phase in which the previous worker stopped. */
async function continuePhase(ctx: Internal, phase: RefereePhase, snap?: AutorefSnapshot) {
  if (ctx.currentSlot && isMapPhase(ctx)) {
    if (snap?.awaitingScoreApply) {
      await awaitScores(ctx, []);
      return;
    }
    // If the map is still on, its end is read as usual; if not, the teams ready up again.
    if (!snap?.mapInProgress) await setLobbyMap(ctx, ctx.currentSlot);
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

async function askOptionalTiebreaker(ctx: Internal) {
  setPhase(ctx, 'tb_optional');
  await announce(ctx, 'Optional TB? Type !tb or !tb no.');
  await startTimer(ctx, ctx.rules.timers.rollChoiceSec, async () => {
    await finishMatch(ctx, 'first_to_no_tb');
  });
}

async function dispatchInternal(ctx: Internal, action: RefereeDispatch) {
  if (ctx.closed) return;

  if (action.type === 'score.apply') {
    await applyMapScores(ctx, action.scores);
    return;
  }
  if (action.type === 'referee_override_start') {
    await handleStartGate(ctx, true);
    return;
  }
  if (action.type === 'start') {
    await handleStartGate(ctx, false);
    return;
  }
  if (action.type === 'continue') {
    for (const side of ctx.pendingContinue) ctx.continueAcks.add(side);
    await startShortHanded(ctx);
    return;
  }
  if (action.type === 'roll.choice') {
    applyChoice(ctx, action.choice);
    await beginDrafting(ctx);
    return;
  }
  if (action.type === 'roll') {
    const side = action.side ?? sideForUser(ctx, undefined, action.osuId);
    if (side) await recordCaptainRoll(ctx, side, action.value);
    return;
  }
  if (action.type === 'draft.protect' || action.type === 'draft.ban' || action.type === 'draft.pick') {
    const kind = action.type === 'draft.protect' ? 'protect' : action.type === 'draft.ban' ? 'ban' : 'pick';
    const side = action.side ?? ctx.draft.rollWinner ?? 'red';
    await applyDraftAction(ctx, kind, action.slot, side);
    return;
  }
  if (action.type === 'draft.undo') {
    await undoLastDraftAction(ctx);
    return;
  }
  if (action.type === 'timeout.grant') {
    const side = action.side ?? 'red';
    await grantTimeout(ctx, side, true);
    return;
  }
  if (action.type === 'warmup.yes' || action.type === 'warmup.no') {
    const side = action.side ?? 'red';
    ctx.warmupVotes[side] = action.type === 'warmup.yes';
    await maybeFinishWarmupVote(ctx);
    return;
  }
  if (action.type === 'warmup.done') {
    await endWarmups(ctx);
    return;
  }
  if (action.type === 'tb.yes') {
    if (ctx.phase === 'tb_optional') {
      await abortIrcTimer(ctx);
      await playTiebreaker(ctx);
    }
    return;
  }
  if (action.type === 'tb.no') {
    if (ctx.phase === 'tb_optional') {
      await abortIrcTimer(ctx);
      await finishMatch(ctx, 'first_to_no_tb');
    }
    return;
  }
  if (action.type === 'replay.yes' || action.type === 'replay.no') {
    const item = ctx.currentReplay;
    if (!item || ctx.phase !== 'qual_replay') return;
    if (action.type === 'replay.yes') await acceptQualReplay(ctx, item);
    else await declineQualReplay(ctx, item);
    return;
  }

  if (action.type !== 'chat') return;
  const parsed = parseRefereeChat(action.message);
  const side = sideForUser(ctx, action.user, action.osuId);

  // Anyone can write "X rolled 100 points": only BanchoBot's line is a roll.
  if (parsed.kind === 'bancho_roll') {
    if (nameKey(action.user) !== 'banchobot') return;
    const rollSide = sideForUser(ctx, parsed.user, parsed.user);
    if (rollSide) await recordCaptainRoll(ctx, rollSide, parsed.value);
    return;
  }
  if (parsed.kind === 'roll' && side && isCaptain(ctx, side, action.user, action.osuId)) {
    // Player typed !roll — BanchoBot will echo the result; no-op until bancho_roll
    return;
  }

  // Lag abort vote takes priority over other !yes/!no uses while a map is running.
  if (ctx.pendingLagAbort && ctx.mapInProgress && side) {
    if (parsed.kind === 'abort' || parsed.kind === 'si') {
      await ackLagAbortSide(ctx, side, action.user);
      return;
    }
    if (parsed.kind === 'no') {
      await declineLagAbort(ctx, side);
      return;
    }
  }
  if (parsed.kind === 'abort' && side) {
    await handleLagAbortCommand(ctx, side, action.user);
    return;
  }
  if (parsed.kind === 'timeout' && side) {
    if (!isCaptain(ctx, side, action.user, action.osuId)) {
      await announce(ctx, 'Only captains may call a timeout.');
      return;
    }
    await grantTimeout(ctx, side);
    return;
  }
  if (parsed.kind === 'undo' && side) {
    if (!isCaptain(ctx, side, action.user, action.osuId)) {
      await announce(ctx, 'Only captains may undo.');
      return;
    }
    await undoLastDraftAction(ctx);
    return;
  }

  if (parsed.kind === 'start') {
    await handleStartGate(ctx, false);
    return;
  }
  if (parsed.kind === 'continue' && side) {
    if (!ctx.pendingContinue.has(side)) {
      await announce(ctx, `${side} does not need to confirm.`);
      return;
    }
    ctx.continueAcks.add(side);
    const remaining = [...ctx.pendingContinue].filter((row) => !ctx.continueAcks.has(row));
    if (remaining.length) {
      await announce(ctx, `${side} confirmed. Waiting: ${remaining.join(', ')}.`);
      return;
    }
    await startShortHanded(ctx);
    return;
  }

  if (ctx.phase === 'warmups' && parsed.kind === 'si') {
    await endWarmups(ctx);
    return;
  }

  if (ctx.phase === 'qual_replay' && ctx.currentReplay && (parsed.kind === 'si' || parsed.kind === 'no')) {
    if (!canAnswerReplay(ctx, ctx.currentReplay, action.user, action.osuId)) {
      await announce(ctx, 'Only the player or their team may answer the replay.');
      return;
    }
    if (parsed.kind === 'si') await acceptQualReplay(ctx, ctx.currentReplay);
    else await declineQualReplay(ctx, ctx.currentReplay);
    return;
  }

  if (ctx.phase === 'tb_optional' && (parsed.kind === 'tb_yes' || parsed.kind === 'si')) {
    await abortIrcTimer(ctx);
    await playTiebreaker(ctx);
    return;
  }
  if (ctx.phase === 'tb_optional' && (parsed.kind === 'tb_no' || parsed.kind === 'no')) {
    await abortIrcTimer(ctx);
    await finishMatch(ctx, 'first_to_no_tb');
    return;
  }

  if (ctx.phase === 'warmup_vote' && (parsed.kind === 'si' || parsed.kind === 'no') && side) {
    ctx.warmupVotes[side] = parsed.kind === 'si';
    await maybeFinishWarmupVote(ctx);
    return;
  }

  if (ctx.phase === 'roll_choice' && parsed.kind === 'choice' && side && side === ctx.draft.rollWinner) {
    applyChoice(ctx, parsed.choice);
    await beginDrafting(ctx);
    return;
  }

  if (ctx.phase === 'drafting' && (parsed.kind === 'protect' || parsed.kind === 'ban' || parsed.kind === 'pick') && side) {
    if (!isCaptain(ctx, side, action.user, action.osuId)) {
      await announce(ctx, 'Only captains may draft.');
      return;
    }
    const slot = parsed.slot;
    if (!slot) return;
    const phase = ctx.draft.script[ctx.draft.scriptIndex];
    if (blindPhase(ctx)) {
      await announce(ctx, 'Send me your protect in a private message.');
      return;
    }
    const turn = phase && sideOnTurn(ctx, phase);
    if (turn && side !== turn) {
      await announce(ctx, `It is the turn of ${teamName(ctx, turn)}.`);
      return;
    }
    const phaseKind: 'protect' | 'ban' | 'pick' = phase?.type === 'pick_play'
      ? 'pick'
      : phase?.type === 'protect'
        ? 'protect'
        : 'ban';
    // A bare map name is whatever the phase asks for; a named command has to match it.
    if (parsed.kind !== 'pick' && parsed.kind !== phaseKind) {
      await announce(ctx, `Not now: it is time to ${phaseKind}.`);
      return;
    }
    await applyDraftAction(ctx, phaseKind, slot, side);
  }
}

async function maybeFinishWarmupVote(ctx: Internal) {
  const red = ctx.warmupVotes.red;
  const blue = ctx.warmupVotes.blue;
  if (red === undefined || blue === undefined) return;
  await abortIrcTimer(ctx);
  if (!red && !blue) {
    await beginRollChoice(ctx);
    return;
  }
  await beginWarmups(ctx);
}

function captainHostTarget(ctx: Internal, side: DraftSide): string | undefined {
  const capId = side === 'red' ? ctx.opts.captains?.redOsuId : ctx.opts.captains?.blueOsuId;
  const team = side === 'red' ? ctx.opts.teams.red : ctx.opts.teams.blue;
  return capId
    ?? team?.players.find((p) => p.isCaptain)?.username
    ?? team?.players[0]?.username
    ?? team?.players[0]?.osuId;
}

async function beginWarmups(ctx: Internal) {
  setPhase(ctx, 'warmups');
  const warmupMap = ctx.pool.find((row) => !row.tiebreaker) ?? ctx.pool[0];
  if (!warmupMap || !ctx.channel) {
    await beginRollChoice(ctx);
    return;
  }
  await setLobbyMap(ctx, warmupMap);
  // One host at a time: red turn if they voted yes, else blue, else done.
  if (ctx.warmupVotes.red) {
    await startWarmupTurn(ctx, 'red');
    return;
  }
  if (ctx.warmupVotes.blue) {
    await startWarmupTurn(ctx, 'blue');
    return;
  }
  await beginRollChoice(ctx);
}

async function startWarmupTurn(ctx: Internal, side: DraftSide) {
  ctx.warmupTurn = side;
  if (ctx.channel) {
    try {
      await ctx.irc.mpClearHost(ctx.channel);
    } catch {
      // ignore
    }
  }
  const host = captainHostTarget(ctx, side);
  if (host && ctx.channel) {
    await ctx.irc.mpHost(ctx.channel, host);
    await announce(ctx, `Warmup (${side}): ${host} hosts. Type !yes when done.`);
  } else {
    await announce(ctx, `Warmup (${side}). Type !yes when done.`);
  }
  await startTimer(ctx, ctx.rules.timers.warmupPickSec, async () => {
    await advanceWarmupTurn(ctx);
  });
}

async function advanceWarmupTurn(ctx: Internal) {
  if (ctx.phase !== 'warmups') return;
  await abortIrcTimer(ctx);
  if (ctx.channel) {
    try {
      await ctx.irc.mpClearHost(ctx.channel);
    } catch {
      // ignore
    }
  }
  const current = ctx.warmupTurn;
  if (current === 'red' && ctx.warmupVotes.blue) {
    await startWarmupTurn(ctx, 'blue');
    return;
  }
  ctx.warmupTurn = undefined;
  await announce(ctx, 'Warmups done.');
  await beginRollChoice(ctx);
}

async function endWarmups(ctx: Internal) {
  await advanceWarmupTurn(ctx);
}
