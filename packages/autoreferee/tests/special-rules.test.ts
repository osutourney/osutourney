import { afterEach, describe, expect, it } from 'vitest';
import { classicDraftPreset } from '../src/draft/presets.js';
import { createBanchoIrcClient } from '../src/irc/client.js';
import type { FakeBanchoIrcClient } from '../src/irc/fake-client.js';
import { createMatchReferee, type MatchReferee } from '../src/referee/match-referee.js';
import type { CreateMatchRefereeOptions } from '../src/referee/types.js';

const slot = (name: string, beatmapId: string, extra: object = {}) => ({
  slot: name, beatmapId, mods: [], unbannable: false, unprotectable: false, tiebreaker: false, ...extra,
});
const player = (osuId: string, username: string, tier: string, isCaptain = false) => ({ osuId, username, tier, isCaptain });

let open: MatchReferee | undefined;
afterEach(() => open?.close());

/** Match with the draft already open; `red` has the higher seed, so nobody rolls. */
async function draft(
  preset: Parameters<typeof classicDraftPreset>[0],
  rules: Partial<CreateMatchRefereeOptions['rules']> = {},
  slots = [slot('NM1', '1'), slot('NM2', '2'), slot('HD1', '3'), slot('TB', '9', { tiebreaker: true })],
) {
  const irc = await createBanchoIrcClient({ fake: true }) as FakeBanchoIrcClient;
  const match = createMatchReferee(irc, {
    lobbyName: 'T',
    rules: {
      ...classicDraftPreset(preset),
      format: 'team_match', playersPerSide: 2, warmups: false, rollOutcome: 'higher_seed_chooses', optionalTb: false,
      ...rules,
    } as CreateMatchRefereeOptions['rules'],
    teams: {
      red: { name: 'A', seed: 1, players: [player('10', 'Red Cap', 'T1', true), player('11', 'R2', 'T3'), player('12', 'R3', 'T2')] },
      blue: { name: 'B', seed: 4, players: [player('20', 'BlueCap', 'T1', true), player('21', 'B2', 'T3'), player('22', 'B3', 'T3')] },
    },
    captains: { redOsuId: '10', blueOsuId: '20' },
    mappool: { slots },
    streamers: [],
  });
  open = match;
  await match.start();
  const { channel, mpId } = match.getState() as { channel: string; mpId: string };
  const seat = (id: string, team: 'red' | 'blue', mods: string[] = []) =>
    irc.setPlayerReady(channel, id, true, undefined, undefined, team, mods);
  await irc.emitPlayerJoined(channel, mpId, '10', false, 'Red Cap');
  await irc.emitPlayerJoined(channel, mpId, '20', false, 'BlueCap');
  const red = (message: string) => irc.emitChat(channel, 'Red_Cap', message);
  const blue = (message: string) => irc.emitChat(channel, 'BlueCap', message);
  const said = (text: string) => irc.messages.some((row) => row.content.includes(text));
  return { irc, match, channel, mpId, seat, red, blue, said };
}

describe('higher seed', () => {
  it('chooses without a roll', async () => {
    const { red, blue, said, match } = await draft({ protectsPerTeam: 0, bansPerTeam: 1 });
    expect(said('!roll')).toBe(false);
    expect(said('A has the higher seed')).toBe(true);
    await blue('first pick');
    expect(match.getState().phase).toBe('roll_choice');
    await red('first ban');
    expect(match.getState().phase).toBe('drafting');
  });
});

