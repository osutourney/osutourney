import { expandSideOrder } from '../draft/order.js';
import { wouldExceedSameModStreak } from '../draft/mod-streak.js';
import { filterAvailableSlots, formatSlotList } from '../draft/slots.js';
import { type BanStarter, type DraftEntry, type DraftScriptPhase, type DraftSide, type MappoolSlot } from '../draft/types.js';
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
  modTag,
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
  if (!side) {
    await announce(ctx, 'No map winner to go by: whoever bans first (!ban <map>) starts this ban phase.');
    await startTimer(ctx, ctx.rules.timers.draftActionSec, async () => {
      await announce(ctx, 'ban timeout.');
    });
    return;
  }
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

/** Undefined in a second ban phase that no map result settles: the first ban decides. */
export function sideOnTurn(ctx: Internal, phase: DraftScriptPhase): DraftSide | undefined {
  const firstPick = ctx.draft.firstPickSide ?? 'red';
  if (phase.type === 'pick_play') {
    return ctx.draft.picks.length % 2 === 0 ? firstPick : otherSide(firstPick);
  }
  // Whoever picks first leaves the first protect and ban to the rival.
  const first = ctx.draft.firstPickSide ? otherSide(ctx.draft.firstPickSide) : ctx.draft.rollWinner ?? 'red';
  if (phase.type === 'ban' && phase.first) {
    const starter = banStarter(ctx, phase.first, first);
    if (!starter) return undefined;
    return ctx.draft.actionsDoneInPhase % 2 === 0 ? starter : otherSide(starter);
  }
  return expandSideOrder(phase.order, phase.countPerSide, first)[ctx.draft.actionsDoneInPhase] ?? first;
}

/** `firstBan` opened the first ban phase. */
function banStarter(ctx: Internal, rule: BanStarter, firstBan: DraftSide): DraftSide | undefined {
  const rollWinner = ctx.draft.rollWinner ?? 'red';
  if (rule === 'roll_winner') return rollWinner;
  if (rule === 'roll_loser') return otherSide(rollWinner);
  if (rule === 'same') return firstBan;
  if (rule === 'reverse') return otherSide(firstBan);
  const winner = ctx.draft.lastMapWinner;
  if (!winner) return ctx.draft.secondStarter;
  return rule === 'last_map_winner' ? winner : otherSide(winner);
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

/** Whether the latest ban belongs to a second ban phase, with no map picked since. */
function inSecondBan(ctx: Internal): boolean {
  const { script, scriptIndex, actionsDoneInPhase, picks } = ctx.draft;
  const current = script[scriptIndex];
  if (current?.type === 'ban' && current.first) return actionsDoneInPhase > 0;
  const previous = script[scriptIndex - 1];
  const before = script[scriptIndex - 2];
  return previous?.type === 'ban' && Boolean(previous.first)
    && before?.type === 'pick_play' && before.until.kind === 'maps_played' && picks.length === before.until.count;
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
  // Once a map was played the bans before it stand.
  if (!kind || (ctx.draft.picks.length > 0 && !inSecondBan(ctx))) {
    await announce(ctx, 'Nothing to undo.');
    return;
  }
  const inPhase = ctx.draft.actionsDoneInPhase > 0;
  // The first ban of an unsettled second phase also takes back who starts it.
  if (ctx.draft.actionsDoneInPhase <= 1) ctx.draft.secondStarter = undefined;
  if (!inPhase && ctx.draft.scriptIndex > 0) ctx.draft.scriptIndex -= 1;
  // Blind protects are taken back together: both captains send them again.
  const blind = blindPhase(ctx);
  const count = Math.max(1, blind ? ctx.draft.blind.red.length + ctx.draft.blind.blue.length : 1);
  const lists = { protect: ctx.draft.protects, ban: ctx.draft.bans, player_ban: ctx.draft.playerBans };
  const list = lists[kind];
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

/** Staff corrected a done entry: swap its map, leaving the rest of the draft as it is. */
export async function editDraftEntry(
  ctx: Internal,
  kind: 'protect' | 'ban' | 'pick',
  index: number,
  slotToken: string,
) {
  const lists = { protect: ctx.draft.protects, ban: ctx.draft.bans, pick: ctx.draft.picks };
  const list = lists[kind];
  // Manual dispatches arrive unchecked.
  const entry = list?.[index];
  const found = ctx.pool.find((row) => row.slot.toLowerCase() === String(slotToken).toLowerCase());
  if (!entry || !found) {
    await announce(ctx, `Cannot change that ${kind}.`);
    return;
  }
  const others = { ...ctx.draft, [`${kind}s`]: list.filter((_, i) => i !== index) };
  // Protects come before the picks, which may well include the protected map.
  if (kind === 'protect') others.picks = [];
  if (!filterAvailableSlots(ctx.pool, others, kind, entry.side).some((row) => row.slot === found.slot)) {
    await announce(ctx, `Slot not available: ${found.slot}`);
    return;
  }
  list[index] = { ...entry, slot: found.slot, beatmapId: found.beatmapId };
  await announce(ctx, `${kind} ${entry.slot} changed to ${found.slot} (${entry.side}).`);
  await reloadCurrentPick(ctx, kind === 'pick' && index === list.length - 1, found);
  saveState(ctx, 'edit');
}

/** The corrected pick is the map waiting in the lobby: load the right one. */
async function reloadCurrentPick(ctx: Internal, latest: boolean, found: MappoolSlot) {
  if (!latest || ctx.phase !== 'playing' || ctx.mapInProgress) return;
  await setLobbyMap(ctx, found);
  await announce(ctx, `Map ${found.slot}${modTag(found)}.`);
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
  if (kind === 'ban' && current?.type === 'ban' && current.first && !sideOnTurn(ctx, current)) {
    ctx.draft.secondStarter = side;
  }

  await abortIrcTimer(ctx);
  await announce(ctx, kind === 'player_ban' && current?.type === 'player_ban'
    ? `${found.slot}: closed to the ${current.tier} of ${teamName(ctx, side === 'red' ? 'blue' : 'red')}`
    : `${kind} ${found.slot} (${side})`);

  if (kind === 'pick') {
    ctx.currentSlot = found;
    setPhase(ctx, 'playing', found.slot);
    resetAbortsForNewMap(ctx);
    await setLobbyMap(ctx, found);
    await announce(ctx, `Map ${found.slot}${modTag(found)}.`);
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
