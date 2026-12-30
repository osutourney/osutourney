import { describe, expect, it } from 'vitest';
import { buildFormatPreset, FORMAT_PRESET_SIZES, formatInputFromPreset, type FormatPreset } from './format-presets.js';
import { describeFormat, formatFlow, formatInputFromDivision, summarizeFormat } from './format-summary.js';
import { DEFAULT_ENABLED_ROUND_CODES } from './round-templates.js';

const keys = (list: Array<{ key: string }>) => list.map((item) => item.key.replace('edition.formatGuide.', ''));

describe('format presets', () => {
  const all = Object.entries(FORMAT_PRESET_SIZES).flatMap(([id, sizes]) =>
    sizes.map((size) => [id as FormatPreset['id'], size] as const));

  it.each(all)('%s with %i teams adds up', (id, size) => {
    const preset = buildFormatPreset(id, size);
    const summary = summarizeFormat(formatInputFromPreset(preset));
    expect(summary.warnings).toEqual([]);
    expect(summary.bracket).toMatchObject({ byes: 0, capacity: preset.division.capacity });
    // Without qualifiers or groups, every team starts in the bracket.
    expect(summary.qualifiers?.advance ?? summary.groups?.teams ?? summary.bracket.capacity).toBe(size);
    expect(preset.edition.teamRoster).toBeGreaterThanOrEqual(preset.edition.teamSize);
  });

  it('match the numbers of the real tournaments', () => {
    // 5WC: 40 teams, 8 straight to the bracket, 32 in groups, 16 + 16.
    expect(summarizeFormat(formatInputFromPreset(buildFormatPreset('groups', 40)))).toMatchObject({
      qualifiers: { advance: 40 },
      groups: { teams: 32, groups: 8, matches: 48, bypass: 8 },
      bracket: { winners: 16, losers: 16, matches: 46 },
    });
    // Draft Showdown: 8 teams, 2 to winners and 4 to losers.
    expect(summarizeFormat(formatInputFromPreset(buildFormatPreset('draft', 8))).bracket)
      .toMatchObject({ winners: 2, losers: 4, matches: 6 });
    expect(summarizeFormat(formatInputFromPreset(buildFormatPreset('suiji', 32))).bracket).toMatchObject({ matches: 62 });
  });

  it('falls back to a size it is offered in', () => {
    expect(buildFormatPreset('draft', 99).teams).toBe(8);
  });
});

describe('summarizeFormat', () => {
  const base = { bracketType: 'single' as const, enabledCodes: ['ro16', 'qf', 'sf', 'f'] };

  it('counts a single elimination', () => {
    expect(summarizeFormat(base)).toMatchObject({ qualifiers: null, groups: null, bracket: { matches: 15, byes: 0 }, warnings: [] });
  });

  it('warns when the numbers do not add up', () => {
    const warnings = (patch: object) => keys(summarizeFormat({ ...base, ...patch }).warnings);
    const groupStage = buildFormatPreset('groups', 32).division.groupStage;
    expect(warnings({ enabledCodes: ['groups', 'qf', 'sf', 'f'], groupStage })).toEqual(['warnOverflow']);
    expect(warnings({ enabledCodes: ['ro16', 'sf', 'f'] })).toEqual(['warnGap']);
    expect(warnings({ enabledCodes: ['sf', 'f', 'gf'] })).toEqual(['warnGrandFinal']);
    expect(warnings({ enabledCodes: ['qualifiers'] })).toEqual(['warnNoBracket']);
    expect(warnings({ enabledCodes: ['qualifiers', 'sf', 'f'], groupBypass: { enabled: true, seedFrom: 1, seedTo: 2 } }))
      .toEqual(['warnBypass']);
  });

  it('does not guess the bracket of groups run by hand', () => {
    const summary = summarizeFormat({ ...base, enabledCodes: ['groups', ...base.enabledCodes], groupTeams: 32 });
    expect(summary).toMatchObject({ groups: { teams: 32, config: null }, bracket: { winners: null, matches: null }, warnings: [] });
    expect(keys(describeFormat(summary)[1]!.lines)).toEqual(['groupsManual']);
  });

  it('reads a division that never chose a format', () => {
    expect(formatInputFromDivision(null, null)).toMatchObject({
      enabledCodes: DEFAULT_ENABLED_ROUND_CODES, bracketType: 'single', groupStage: null,
    });
  });
});

describe('describeFormat', () => {
  it('tells the path of a team stage by stage', () => {
    const steps = describeFormat(summarizeFormat(formatInputFromPreset(buildFormatPreset('groups', 40))));
    expect(steps.map((step) => step.kind)).toEqual(['qualifiers', 'groups', 'bracket']);
    expect(keys(steps[1]!.lines)).toEqual([
      'bypass', 'groups', 'groupPool', 'placesWinners', 'placesLosers', 'groupPool', 'placesLosers', 'placesOut',
    ]);
    expect(steps[1]!.lines[3]!.vars).toEqual({ places: '1, 2' });
    expect(keys(steps[1]!.tiebreakers)).toEqual(['tiebreaker.map_diff', 'tiebreaker.head_to_head']);
    expect(keys(steps[2]!.lines)).toEqual(['double', 'startLosers', 'grandFinalSingle', 'matches']);
  });

  it('never sends to losers in a single elimination', () => {
    const { division, groupBypass } = buildFormatPreset('draft', 8);
    const steps = describeFormat(summarizeFormat({
      enabledCodes: division.enabledRoundCodes, bracketType: 'single', groupStage: division.groupStage, groupBypass,
    }));
    expect(keys(steps[1]!.lines)).toEqual(['groups', 'placesBracket', 'placesOut']);
  });
});

describe('formatFlow', () => {
  it('sums the format up in one row', () => {
    const flow = (id: FormatPreset['id'], size: number) =>
      formatFlow(summarizeFormat(formatInputFromPreset(buildFormatPreset(id, size)))).map((stage) =>
        stage.map((item) => `${item.key.split('.').pop()} ${Object.values(item.vars ?? {}).join()}`));
    expect(flow('groups', 40)).toEqual([['teams 40'], ['direct 8', 'groups 32'], ['winners 16', 'losers 16'], ['matches 46']]);
    expect(flow('suiji', 32)).toEqual([['teams 32'], ['matches 62']]);
  });
});
