import { type DraftSide } from '../draft/types.js';
import { type Internal, setPhase, announce, startTimer, abortIrcTimer, setLobbyMap } from './state.js';
import { allInvites, sideForUser, teamName } from './players.js';
import { finishForfeit, beginPlayAll } from './scoring.js';
import { beginDrafting } from './drafting.js';

/** From joining the lobby to the first turn: join, rolls, warmups. */

export const MAX_ROLL_TIE_ATTEMPTS = 5;

const PRESET_LABELS = {
  first_pick: 'picks first',
  first_ban: 'bans first',
  first_protect_ban: 'protects and bans first',
} as const;

/** The turn the rules give the roll winner, or null when it chooses. */
function presetRollChoice(outcome: string, hasProtect: boolean, hasBan: boolean): keyof typeof PRESET_LABELS | null {
  if (outcome === 'winner_first_pick') return 'first_pick';
  if (outcome === 'winner_first_ban') return 'first_ban';
  if (outcome !== 'winner_first_protect_ban') return null;
  if (hasProtect) return 'first_protect_ban';
  return hasBan ? 'first_ban' : null;
}

function rollPrompt(hasProtect: boolean, hasBan: boolean): string {
  if (hasProtect) return 'first protect and ban, or first pick?';
  return hasBan ? 'first ban or first pick?' : 'you pick first.';
}

export async function beginJoin(ctx: Internal) {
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

export async function onJoinTimeout(ctx: Internal) {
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

export async function maybeAdvanceOnJoin(ctx: Internal) {
  if (ctx.phase !== 'joining' || ctx.rules.format !== 'team_match') return;
  const inspected = await ctx.irc.inspectLobbyReady(ctx.channel!);
  const red = inspected.players.some((row) => sideForUser(ctx, row.username, row.osuId) === 'red' || row.team === 'red');
  const blue = inspected.players.some((row) => sideForUser(ctx, row.username, row.osuId) === 'blue' || row.team === 'blue');
  if (red && blue) {
    await abortIrcTimer(ctx);
    await beginWarmupVote(ctx);
  }
}

export async function beginWarmupVote(ctx: Internal) {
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

export async function beginRollChoice(ctx: Internal) {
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

export async function recordCaptainRoll(ctx: Internal, side: DraftSide, value: number) {
  if (ctx.phase !== 'roll_choice') return;
  if (ctx.rolls[side] !== undefined) return;
  ctx.rolls[side] = value;
  if (ctx.rolls.red !== undefined && ctx.rolls.blue !== undefined) {
    await abortIrcTimer(ctx);
    await settleRolls(ctx);
  }
}

export async function settleRolls(ctx: Internal) {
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
  const winner: DraftSide = red >= blue ? 'red' : 'blue';
  ctx.rollTieAttempts = 0;
  await announce(ctx, `${teamName(ctx, 'red')} ${red} – ${blue} ${teamName(ctx, 'blue')}.`);
  await settleFirstTurn(ctx, winner);
}

/** What the side that won the roll (or has the higher seed) gets: its choice, or a fixed turn. */
export async function settleFirstTurn(ctx: Internal, winner: DraftSide) {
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
  const presetChoice = presetRollChoice(outcome, hasProtect, hasBan);
  if (presetChoice) {
    applyChoice(ctx, presetChoice);
    await announce(ctx, `${teamName(ctx, winner)} ${PRESET_LABELS[presetChoice]}.`);
    await beginDrafting(ctx);
    return;
  }

  await announce(ctx, `${teamName(ctx, winner)}, ${rollPrompt(hasProtect, hasBan)}`);
  await startTimer(ctx, ctx.rules.timers.rollChoiceSec, async () => {
    ctx.draft.choice = hasProtect ? 'first_protect_ban' : 'first_ban';
    ctx.draft.firstPickSide = winner === 'red' ? 'blue' : 'red';
    await announce(ctx, 'Choice timeout — defaulting.');
    await beginDrafting(ctx);
  });
}

export function applyChoice(ctx: Internal, choice: 'first_protect_ban' | 'first_ban' | 'first_pick') {
  const winner = ctx.draft.rollWinner ?? 'red';
  ctx.draft.choice = choice;
  if (choice === 'first_pick') ctx.draft.firstPickSide = winner;
  else ctx.draft.firstPickSide = winner === 'red' ? 'blue' : 'red';
}

export async function maybeFinishWarmupVote(ctx: Internal) {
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

export function captainHostTarget(ctx: Internal, side: DraftSide): string | undefined {
  const capId = side === 'red' ? ctx.opts.captains?.redOsuId : ctx.opts.captains?.blueOsuId;
  const team = side === 'red' ? ctx.opts.teams.red : ctx.opts.teams.blue;
  return capId
    ?? team?.players.find((p) => p.isCaptain)?.username
    ?? team?.players[0]?.username
    ?? team?.players[0]?.osuId;
}

export async function beginWarmups(ctx: Internal) {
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

export async function startWarmupTurn(ctx: Internal, side: DraftSide) {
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

export async function advanceWarmupTurn(ctx: Internal) {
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

export async function endWarmups(ctx: Internal) {
  await advanceWarmupTurn(ctx);
}
