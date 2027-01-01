import { capacityFromEnabledCodes, losersBracketLayout } from '@osutourney/rules/round-templates';
import { DomainError } from '@osutourney/domain-kit';

export type BracketLobbyMode = 'sync' | 'async';

export type BracketRoundRef = {
  id: number;
  index: number;
  name: string;
  phase_id: number | null;
  division_id: number | null;
  /** Round settings (`code`, `side`, …) used to split winners/losers and size capacity. */
  settings?: unknown;
};

export type BracketNodePlan = {
  key: string;
  round_id: number;
  /** `grand_reset` is only played when the losers-side team wins the grand final. */
  side: 'winner' | 'loser' | 'grand' | 'grand_reset' | 'play_in';
  home_team_id: number | null;
  away_team_id: number | null;
  winner_team_id: number | null;
  next_key: string | null;
  loser_next_key: string | null;
  next_slot: 'home' | 'away' | null;
  /** Preferred side on the loser destination (Ro32 pair drops, etc.). */
  loser_next_slot?: 'home' | 'away' | null;
  /** Persisted in bracket_nodes.state so play-in extras never become phases. */
  play_in?: boolean;
};

export type BracketPlan = {
  nodes: BracketNodePlan[];
  capacity: number;
  bracket_type: 'single_elim' | 'double_elim';
  seeds: number[];
  /** Team ids that enter through a play-in node instead of the main bracket. */
  play_in_seeds: number[];
};

const BRACKET_CODES = new Set(['ro64', 'ro32', 'ro16', 'qf', 'sf', 'f', 'gf']);

export function asObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

export function idOf(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null;
}

function seedingOrder(size: number): number[] {
  if (size === 1) return [1];
  const previous = seedingOrder(size / 2);
  const order: number[] = [];
  for (const seed of previous) {
    order.push(seed, size + 1 - seed);
  }
  return order;
}

/** Qualifiers / groups are feeder rounds; everything else with a bracket code is a bracket round. */
export function isBracketRound(round: { name?: string; settings?: unknown }): boolean {
  const settings = asObject(round.settings);
  const type = String(settings.type ?? '').toLowerCase();
  const code = String(settings.code ?? '').toLowerCase();
  if (type === 'qualifiers' || type === 'groups') return false;
  if (code === 'qualifiers' || code === 'groups') return false;
  if (type === 'bracket' || type === 'match') return true;
  return BRACKET_CODES.has(code);
}

export function isStartedRound(round: { settings?: unknown }): boolean {
  const status = String(asObject(round.settings).status ?? '').toLowerCase();
  return ['ongoing', 'in_progress', 'started', 'active', 'finished', 'completed'].includes(status);
}

/** Losers-bracket rounds (`side: losers`) must never inflate winner-side capacity. */
export function isLoserRound(round: { name?: string; settings?: unknown }): boolean {
  const settings = asObject(round.settings);
  const side = String(settings.side ?? '').toLowerCase();
  if (side === 'losers' || side === 'loser') return true;
  return String(round.name ?? '').toLowerCase().startsWith('losers');
}

export function isGrandFinalRound(round: { name?: string; settings?: unknown }): boolean {
  const code = String(asObject(round.settings).code ?? '').toLowerCase();
  if (code === 'gf') return true;
  return String(round.name ?? '').toLowerCase().includes('grand');
}

/**
 * Bracket field size: prefer the largest winner-round code (Ro32 → 32), then an
 * explicit division capacity, then `2 ** winnerRoundCount`.
 */
export function resolveBracketCapacity(input: {
  winnerRounds: Array<{ settings?: unknown }>;
  capacityHint?: number | null;
}): number {
  const codes = input.winnerRounds.map((round) => String(asObject(round.settings).code ?? ''));
  const fromCodes = capacityFromEnabledCodes(codes);
  if (fromCodes != null) return fromCodes;
  const hint = input.capacityHint;
  if (typeof hint === 'number' && Number.isFinite(hint) && hint >= 2) {
    return Math.max(2, 2 ** Math.ceil(Math.log2(Math.floor(hint))));
  }
  return Math.max(2, 2 ** Math.max(1, input.winnerRounds.length));
}

function splitBracketSides(rounds: BracketRoundRef[]): {
  winners: BracketRoundRef[];
  losers: BracketRoundRef[];
} {
  const winners: BracketRoundRef[] = [];
  const losers: BracketRoundRef[] = [];
  for (const round of rounds) {
    if (isLoserRound(round)) losers.push(round);
    else winners.push(round);
  }
  return { winners, losers };
}