describe('tier bans', () => {
  it('close a map to the rival tier, apart from the map bans, and are undone in order', async () => {
    const { red, blue, said, irc } = await draft({
      protectsPerTeam: 0, bansPerTeam: 1, firstTo: 2, banOrder: 'abba', tierBan: { tier: 'T1', perTeam: 1 },
    });
    await red('first ban');
    await blue('!ban NM1');
    expect(said('It is the turn of A')).toBe(true);
    await red('!ban NM1');
    expect(said('NM1: closed to the T1 of B')).toBe(true);
    await red('!undo');
    expect(said('Undid player ban NM1 (red)')).toBe(true);
    await red('!ban NM1');
    await blue('!ban NM2');
    // A map used for a tier ban can no longer be banned.
    await red('!ban NM1');
    expect(said('Slot not available: NM1')).toBe(true);
    await red('!ban HD1');
    await blue('!ban NM1');
    expect(irc.messages.filter((row) => row.content === 'Slot not available: NM1')).toHaveLength(2);
  });

  it('do not let the map start while the closed tier is in the lobby', async () => {
    const { red, blue, said, seat, irc, channel } = await draft({
      protectsPerTeam: 0, bansPerTeam: 0, firstTo: 2, tierBan: { tier: 'T1', perTeam: 1 },
    });
    await red('first ban');
    await red('!ban NM1');
    await blue('!ban NM2');
    for (const id of ['10', '11']) seat(id, 'red');
    for (const id of ['20', '21']) seat(id, 'blue');
    await blue('!pick NM1');
    expect(said('BlueCap cannot play NM1')).toBe(true);
    expect(irc.commands).not.toContain('!mp start 5');
    await irc.emitPlayerLeft(channel, '1', '20', 'BlueCap');
    seat('22', 'blue');
    await blue('!start');
    expect(irc.commands).toContain('!mp start 5');
  });
});

describe('blind protects', () => {
  const preset = { protectsPerTeam: 1, bansPerTeam: 1, blindProtects: true };

  it('are sent in private and shown together', async () => {
    const { red, irc, said, match } = await draft(preset);
    await red('first protect');
    await red('!protect NM1');
    expect(said('in a private message.')).toBe(true);
    await irc.emitChat('refbot', 'Red_Cap', '!protect NM2');
    await irc.emitChat('refbot', 'Red_Cap', '!protect NM1');
    await irc.emitChat('refbot', 'R2', '!protect HD1');
    expect(irc.messages).toContainEqual({ channel: 'Red_Cap', content: 'Saved: NM1 (1/1).' });
    expect(irc.messages.some((row) => row.channel.startsWith('#') && row.content.includes('NM1'))).toBe(false);
    await irc.emitChat('refbot', 'BlueCap', 'nm1');
    expect(said('Protects — A: NM1 | B: NM1')).toBe(true);
    await red('!ban NM1');
    expect(said('Slot not available: NM1')).toBe(true);
    await red('!undo');
    expect(said('Undid protect NM1 (red), NM1 (blue).')).toBe(true);
    expect(match.getState().phase).toBe('drafting');
  });

  it('go on with what arrived when the time is over', async () => {
    const { red, irc, said } = await draft(preset, { timers: { draftActionSec: 1 } as never });
    await red('first protect');
    await irc.emitChat('refbot', 'Red_Cap', '!protect NM1');
    await new Promise((resolve) => setTimeout(resolve, 1_100));
    expect(said('Protects — A: NM1 | B: (none)')).toBe(true);
    expect(said('A | 0 - 0 | B // Bo')).toBe(true);
    expect(said(', A your first ban please')).toBe(true);
  });
});

describe('lineup by tier', () => {
  it('names what is missing, and a tie one map away goes to the tiebreaker', async () => {
    const { red, blue, said, seat, irc, channel, mpId, match } = await draft(
      { protectsPerTeam: 0, bansPerTeam: 0, firstTo: 2 },
      { lineupTiers: [{ name: 'T1', min: 0, max: 1 }, { name: 'T3', min: 1, max: null }] },
    );
    seat('10', 'red');
    seat('12', 'red');
    seat('20', 'blue');
    seat('21', 'blue');
    await red('!pick NM1');
    await red('!start');
    const missing = irc.messages.filter((row) => row.content === 'Lineup: A needs 1 more T3.');
    expect(missing.length).toBeGreaterThan(0);
    expect(irc.commands).not.toContain('!mp start 5');
    seat('11', 'red');
    await red('!start');
    expect(irc.commands).toContain('!mp start 5');

    await irc.emitMatchFinished(channel, mpId, [{ osuId: '10', score: 2, team: 'red' }, { osuId: '20', score: 1, team: 'blue' }]);
    await blue('!pick NM2');
    await irc.emitMatchFinished(channel, mpId, [{ osuId: '10', score: 1, team: 'red' }, { osuId: '20', score: 2, team: 'blue' }]);
    expect(match.getState()).toMatchObject({ phase: 'tb_mandatory', score: { red: 1, blue: 1 } });
    expect(said('we are going to tiebreaker')).toBe(true);
    await irc.emitMatchFinished(channel, mpId, [{ osuId: '10', score: 5, team: 'red' }, { osuId: '20', score: 2, team: 'blue' }]);
    expect(match.getState()).toMatchObject({ phase: 'finished', score: { red: 2, blue: 1 } });
  });
});

