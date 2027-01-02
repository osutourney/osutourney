/**
 * What a draft looks like to the person running it: what is asked for now and one row per protect,
 * ban, pick and tiebreaker. Shared by the desktop and web referee views.
 */
import { draftMapBlock, type DraftBlockReason } from './match-draft-domain.js';
import type { DraftSide, DraftStep, NodeDraft } from './node-draft.js';

export type DraftLogType = 'protect' | 'ban' | 'pick' | 'tiebreaker';

/** A side of the second ban phase that waits for the result of `map`. */
export type DraftStarterRule = { outcome: 'winner' | 'loser'; map: number };

export type DraftLogRow = {
  key: number;
  type: DraftLogType;
  state: 'done' | 'current' | 'pending' | 'skipped';
  side?: DraftSide;
  /** Position in the protects, bans or picks; only rows with an entry have one. */
  index?: number;
  slot?: string;
  beatmap_id?: number;
  /** A picked map, or the tiebreaker, that waits for its winner. */
  awaitingResult?: boolean;
  winner?: DraftSide;
  /** The map of this pick was played, so its winner can be corrected. */
  played?: boolean;
  starterRule?: DraftStarterRule;
};

export type DraftLogSection = { key: number; type: DraftLogType; secondBan: boolean; rows: DraftLogRow[] };

export type DraftNow =
  | { kind: 'map'; action: 'protect' | 'ban' | 'pick'; side?: DraftSide; secondBan: boolean; starterRule?: DraftStarterRule }
  | { kind: 'result'; tiebreaker: boolean; slot?: string; beatmap_id?: number }
  | { kind: 'finished'; winner?: DraftSide }
  | { kind: 'done' };

export type DraftLog = { now: DraftNow; sections: DraftLogSection[] };

const LISTS = { protect: 'protects', ban: 'bans', pick: 'picks' } as const;

function starterRule(draft: NodeDraft, step: DraftStep): DraftStarterRule | undefined {
  const first = draft.rules.secondBan?.first;
  if (!step.secondBan || step.side || (first !== 'last_map_winner' && first !== 'last_map_loser')) return undefined;
  const map = draft.phases.filter((row) => row.type === 'play' && row.index < step.index).length;
  return { outcome: first === 'last_map_winner' ? 'winner' : 'loser', map };
}

const STATES = { done: 'done', active: 'current', pending: 'pending', skipped: 'skipped' } as const;

/** Why a map cannot take the place of the current step, or of the entry `index` being corrected. */
export function draftChoiceBlock(
  draft: NodeDraft,
  action: { type: 'protect' | 'ban' | 'pick'; beatmap_id: number; slot?: string },
  index?: number,
): DraftBlockReason | undefined {
  return draftMapBlock(draft, action, index);
}

export function draftLog(draft: NodeDraft, mapWinners?: ReadonlyMap<number, DraftSide>): DraftLog {
  const finished = draft.status === 'finished';
  const taken = { protect: 0, ban: 0, pick: 0 };
  const plays = draft.phases.filter((step) => step.type === 'play');
  const sections: DraftLogSection[] = [];
  const rows: Array<{ row: DraftLogRow; secondBan: boolean }> = [];

  for (const step of draft.phases) {
    if (step.type === 'play') continue;
    const row: DraftLogRow = { key: step.index, type: step.type, state: STATES[step.status], side: step.side };
    if (step.type === 'tiebreaker') {
      row.beatmap_id = step.beatmap_id;
      row.awaitingResult = step.status === 'active';
      row.winner = step.status === 'done' ? step.side : undefined;
      row.side = undefined;
    } else if (step.status === 'done') {
      row.index = taken[step.type]++;
      const entry = draft[LISTS[step.type]][row.index];
      row.side = entry?.side ?? step.side;
      row.slot = entry?.slot;
      row.beatmap_id = entry?.beatmap_id;
    }
    if (step.type === 'pick' && row.index !== undefined) {
      const play = plays[row.index];
      row.awaitingResult = play?.status === 'active' && !finished;
      row.played = play?.status === 'done';
      const imported = row.beatmap_id === undefined ? undefined : mapWinners?.get(row.beatmap_id);
      row.winner = (row.played ? play?.side : undefined) ?? imported;
      if (row.awaitingResult) row.state = 'current';
    }
    row.starterRule = starterRule(draft, step);
    // A decided series asks for nothing else.
    if (finished && row.state !== 'done' && row.state !== 'skipped') continue;
    rows.push({ row, secondBan: Boolean(step.secondBan) });
  }

  for (const { row, secondBan } of rows) {
    const last = sections.at(-1);
    if (last && last.type === row.type && last.secondBan === secondBan) {
      last.rows.push(row);
      continue;
    }
    sections.push({ key: row.key, type: row.type, secondBan, rows: [row] });
  }

  return { now: draftNow(draft, rows.map((item) => item.row)), sections };
}

function draftNow(draft: NodeDraft, rows: DraftLogRow[]): DraftNow {
  if (draft.status === 'finished') {
    const { red, blue } = draft.score;
    const leader = red > blue ? 'red' : 'blue';
    return { kind: 'finished', winner: red === blue ? undefined : leader };
  }
  const row = rows.find((item) => item.state === 'current');
  if (!row) return { kind: 'done' };
  if (row.type === 'tiebreaker' || row.awaitingResult) {
    return { kind: 'result', tiebreaker: row.type === 'tiebreaker', slot: row.slot, beatmap_id: row.beatmap_id };
  }
  const step = draft.phases[row.key];
  return {
    kind: 'map', action: row.type, side: row.side, secondBan: Boolean(step?.secondBan), starterRule: row.starterRule,
  };
}
