import { afterEach, describe, expect, it } from 'vitest';
import { classicDraftPreset } from '../src/draft/presets.js';
import { createBanchoIrcClient } from '../src/irc/client.js';
import type { FakeBanchoIrcClient } from '../src/irc/fake-client.js';
import { createMatchReferee, type MatchReferee } from '../src/referee/match-referee.js';
import type { CreateMatchRefereeOptions } from '../src/referee/types.js';

const slot = (name: string, beatmapId: string, extra: object = {}) => ({
  slot: name, beatmapId, mods: [], unbannable: false, unprotectable: false, tiebreaker: false, ...extra,
});

const open: MatchReferee[] = [];
afterEach(async () => { for (const match of open.splice(0)) await match.close(); });

async function referee(resume?: CreateMatchRefereeOptions['resume'], irc?: FakeBanchoIrcClient) {
  const client = irc ?? await createBanchoIrcClient({ fake: true }) as FakeBanchoIrcClient;
  const match = createMatchReferee(client, {
    lobbyName: 'T',
    rules: {
      ...classicDraftPreset({ protectsPerTeam: 0, bansPerTeam: 1, firstTo: 3 }),
      format: 'team_match', playersPerSide: 1, warmups: false, rollOutcome: 'higher_seed_chooses', optionalTb: false,
    } as CreateMatchRefereeOptions['rules'],
    teams: {
      red: { name: 'A', seed: 1, players: [{ osuId: '10', username: 'RedCap', isCaptain: true }] },
      blue: { name: 'B', seed: 4, players: [{ osuId: '20', username: 'BlueCap', isCaptain: true }] },
    },
    captains: { redOsuId: '10', blueOsuId: '20' },
    mappool: { slots: [slot('NM1', '1'), slot('NM2', '2'), slot('HD1', '3'), slot('HR1', '4'), slot('TB', '9', { tiebreaker: true })] },
    streamers: [],
    resume,
  });
  open.push(match);
  await match.start();
  const { channel, mpId } = match.getState() as { channel: string; mpId: string };
  return {
    irc: client, match, channel, mpId,
    red: (message: string) => client.emitChat(channel, 'RedCap', message),
    blue: (message: string) => client.emitChat(channel, 'BlueCap', message),
    said: (text: string) => client.messages.some((row) => row.content.includes(text)),
  };
}

async function drafted() {
  const game = await referee();
  await game.irc.emitPlayerJoined(game.channel, game.mpId, '10', false, 'RedCap');
  await game.irc.emitPlayerJoined(game.channel, game.mpId, '20', false, 'BlueCap');
  await game.red('first ban');
  await game.red('!ban NM1');
  await game.blue('!ban NM2');
  return game;
}

/** The snapshot travels through the database as JSON. */
const saved = (match: MatchReferee) => JSON.parse(JSON.stringify(match.getSnapshot()));

async function takeOver(previous: Awaited<ReturnType<typeof referee>>) {
  const snapshot = saved(previous.match);
  await previous.match.detach();
  return referee({ mpId: previous.mpId, channel: previous.channel, snapshot }, previous.irc);
}

describe('a new worker takes over', () => {
  it('keeps bans and turn in the middle of the draft', async () => {
    const next = await takeOver(await drafted());
    expect(next.match.getState().phase).toBe('drafting');
    await next.red('!pick HD1');
    expect(next.said('It is the turn of B')).toBe(true);
    await next.blue('!pick NM1');
    expect(next.said('Slot not available: NM1')).toBe(true);
    await next.blue('!pick HD1');
    expect(next.match.getState().phase).toBe('playing');
  });

  it('reads the end of the map that was on, and the old referee stays out', async () => {
    const first = await drafted();
    await first.blue('!pick HD1');
    await first.match.dispatch({ type: 'referee_override_start' });
    const next = await takeOver(first);
    expect(next.irc.commands.filter((row) => row === '!mp map 3')).toHaveLength(1);
    await next.irc.emitMatchFinished(next.channel, next.mpId, [
      { osuId: '10', score: 1, team: 'red' }, { osuId: '20', score: 2, team: 'blue' },
    ]);
    expect(next.match.getState().score).toEqual({ red: 0, blue: 1 });
    expect(first.match.getState().score).toEqual({ red: 0, blue: 0 });
  });

  it('asks for the scores that were pending', async () => {
    const first = await drafted();
    await first.blue('!pick HD1');
    await first.irc.emitMatchFinished(first.channel, first.mpId, []);
    const next = await takeOver(first);
    expect(next.match.getSnapshot().awaitingScoreApply).toBe(true);
    await next.match.dispatch({ type: 'score.apply', scores: [{ osuId: '10', score: 5 }, { osuId: '20', score: 2 }] });
    expect(next.match.getState().score).toEqual({ red: 1, blue: 0 });
  });
});

