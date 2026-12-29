import { randomUUID } from 'node:crypto';
import { RefereeEmitter } from '../events.js';
import { resolveDraftScript } from '../draft/presets.js';
import { type MappoolSlot } from '../draft/types.js';
import { isAllPlayersReadyMessage } from '../irc/parse-all-ready.js';
import { teamModeCode, winConditionCode } from '../irc/mp-modes.js';
import type { BanchoIrcClient } from '../irc/types.js';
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
  type RefereeDispatch,
  type RefereePhase,
  type RefereeStateSnapshot,
} from './types.js';
import {
  type Internal,
  isQualFormat,
  setLobbyMap,
  announce,
  snapshot,
  fsmSnapshot,
  abortIrcTimer,
  guard,
  setPhase,
} from './state.js';
import { nameKey, teamName, sideForUser, isCaptain } from './players.js';
import { isMapPhase, tryStartIfReady, beginReadyGate, startShortHanded, handleStartGate } from './start-gate.js';
import {
  handleLagAbortCommand,
  ackLagAbortSide,
  declineLagAbort,
  onMatchAborted,
  onPlayerLeftDuringMap,
} from './aborts.js';
import {
  beginJoin,
  maybeAdvanceOnJoin,
  beginWarmupVote,
  beginRollChoice,
  recordCaptainRoll,
  settleFirstTurn,
  applyChoice,
  maybeFinishWarmupVote,
  endWarmups,
} from './opening.js';
import {
  beginDrafting,
  promptDraftStep,
  sideOnTurn,
  blindPhase,
  setBlindProtect,
  grantTimeout,
  undoLastDraftAction,
  applyDraftAction,
} from './drafting.js';
import {
  onMapFinished,
  awaitScores,
  applyMapScores,
  promptNextQualReplay,
  canAnswerReplay,
  acceptQualReplay,
  declineQualReplay,
  playTiebreaker,
  advancePlayAll,
  finishMatch,
  safeClose,
  askOptionalTiebreaker,
} from './scoring.js';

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
  ctx.replayAccepted = snap.replayAccepted ?? false;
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
    // Still being played: its end is read as usual, and nothing restarts it meanwhile.
    if (snap?.mapInProgress) {
      ctx.mapInProgress = true;
      ctx.mapStartedAt = Date.now();
      await announce(ctx, 'Referee back. Waiting for the map to finish. If it already ended: staff, abort and start again.');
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
    // Only the captain rolls for the side, and a roll above 100 had a custom maximum.
    if (rollSide && isCaptain(ctx, rollSide, parsed.user, parsed.user) && parsed.value <= 100) {
      await recordCaptainRoll(ctx, rollSide, parsed.value);
    }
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

  if (ctx.phase === 'warmups' && parsed.kind === 'si' && side) {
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

  // The optional tiebreaker is the captains' call; staff have their own actions.
  const captain = side !== undefined && side !== null && isCaptain(ctx, side, action.user, action.osuId);
  if (ctx.phase === 'tb_optional' && captain && (parsed.kind === 'tb_yes' || parsed.kind === 'si')) {
    await abortIrcTimer(ctx);
    await playTiebreaker(ctx);
    return;
  }
  if (ctx.phase === 'tb_optional' && captain && (parsed.kind === 'tb_no' || parsed.kind === 'no')) {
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