/** Bump when the planned tree changes shape, so untouched brackets are rebuilt. */
export const PLANNER_VERSION = 2;

/**
 * Where each winners loser lands in a drop round. Positions are tried as XOR masks
 * (full reversal first) and the one that puts the fewest possible rematches together
 * wins. `occupants[j]` are the first-round slots whose team may sit on match `j`.
 */
function dropMask(occupants: Array<Set<number>>, dropFrom: number): number {
  const count = occupants.length;
  const regionSize = 2 ** (dropFrom + 1);
  let best = 0;
  let bestOverlap = Number.POSITIVE_INFINITY;
  for (let mask = count - 1; mask >= 0; mask -= 1) {
    let overlap = 0;
    occupants.forEach((slots, j) => {
      for (const slot of slots) if (Math.floor(slot / regionSize) === (j ^ mask)) overlap += 1;
    });
    if (overlap < bestOverlap) {
      best = mask;
      bestOverlap = overlap;
    }
  }
  return best;
}

/**
 * Second pass over a planned tree (nodes in playing order): settles byes and removes
 * losers matches that can never have two teams, linking their only team to the next one.
 */
function resolveByes(nodes: BracketNodePlan[]): BracketNodePlan[] {
  const byKey = new Map(nodes.map((node) => [node.key, node]));
  const fed = new Set<string>();
  const slotKey = (key: string, slot: 'home' | 'away') => `${key}:${slot}`;
  const isLive = (node: BracketNodePlan, slot: 'home' | 'away') =>
    node[`${slot}_team_id`] != null || fed.has(slotKey(node.key, slot));
  const place = (key: string | null, slot: 'home' | 'away' | null | undefined, teamId: number | null) => {
    if (!key || !slot) return;
    const target = byKey.get(key);
    if (target && teamId != null) target[`${slot}_team_id`] = teamId;
    else fed.add(slotKey(key, slot));
  };

  const kept: BracketNodePlan[] = [];
  for (const node of nodes) {
    const home = isLive(node, 'home');
    const away = isLive(node, 'away');
    if (home && away) {
      place(node.next_key, node.next_slot, null);
      place(node.loser_next_key, node.loser_next_slot, null);
      kept.push(node);
      continue;
    }
    const slot = home ? 'home' : 'away';
    const teamId = node[`${slot}_team_id`];
    if (node.side !== 'loser') {
      // Bye: the only team moves on and nobody drops to losers.
      node.winner_team_id = teamId;
      node.loser_next_key = null;
      node.loser_next_slot = null;
      if (home || away) place(node.next_key, node.next_slot, teamId);
      kept.push(node);
      continue;
    }
    if (home || away) {
      for (const feeder of kept) {
        if (feeder.next_key === node.key && feeder.next_slot === slot) {
          feeder.next_key = node.next_key;
          feeder.next_slot = node.next_slot;
        }
        if (feeder.loser_next_key === node.key && feeder.loser_next_slot === slot) {
          feeder.loser_next_key = node.next_key;
          feeder.loser_next_slot = node.next_slot;
        }
      }
      place(node.next_key, node.next_slot, teamId);
    }
    byKey.delete(node.key);
  }
  return kept;
}

/**
 * Pure planner: builds a linked single/double elimination node tree from seeds.
 * Winners feed the next round via `next_slot`; losers feed the loser round via
 * `loser_next_slot`, which `advanceBracketNode` already understands.
 */
