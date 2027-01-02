import type { BanStarter, DraftPhaseOrder, DraftScriptPhase } from './types.js';
import type { MatchRules } from '../referee/types.js';

/** Classic protect → (tier ban) → ban → pick/play until firstTo. Orders default to ABAB. */
export function classicDraftPreset(partial?: {
  protectsPerTeam?: number;
  bansPerTeam?: number;
  firstTo?: number;
  bestOf?: number;
  protectOrder?: DraftPhaseOrder;
  banOrder?: DraftPhaseOrder;
  blindProtects?: boolean;
  /** Maps each side closes to the rival's players of a tier; it follows the ban order. */
  tierBan?: { tier: string; perTeam: number } | null;
  /** A ban phase after some maps are played. */
  secondBan?: { afterPicks: number; bansPerTeam: number; first: BanStarter } | null;
}): Pick<MatchRules, 'draftScript' | 'firstTo' | 'bestOf' | 'protectsPerTeam' | 'bansPerTeam'> {
  const protectsPerTeam = partial?.protectsPerTeam ?? 1;
  const bansPerTeam = partial?.bansPerTeam ?? 2;
  const firstTo = partial?.firstTo ?? 3;
  const bestOf = partial?.bestOf ?? firstTo * 2 - 1;

  const script: DraftScriptPhase[] = [];
  if (protectsPerTeam > 0) {
    script.push({
      id: 'protect',
      type: 'protect',
      countPerSide: protectsPerTeam,
      order: partial?.protectOrder ?? 'abab',
      blind: partial?.blindProtects ?? false,
    });
  }
  if (partial?.tierBan) {
    script.push({
      id: 'player_ban',
      type: 'player_ban',
      tier: partial.tierBan.tier,
      countPerSide: partial.tierBan.perTeam,
      order: partial?.banOrder ?? 'abab',
    });
  }
  if (bansPerTeam > 0) {
    script.push({
      id: 'ban',
      type: 'ban',
      countPerSide: bansPerTeam,
      order: partial?.banOrder ?? 'abab',
    });
  }
  const second = partial?.secondBan;
  // Skipped when no map would be left to pick after it.
  if (second && second.afterPicks < bestOf - 1) {
    script.push(
      { id: 'picks_before_ban', type: 'pick_play', until: { kind: 'maps_played', count: second.afterPicks } },
      { id: 'second_ban', type: 'ban', countPerSide: second.bansPerTeam, order: 'abab', first: second.first },
    );
  }
  script.push({
    id: 'picks',
    type: 'pick_play',
    until: { kind: 'first_to', n: firstTo },
  });

  return {
    draftScript: script,
    firstTo,
    bestOf,
    protectsPerTeam,
    bansPerTeam,
  };
}

export function resolveDraftScript(rules: MatchRules): DraftScriptPhase[] {
  if (rules.draftScript?.length) return rules.draftScript;
  return classicDraftPreset({
    protectsPerTeam: rules.protectsPerTeam,
    bansPerTeam: rules.bansPerTeam,
    firstTo: rules.firstTo,
    bestOf: rules.bestOf,
  }).draftScript!;
}