describe('fair play', () => {
  it('plays a tied map again instead of giving it to red', async () => {
    const game = await drafted();
    await game.blue('!pick HD1');
    await game.irc.emitMatchFinished(game.channel, game.mpId, [
      { osuId: '10', score: 7, team: 'red' }, { osuId: '20', score: 7, team: 'blue' },
    ]);
    expect(game.match.getState()).toMatchObject({ phase: 'playing', score: { red: 0, blue: 0 } });
    expect(game.said('Tie (7 - 7)')).toBe(true);
  });

  it('gives nobody a map whose scores never came', async () => {
    const game = await drafted();
    await game.blue('!pick HD1');
    await game.irc.emitMatchFinished(game.channel, game.mpId, []);
    await game.match.dispatch({ type: 'score.apply', scores: [] });
    expect(game.match.getState().score).toEqual({ red: 0, blue: 0 });
    expect(game.said('No scores received')).toBe(true);
  });

  it('asks each command in its turn and phase', async () => {
    const game = await referee();
    await game.irc.emitPlayerJoined(game.channel, game.mpId, '10', false, 'RedCap');
    await game.irc.emitPlayerJoined(game.channel, game.mpId, '20', false, 'BlueCap');
    // Whoever picks first leaves the first ban to the rival.
    await game.red('first pick');
    await game.red('!ban NM1');
    expect(game.said('It is the turn of B')).toBe(true);
    await game.blue('!protect NM1');
    expect(game.said('it is time to ban')).toBe(true);
    await game.blue('!ban NM1');
    await game.red('!ban NM2');
    await game.blue('!pick HD1');
    expect(game.match.getState().phase).toBe('drafting');
    await game.red('!pick HD1');
    expect(game.match.getState().phase).toBe('playing');
  });
});

it('ignores a roll that a player wrote by hand', async () => {
  const irc = await createBanchoIrcClient({ fake: true }) as FakeBanchoIrcClient;
  const match = createMatchReferee(irc, {
    lobbyName: 'T',
    rules: {
      ...classicDraftPreset({ protectsPerTeam: 0, bansPerTeam: 0, firstTo: 2 }),
      format: 'team_match', playersPerSide: 1, warmups: false,
    } as CreateMatchRefereeOptions['rules'],
    teams: {
      red: { name: 'A', players: [{ osuId: '10', username: 'RedCap', isCaptain: true }] },
      blue: { name: 'B', players: [{ osuId: '20', username: 'BlueCap', isCaptain: true }] },
    },
    mappool: { slots: [slot('NM1', '1')] },
    streamers: [],
  });
  open.push(match);
  await match.start();
  const { channel, mpId } = match.getState() as { channel: string; mpId: string };
  await irc.emitPlayerJoined(channel, mpId, '10', false, 'RedCap');
  await irc.emitPlayerJoined(channel, mpId, '20', false, 'BlueCap');
  await irc.emitChat(channel, 'RedCap', 'RedCap rolled 100 point(s)');
  await irc.emitChat(channel, 'BanchoBot', 'RedCap rolled 10 point(s)');
  await irc.emitChat(channel, 'BanchoBot', 'BlueCap rolled 50 point(s)');
  expect(irc.messages.some((row) => row.content === 'A 10 – 50 B.')).toBe(true);
});
