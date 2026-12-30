/**
 * What the readers of the settings JSON answer on rows of older shapes. Recorded before they
 * moved to `readEditionSettings` / `readTournamentSettings` / `readLobbySettings`: a change in
 * the snapshot is a change of behaviour.
 */
import { describe, expect, it } from 'vitest';
import {
  buildEditionBrandingSnapshot,
  pickBrandColor,
  pickTournamentBrandAssets,
  readEditionBrandingTheme,
  resolveEditionBrandColor,
  resolveEditionBrandMedia,
} from '@osutourney/contracts/branding';
import { resolveEditionModules } from './edition-modules.js';
import { isStaffRegistrationOpen } from './edition-registration.js';
import { formatInputFromDivision } from './format-summary.js';
import { editionMatchIndex } from '@osutourney/contracts/match-meta';
import { lobbyMode, lobbyNodeId, lobbyPlayingSide, lobbyStaffIds } from './node-draft.js';
import { refereeRulesFacts } from './referee-rules-facts.js';
import { readRosterRules } from './roster-rules.js';
import { readTournamentLanguage } from './tournament-language.js';

const editions: unknown[] = [
  null, 'x', [1], {},
  { structure: 'double', match_rules: null, matchRules: { playersPerSide: '3', scoringMode: 'accuracy' } },
  { match_rules: 'x', matchRules: { playersPerSide: 2 }, teamSize: '4', timers: { ban_sec: '30' } },
  {
    structure: { bracketType: 'double', groupBypass: { enabled: true, seedFrom: '1' } },
    match_rules: { mp: { win_condition: 'ScoreV2' }, draft: { bestOf: '7' }, timers: { pickSec: 90 } },
    fmRules: 'junk', eligibility: [1], modules: { stats: false, schedule: 'no' },
    scheduleOptions: { staffRegistrationStartsAt: '2000-01-01', staffRegistrationEndsAt: 5 },
  },
  { scheduleOptions: [], modules: 'x', players_per_side: '2', rosterRules: { tiers: 'x' } },
  { brandingSnapshotAt: 5, branding: { icon: ' ', cover: 'c' }, brandingTheme: { background: 3 }, colors: { primary: '#abc' } },
  { brandingSnapshotAt: '2020-01-01', branding: 'x', brandingTheme: {}, colors: [] },
  { scheduleOptions: { staffRegistrationEndsAt: '2000-01-01' }, brandingTheme: { background: 'b' } },
];

const tournaments: unknown[] = [
  null, [1], {},
  { language: 'fr', i18n: { language: 'en' }, icon: 3, cover: 'c', favicon: null, colors: { accent: '#123456' } },
  { language: 'es', modules: { stats: false, community: false }, theme: { images: { background: 't' } }, background: 'b' },
  { i18n: 'x', colors: 'x', theme: 'x', background: ' b ', modules: [] },
];

const lobbies: unknown[] = [
  null, {},
  { bracket_node_id: '5', mode: 5, lobby_mode: 'async', playingSide: 'blue', referee_ids: [1, null, '2'], referee_id: 3 },
  { bracket_node_id: 7, mode: 'async', playing_side: 'away', caster_ids: 'x', caster_id: '4', streamer_ids: [] },
  { match_index: '4', players_per_side: '3', scoreMode: 2, team_mode: 'x', mp: { teamMode: 1 }, timers: { join_sec: '9' } },
  { matchIndex: 2, playersPerSide: 4, mp: [1], timers: 'x' },
];

describe('settings readers on older shapes', () => {
  it('reads editions', () => {
    const now = Date.parse('2026-01-01');
    expect(editions.map((settings) => ({
      modules: resolveEditionModules({ settings }),
      staffOpen: isStaffRegistrationOpen({ settings }, now),
      format: formatInputFromDivision({}, settings),
      facts: refereeRulesFacts({ editionSettings: settings }),
      rosterRules: readRosterRules(settings),
      color: resolveEditionBrandColor({ status: 'archived', editionSettings: settings, tournament: { settings: tournaments[4] } }),
      media: resolveEditionBrandMedia({ status: 'completed', editionSettings: settings, tournament: { settings: tournaments[4] } }),
      theme: readEditionBrandingTheme(settings),
    }))).toMatchSnapshot();
  });

  it('reads tournaments', () => {
    expect(tournaments.map((settings) => ({
      language: readTournamentLanguage(settings),
      modules: resolveEditionModules({ tournament: { settings } }),
      assets: pickTournamentBrandAssets({ logoUrl: 'logo', settings }),
      color: pickBrandColor(settings),
      snapshot: buildEditionBrandingSnapshot({ settings }, new Date(0)),
    }))).toMatchSnapshot();
  });

  it('reads lobbies', () => {
    expect(lobbies.map((settings) => ({
      facts: refereeRulesFacts({ lobbySettings: settings }),
      index: editionMatchIndex(undefined, null, { settings }),
      node: lobbyNodeId({ settings }),
      mode: lobbyMode({ settings }),
      side: lobbyPlayingSide({ settings }),
      staff: (['referee', 'streamer', 'caster'] as const).map((role) => lobbyStaffIds({ settings }, role)),
    }))).toMatchSnapshot();
  });
});
