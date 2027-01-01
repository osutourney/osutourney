import { RefereeEmitter } from '../events.js';
import { draftSnapshotSchema, type DraftRuntime, type DraftSide, type MappoolSlot } from '../draft/types.js';
import type { BanchoIrcClient } from '../irc/types.js';
import { type LobbyCapacityGate } from './capacity.js';
import {
  type CreateMatchRefereeOptions,
  type MapScoreLine, type MapGame,
  type MatchRules,
  type RefereePhase,
  type RefereeStateSnapshot,
} from './types.js';
import type { QualReplayItem } from './match-referee.js';

/** Shared state of a running match and how it is announced and timed. */

export type Internal = {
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
  /** Stopped by `!panic`: the bot stays in the room and does nothing. */
  held: boolean;
  heldBy?: string;
  /** What happened to the map while stopped, applied when the bot takes over again. */
  heldFinish?: MapScoreLine[];
  heldScores?: MapScoreLine[];
  heldGame?: MapGame;
  /** Maps the staff counted with `!score` while stopped. */
  heldMaps: number;
};

/** Longer than the retries of the host against the osu! API. */
export const SCORE_TIMEOUT_MS = 45_000;

export function isQualFormat(rules: MatchRules): boolean {
  return rules.format === 'qualifier' || rules.format === 'play_all';
}

export function modsCommandForSlot(slot: MappoolSlot): string[] {
  if (slot.freemod) return ['Freemod'];
  return slot.mods.filter((mod) => {
    const key = mod.replace(/^\+/, '').trim().toUpperCase();
    return key !== 'FM' && key !== 'FREEMOD';
  });
}

export async function setLobbyMap(ctx: Internal, slot: MappoolSlot) {
  ctx.currentSlot = slot;
  await ctx.irc.setMap(ctx.channel!, slot.beatmapId, modsCommandForSlot(slot), slot.mode);
}

export function statusLine(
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
export function draftPromptLine(
  opts: CreateMatchRefereeOptions,
  score: { red: number; blue: number },
  bestOf: number,
  kind: 'protect' | 'ban' | 'player_ban',
  team: string,
  banOrdinal?: number,
  tier?: string,
): string {
  return statusLine(opts, score, bestOf, `${team} ${draftAction(kind, banOrdinal, tier)}`);
}

function banOrdinalWord(banOrdinal: number | undefined): string {
  if (banOrdinal == null || banOrdinal <= 1) return 'first';
  return banOrdinal === 2 ? 'second' : 'next';
}

function draftAction(kind: 'protect' | 'ban' | 'player_ban', banOrdinal?: number, tier?: string): string {
  if (kind === 'player_ban') return `choose a map that the rival ${tier} cannot play (!ban <map>)`;
  if (kind === 'protect') return 'you may protect a map (this means it cannot be banned later)';
  return `your ${banOrdinalWord(banOrdinal)} ban please`;
}

/** Mods a slot is played with, as they are written in chat. */
export function modNames(map: Pick<MappoolSlot, 'freemod' | 'mods'>): string[] {
  return map.freemod ? ['FM'] : map.mods;
}

/** ` (HD HR)` after a slot name, or nothing for a no-mod slot. */
export function modTag(map: Pick<MappoolSlot, 'freemod' | 'mods'>): string {
  const mods = modNames(map);
  return mods.length ? ` (${mods.join(' ')})` : '';
}

export function pickPromptLine(
  opts: CreateMatchRefereeOptions,
  score: { red: number; blue: number },
  bestOf: number,
  team: string,
  pickSeconds: number,
) {
  return statusLine(opts, score, bestOf, `${team} you have ${pickSeconds} seconds to pick a map`);
}

/** Domain announce always; IRC only when `irc` is true (default). */
export async function announce(ctx: Internal, message: string, opts?: { irc?: boolean }) {
  ctx.emitter.emit('announce', { message });
  if (opts?.irc === false) return;
  if (ctx.channel) await ctx.irc.sendMessage(ctx.channel, message);
}

export function snapshot(ctx: Internal): RefereeStateSnapshot {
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

export function fsmSnapshot(ctx: Internal): Record<string, unknown> {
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
    replayAccepted: ctx.replayAccepted,
    abortsThisMap: ctx.abortsThisMap,
    timeoutsUsed: { ...ctx.timeoutsUsed },
    currentReplay: ctx.currentReplay ?? null,
    held: ctx.held,
    heldBy: ctx.heldBy ?? null,
    updatedAt: new Date().toISOString(),
  };
}

export function emitState(ctx: Internal, detail?: string) {
  const state = snapshot(ctx);
  if (detail) state.detail = detail;
  ctx.emitter.emit('state', state);
}

export function clearReadyPoll(ctx: Internal) {
  if (ctx.readyPoll) {
    clearInterval(ctx.readyPoll);
    ctx.readyPoll = undefined;
  }
}

export function clearTimer(ctx: Internal) {
  if (ctx.timer) {
    clearTimeout(ctx.timer);
    ctx.timer = undefined;
  }
}

export async function abortIrcTimer(ctx: Internal) {
  clearReadyPoll(ctx);
  if (ctx.channel) await ctx.irc.mpAbortTimer(ctx.channel);
  clearTimer(ctx);
}

export function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function startTimer(ctx: Internal, seconds: number, onExpire: () => void | Promise<void>) {
  await abortIrcTimer(ctx);
  // A step that was running when the referee closed or detached must not wake it up again.
  if (ctx.closed || ctx.held) return;
  if (ctx.channel) await ctx.irc.mpTimer(ctx.channel, seconds);
  clearTimer(ctx);
  ctx.timer = setTimeout(() => {
    guard(ctx, 'timer', async () => { await onExpire(); });
  }, seconds * 1000);
}

/** Runs a step nobody awaits: an IRC error is reported instead of taking the process down. */
export function guard(ctx: Internal, step: string, run: () => Promise<void>): Promise<void> {
  if (ctx.closed) return Promise.resolve();
  return run().catch((cause) => {
    ctx.emitter.emit('error', { message: `${step}_failed`, cause });
  });
}

export function setPhase(ctx: Internal, phase: RefereePhase, detail?: string) {
  ctx.phase = phase;
  ctx.emitter.emit('phase', { phase, detail });
  emitState(ctx, detail);
}
