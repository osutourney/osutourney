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

async function room(resume?: CreateMatchRefereeOptions['resume'], irc?: FakeBanchoIrcClient) {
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
    referees: [{ osuId: '99', username: 'Head Ref' }],
    resume,
  });
  open.push(match);
  await match.start();
  const { channel, mpId } = match.getState() as { channel: string; mpId: string };
  const say = (user: string) => (message: string) => client.emitChat(channel, user, message);
  return {
    irc: client, match, channel, mpId,
    red: say('RedCap'), blue: say('BlueCap'), staff: say('Head_Ref'), stranger: say('Somebody'),
    said: (text: string) => client.messages.some((row) => row.content.includes(text)),
    finish: (red: number, blue: number) => client.emitMatchFinished(channel, mpId, [
      { osuId: '10', score: red, team: 'red' }, { osuId: '20', score: blue, team: 'blue' },
    ]),
  };
}

async function picking() {
  const game = await room();
  await game.irc.emitPlayerJoined(game.channel, game.mpId, '10', false, 'RedCap');
  await game.irc.emitPlayerJoined(game.channel, game.mpId, '20', false, 'BlueCap');
  await game.red('first ban');
  await game.red('!ban NM1');
  await game.blue('!ban NM2');
  return game;
}

describe('!panic', () => {
  it('gives the staff the room from the start', async () => {
    const game = await room();
    expect(game.irc.addrefs.map((row) => row.target)).toContain('99');
  });

  it('is only for players and staff of the match', async () => {
    const game = await picking();
    await game.stranger('!panic');
    expect(game.match.getSnapshot().held).toBe(false);
    await game.blue('!panic');
    expect(game.match.getSnapshot()).toMatchObject({ held: true, heldBy: 'BlueCap' });
  });

  it('stays quiet until the staff gives the room back', async () => {
    const game = await picking();
    await game.red('!panic');
    await game.blue('!pick HD1');
    expect(game.match.getState().phase).toBe('drafting');
    await game.red('!bot');
    expect(game.match.getSnapshot().held).toBe(true);
    await game.staff('!bot');
    await game.blue('!pick HD1');
    expect(game.match.getState().phase).toBe('playing');
  });

  it('counts a map that ended while it was stopped', async () => {
    const game = await picking();
    await game.blue('!pick HD1');
    await game.match.dispatch({ type: 'referee_override_start' });
    await game.staff('!panic');
    await game.finish(9, 1);
    expect(game.match.getState().score).toEqual({ red: 0, blue: 0 });
    await game.staff('!bot');
    expect(game.match.getState()).toMatchObject({ phase: 'drafting', score: { red: 1, blue: 0 } });
  });

  it('takes the score of the maps people played by hand', async () => {
    const game = await picking();
    await game.blue('!pick HD1');
    await game.red('!panic');
    await game.red('!score 3 0');
    expect(game.match.getState().score).toEqual({ red: 0, blue: 0 });
    await game.staff('!score 1 0');
    await game.staff('!bot');
    expect(game.match.getState()).toMatchObject({ phase: 'drafting', score: { red: 1, blue: 0 } });
  });

  it('closes the match the staff finished', async () => {
    const game = await picking();
    let finished = false;
    game.match.on('finished', () => { finished = true; });
    await game.staff('!panic');
    await game.staff('!score 3 1');
    await game.staff('!bot');
    expect(finished).toBe(true);
  });

  it('is still stopped after another worker takes over', async () => {
    const first = await picking();
    await first.red('!panic');
    const snapshot = JSON.parse(JSON.stringify(first.match.getSnapshot()));
    await first.match.detach();
    const next = await room({ mpId: first.mpId, channel: first.channel, snapshot }, first.irc);
    await next.blue('!pick HD1');
    expect(next.match.getState().phase).toBe('drafting');
    await next.staff('!bot');
    await next.blue('!pick HD1');
    expect(next.match.getState().phase).toBe('playing');
  });
});