it('playing short-handed does not skip the tiers; staff can force the start', async () => {
  const { red, seat, irc, match } = await draft(
    { protectsPerTeam: 0, bansPerTeam: 0, firstTo: 1 },
    { lineupMode: 'flexible', lineupTiers: [{ name: 'T3', min: 1, max: null }] },
  );
  seat('10', 'red');
  for (const id of ['20', '21']) seat(id, 'blue');
  await red('!pick NM1');
  await red('!start');
  await red('!continue');
  expect(irc.messages.some((row) => row.content === 'Lineup: A needs 1 more T3.')).toBe(true);
  expect(irc.commands).not.toContain('!mp start 5');
  await match.dispatch({ type: 'referee_override_start' });
  expect(irc.commands).toContain('!mp start 5');
});

it('uses the multipliers of the map over the ones of the match', async () => {
  const { red, seat, irc, channel, mpId, match } = await draft(
    { protectsPerTeam: 0, bansPerTeam: 0, firstTo: 1 },
    { modMultipliers: { HD: 1.1, EZ: 1.5 } },
    [slot('FM1', '1', { freemod: true, modMultipliers: { EZHD: 2 } })],
  );
  const totals: Record<string, number> = {};
  match.on('score', ({ mapScores }) => { for (const row of mapScores) totals[row.osuId] = row.score; });
  for (const id of ['10', '11']) seat(id, 'red');
  for (const id of ['20', '21']) seat(id, 'blue');
  await red('!pick FM1');
  await irc.emitMatchFinished(channel, mpId, [
    { osuId: '10', score: 100, team: 'red', mods: ['EZ', 'HD', 'NF'] },
    { osuId: '20', score: 100, team: 'blue', mods: ['EZ'] },
  ]);
  expect(totals).toMatchObject({ 10: 200, 20: 150 });
});

describe('second ban phase', () => {
  const preset = (first: 'last_map_loser' | 'same') => ({
    protectsPerTeam: 0, bansPerTeam: 0, firstTo: 3, secondBan: { afterPicks: 1, bansPerTeam: 1, first },
  });
  const slots = [
    slot('NM1', '1'), slot('NM2', '2'), slot('HD1', '3'), slot('HR1', '4'), slot('TB', '9', { tiebreaker: true }),
  ];

  it('splits the picks around a ban phase, and skips it when no pick would follow', () => {
    const ids = (firstTo: number) => classicDraftPreset({ ...preset('same'), firstTo }).draftScript!.map((row) => row.id);
    expect(ids(3)).toEqual(['picks_before_ban', 'second_ban', 'picks']);
    expect(ids(1)).toEqual(['picks']);
  });

  it('starts with whoever the map result names, and picks keep alternating', async () => {
    const { red, blue, said, seat, irc, match, channel, mpId } = await draft(preset('last_map_loser'), {}, slots);
    await red('first pick');
    await red('!pick NM1');
    for (const id of ['10', '11']) seat(id, 'red');
    for (const id of ['20', '21']) seat(id, 'blue');
    await match.dispatch({ type: 'start' });
    await irc.emitMatchFinished(channel, mpId, [
      { osuId: '10', score: 900, team: 'red' }, { osuId: '20', score: 100, team: 'blue' },
    ]);
    await red('!ban NM2');
    expect(said('It is the turn of B')).toBe(true);
    await blue('!ban NM2');
    await blue('!undo');
    expect(said('Undid ban NM2 (blue)')).toBe(true);
    await blue('!ban NM2');
    await red('!ban HD1');
    await red('!pick HR1');
    await blue('!pick HR1');
    expect(match.getState().phase).toBe('playing');
    expect(said('pick HR1 (blue)')).toBe(true);
  });
});
