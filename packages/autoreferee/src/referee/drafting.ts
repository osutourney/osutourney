import { expandSideOrder } from '../draft/order.js';
import { wouldExceedSameModStreak } from '../draft/mod-streak.js';
import { filterAvailableSlots, formatSlotList } from '../draft/slots.js';
import { type DraftEntry, type DraftScriptPhase, type DraftSide } from '../draft/types.js';
import {
  type Internal,
  abortIrcTimer,
  setPhase,
  announce,
  pickPromptLine,
  startTimer,
  draftPromptLine,
  clearReadyPoll,
  setLobbyMap,
} from './state.js';
import { finishMatch } from './scoring.js';
import { teamName } from './players.js';
import { beginReadyGate } from './start-gate.js';
import { resetAbortsForNewMap } from './aborts.js';

/** Protects, bans, picks, timeouts and undo. */

export async function beginDrafting(ctx: Internal) {
  await abortIrcTimer(ctx);
  ctx.draft.scriptIndex = 0;
  ctx.draft.actionsDoneInPhase = 0;
  setPhase(ctx, 'drafting');
  await promptDraftStep(ctx);
}

export async function promptDraftStep(ctx: Internal) {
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
  const tier = phase.type === 'player_ban' ? phase.tier : undefined;
  await announce(
    ctx,
    draftPromptLine(ctx.opts, ctx.draft.score, ctx.rules.bestOf, context, team, banOrdinal, tier),
  );
  await announce(ctx, `slots: ${formatSlotList(slots)}`, { irc: false });
  await startTimer(ctx, ctx.rules.timers.draftActionSec, async () => {
    await announce(ctx, `${phase.type} timeout.`);
  });
}

export function sideOnTurn(ctx: Internal, phase: DraftScriptPhase): DraftSide {
  const firstPick = ctx.draft.firstPickSide ?? 'red';
  if (phase.type === 'pick_play') {
    return ctx.draft.picks.length % 2 === 0 ? firstPick : otherSide(firstPick);
  }
  // Whoever picks first leaves the first protect and ban to the rival.
  const first = ctx.draft.firstPickSide ? otherSide(ctx.draft.firstPickSide) : ctx.draft.rollWinner ?? 'red';
  return expandSideOrder(phase.order, phase.countPerSide, first)[ctx.draft.actionsDoneInPhase] ?? first;
}

export function otherSide(side: DraftSide): DraftSide {
  return side === 'red' ? 'blue' : 'red';
}

/** Protect phase in progress in which the captains answer in private. */
export function blindPhase(ctx: Internal) {
  const phase = ctx.phase === 'drafting' ? ctx.draft.script[ctx.draft.scriptIndex] : undefined;
  return phase?.type === 'protect' && phase.blind ? phase : undefined;
}

/** Keeps the last protects each side sent and shows them once both are complete. */
export async function setBlindProtect(ctx: Internal, slotToken: string, side: DraftSide): Promise<string | undefined> {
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

export async function revealBlindProtects(ctx: Internal) {
  if (!blindPhase(ctx)) return;
  for (const side of ['red', 'blue'] as const) {
    for (const slot of ctx.draft.blind[side]) {
      const at = new Date().toISOString();
      ctx.draft.protects.push({ side, slot: slot.slot, beatmapId: slot.beatmapId, kind: 'protect', at });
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

/** A `phase` event makes the host save the state, so a new worker finds this change. */
function saveState(ctx: Internal, detail: string) {
  ctx.emitter.emit('phase', { phase: ctx.phase, detail });
}

export function canCallTimeout(ctx: Internal): boolean {
  if (ctx.activeTimeout) return false;
  if (ctx.mapInProgress) return false;
  return ctx.phase === 'drafting' || (ctx.phase === 'playing' && !ctx.mapInProgress);
}

export async function grantTimeout(ctx: Internal, side: DraftSide, force = false) {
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
  saveState(ctx, 'timeout');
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

export async function undoLastDraftAction(ctx: Internal) {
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
  saveState(ctx, 'undo');
  await announce(ctx, `Undid ${kind.replace('_', ' ')} ${removed.map((row) => `${row.slot} (${row.side})`).join(', ')}.`);
  await promptDraftStep(ctx);
}

export async function applyDraftAction(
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
    at: new Date().toISOString(),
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
    ctx.currentSlot = found;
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
  saveState(ctx, kind);
  await promptDraftStep(ctx);
}