export function planEditionBracket(input: {
  rounds: BracketRoundRef[];
  seeds: number[];
  bracketType: string;
  leftoverMode?: 'qualifiers' | 'bracket_nodes';
  /** Division capacity when round codes do not imply a size. */
  capacityHint?: number | null;
  /** Teams that start directly in the losers bracket, best seed first (double only). */
  losersSeeds?: number[];
  /** How many teams will start in losers while they are not known yet. */
  losersEntrants?: number;
  /** Adds the second grand final, played when the losers-side team wins the first. */
  grandFinalReset?: boolean;
}): BracketPlan {
  const rounds = [...input.rounds].sort((a, b) => a.index - b.index);
  if (rounds.length === 0) throw DomainError.invalid('No bracket rounds configured');

  const double = input.bracketType === 'double' || input.bracketType === 'double_elim';
  const seeds = input.seeds.slice();
  const losersSeeds = double ? (input.losersSeeds ?? []) : [];
  const losersEntrants = double ? losersSeeds.length || (input.losersEntrants ?? 0) : 0;
  const split = splitBracketSides(rounds);
  const hasExplicitLosers = split.losers.length > 0;
  // Prefer explicit `side: losers` rounds; otherwise keep the historical
  // half-and-half split when the caller only passed an undifferentiated list.
  const inferredWinners = double ? rounds.slice(0, Math.max(1, Math.ceil(rounds.length / 2))) : rounds;
  const rawWinners = hasExplicitLosers ? split.winners : inferredWinners;
  const inferredLosers = double ? rounds.slice(rawWinners.length) : [];
  const loserRoundList = hasExplicitLosers ? split.losers : inferredLosers;
  // GF is a separate grand-final node in double elim, not an extra ladder step
  // (otherwise Ro32 + … + GF would create a half-node at 2^-1).
  const grandRound = rawWinners.find((round) => isGrandFinalRound(round));
  const withoutGrand = double && grandRound
    ? rawWinners.filter((round) => !isGrandFinalRound(round))
    : rawWinners;
  const winnerRoundList = withoutGrand.length > 0 ? withoutGrand : rawWinners;
  const capacity = resolveBracketCapacity({
    winnerRounds: winnerRoundList,
    capacityHint: input.capacityHint,
  });
  const maxLadderRounds = Math.max(1, Math.round(Math.log2(capacity)));
  const ladderRounds = winnerRoundList.slice(0, maxLadderRounds);
  if (ladderRounds.length === 0) throw DomainError.invalid('No winners bracket rounds configured');
  // A losers bracket only works under a complete winners ladder, even when staff
  // skipped a round: the missing steps reuse the last configured one.
  const winnerRounds = double ? maxLadderRounds : ladderRounds.length;
  const roundAt = (index: number) => ladderRounds[Math.min(index, ladderRounds.length - 1)]!;
  const grand = grandRound ?? roundAt(ladderRounds.length - 1);
  const losersLayout = double ? losersBracketLayout(winnerRounds, losersEntrants) : [];
  const nodes: BracketNodePlan[] = [];

  /**
   * Extra teams play a play-in node feeding the real first round instead of
   * being cut. With `qualifiers`, qualifier standings are the source of truth
   * and the historical behaviour (slice) is preserved.
   *
   * A single play-in round removes `overflow` teams: `overflow` matches use
   * `2 * overflow` entrants and their winners take the lowest bracket slots.
   */
  const order = seedingOrder(capacity);
  let mainSeeds = seeds;
  let playInSeeds: number[] = [];
  if (input.leftoverMode === 'bracket_nodes' && seeds.length > capacity) {
    const overflow = seeds.length - capacity;
    if (seeds.length > 2 * capacity) {
      throw DomainError.invalid('Too many teams for a single play-in round; use qualifiers instead');
    }
    const directCount = capacity - overflow;
    mainSeeds = seeds.slice(0, directCount);
    playInSeeds = seeds.slice(directCount);
    // Slots reserved for the lower seeds, ordered left-to-right on the bracket.
    const targetSlots = Array.from({ length: overflow }, (_, i) =>
      order.indexOf(directCount + i + 1),
    ).sort((a, b) => a - b);

    for (let i = 0; i < overflow; i += 1) {
      const slotIndex = targetSlots[i] ?? 0;
      nodes.push({
        key: `play-in-${i}`,
        round_id: roundAt(0).id,
        side: 'play_in',
        home_team_id: idOf(playInSeeds[2 * i]),
        away_team_id: idOf(playInSeeds[2 * i + 1]),
        winner_team_id: null,
        next_key: `w-0-${Math.floor(slotIndex / 2)}`,
        loser_next_key: null,
        next_slot: slotIndex % 2 === 0 ? 'home' : 'away',
        play_in: true,
      });
    }
  }

  const winnerByKey = new Map<string, BracketNodePlan>();
  const afterWinnersFinal = double ? 'grand-0' : null;
  for (let r = 0; r < winnerRounds; r += 1) {
    const count = capacity / 2 ** (r + 1);
    for (let i = 0; i < count; i += 1) {
      const node: BracketNodePlan = {
        key: `w-${r}-${i}`,
        round_id: roundAt(r).id,
        side: 'winner',
        home_team_id: r === 0 ? idOf(mainSeeds[order[2 * i]! - 1]) : null,
        away_team_id: r === 0 ? idOf(mainSeeds[order[2 * i + 1]! - 1]) : null,
        winner_team_id: null,
        next_key: r < winnerRounds - 1 ? `w-${r + 1}-${Math.floor(i / 2)}` : afterWinnersFinal,
        next_slot: i % 2 === 0 ? 'home' : 'away',
        loser_next_key: null,
        loser_next_slot: null,
      };
      nodes.push(node);
      winnerByKey.set(node.key, node);
    }
  }

  /** First-round winners slots whose team may reach each match of the previous losers round. */
  let occupants: Array<Set<number>> = [];
  const entrantOrder = losersEntrants
    ? seedingOrder(Math.max(capacity / 2, 2 ** Math.ceil(Math.log2(losersEntrants))))
    : [];
  losersLayout.forEach((round, l) => {
    // Without its own round the match belongs to the winners stage it is played with.
    const roundRef = loserRoundList[l] ?? (round.stage < winnerRounds ? roundAt(round.stage) : grand);
    const last = l === losersLayout.length - 1;
    const nextIsDrop = losersLayout[l + 1]?.kind === 'drop';
    const entrant = (slot: number) => idOf(losersSeeds[(entrantOrder[slot] ?? 0) - 1]);
    for (let i = 0; i < round.matches; i += 1) {
      const takesEntrants = l === 0 && losersEntrants > 0;
      nodes.push({
        key: `l-${l}-${i}`,
        round_id: roundRef.id,
        side: 'loser',
        home_team_id: takesEntrants ? entrant(round.kind === 'drop' ? i : 2 * i) : null,
        away_team_id: takesEntrants && round.kind === 'entry' ? entrant(2 * i + 1) : null,
        winner_team_id: null,
        next_key: last ? 'grand-0' : `l-${l + 1}-${nextIsDrop ? i : Math.floor(i / 2)}`,
        next_slot: !last && (nextIsDrop || i % 2 === 0) ? 'home' : 'away',
        loser_next_key: null,
      });
    }

    if (round.kind === 'drop') {
      const from = round.dropFrom!;
      const seated = occupants.length
        ? occupants
        : Array.from({ length: round.matches }, () => new Set<number>());
      const mask = dropMask(seated, from);
      for (let i = 0; i < round.matches; i += 1) {
        const source = winnerByKey.get(`w-${from}-${i}`)!;
        source.loser_next_key = `l-${l}-${i ^ mask}`;
        source.loser_next_slot = 'away';
      }
      const regionSize = 2 ** (from + 1);
      occupants = seated.map((slots, j) => new Set([
        ...slots,
        ...Array.from({ length: regionSize }, (_, k) => (j ^ mask) * regionSize + k),
      ]));
    } else if (round.dropFrom != null) {
      for (let i = 0; i < round.matches * 2; i += 1) {
        const source = winnerByKey.get(`w-${round.dropFrom}-${i}`)!;
        source.loser_next_key = `l-${l}-${Math.floor(i / 2)}`;
        source.loser_next_slot = i % 2 === 0 ? 'home' : 'away';
      }
      occupants = Array.from({ length: round.matches }, (_, j) =>
        new Set([0, 1, 2, 3].map((k) => 4 * j + k)));
    } else if (occupants.length) {
      occupants = Array.from({ length: round.matches }, (_, j) =>
        new Set([...occupants[2 * j]!, ...occupants[2 * j + 1]!]));
    }
  });

  if (double) {
    if (losersLayout.length === 0) {
      const final = winnerByKey.get('w-0-0')!;
      final.loser_next_key = 'grand-0';
      final.loser_next_slot = 'away';
    }
    const grandNode = (index: number, reset: boolean): BracketNodePlan => ({
      key: `grand-${index}`,
      round_id: grand.id,
      side: reset ? 'grand_reset' : 'grand',
      home_team_id: null,
      away_team_id: null,
      winner_team_id: null,
      next_key: null,
      next_slot: null,
      loser_next_key: null,
    });
    const first = grandNode(0, false);
    nodes.push(first);
    if (input.grandFinalReset) {
      first.next_key = 'grand-1';
      first.next_slot = 'home';
      first.loser_next_key = 'grand-1';
      first.loser_next_slot = 'away';
      nodes.push(grandNode(1, true));
    }
  }

  return {
    // With fewer than two teams there is nothing to settle yet: keep the full TBD tree.
    nodes: seeds.length + losersSeeds.length >= 2 ? resolveByes(nodes) : nodes,
    capacity,
    bracket_type: double ? 'double_elim' : 'single_elim',
    seeds: playInSeeds.length > 0 ? seeds : mainSeeds.slice(0, capacity),
    play_in_seeds: playInSeeds,
  };
}
