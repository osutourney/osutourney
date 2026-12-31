import { describe, expect, it } from 'vitest';
import {
  announcementText,
  availableMapSlots,
  banOrdinalWord,
  draftChatPrompt,
  formatBanchoLobbyName,
  mapWinnersFromScores,
  matchLiveStateText,
  modsForSlot,
  mpCommands,
  mpForfeitBlock,
  mpLinkFor,
  mpMapBlock,
  mpSetupBlock,
  resultsCopypasta,
  scheduleText,
  startingSoonText,
  streamTitle,
} from './referee-helpers.js';

describe('mp commands', () => {
  it('builds single-line commands and strips newlines from user input', () => {
    expect(mpCommands.make('OT: (A)\n vs (B)')).toBe('!mp make OT: (A) vs (B)');
    expect(mpCommands.set()).toBe('!mp set 2 3 2');
    expect(mpCommands.invite('Some Player')).toBe('!mp invite Some_Player');
    expect(mpCommands.start(10)).toBe('!mp start 10');
    expect(mpCommands.password()).toBe('!mp password');
  });

  it('maps slots to mods', () => {
    expect(modsForSlot('NM2')).toEqual(['NF']);
    expect(modsForSlot('HD1')).toEqual(['HD', 'NF']);
    expect(modsForSlot('FM3')).toBe('freemod');
    expect(modsForSlot('TB1')).toBe('freemod');
  });

  it('builds the setup, map and forfeit blocks', () => {
    expect(mpSetupBlock({
      lobbyName: 'OT: (A) vs (B)', settings: { size: 6 }, referees: ['Ref'], players: ['P1', 'P2'],
    })).toBe([
      '!mp make OT: (A) vs (B)', '!mp set 2 3 6', '!mp password', '!mp addref Ref', '!mp invite P1', '!mp invite P2',
    ].join('\n'));
    expect(mpMapBlock({ beatmapId: 123, slot: 'HD1', timerSeconds: 90 }))
      .toBe('!mp map 123 0\n!mp mods HD NF\n!mp timer 90');
    expect(mpMapBlock({ beatmapId: 5, slot: 'FM1' })).toBe('!mp map 5 0\n!mp mods Freemod');
    expect(mpForfeitBlock({ winner: 'A', loser: 'B' })).toContain('!mp close');
  });
});

describe('Spodai naming & draft chat', () => {
  it('formats Bancho lobby names like Spodai', () => {
    expect(formatBanchoLobbyName({ abbreviation: 'OBTT7', home: 'Red Fox', away: 'Blue Wave' }))
      .toBe('OBTT7: (Red Fox) vs (Blue Wave)');
  });

  it('builds protect / ban / pick prompts', () => {
    expect(draftChatPrompt({
      kind: 'protect', team: 'Alpha', home: 'Alpha', away: 'Beta',
    })).toBe('Alpha | 0 - 0 | Beta, Alpha you may protect a map (this means it cannot be banned later)');
    expect(draftChatPrompt({
      kind: 'ban', team: 'Alpha', home: 'Alpha', away: 'Beta', banOrdinal: 1,
    })).toBe('Alpha | 0 - 0 | Beta, Alpha your first ban please');
    expect(draftChatPrompt({
      kind: 'ban', team: 'Beta', home: 'Alpha', away: 'Beta', banOrdinal: 2,
      homeScore: 2, awayScore: 1, bestOf: 9,
    })).toBe('Alpha | 2 - 1 | Beta // Bo9, Beta your second ban please');
    expect(banOrdinalWord(3)).toBe('next');
    expect(draftChatPrompt({
      kind: 'pick',
      team: 'Alpha',
      home: 'Alpha',
      away: 'Beta',
      homeScore: 1,
      awayScore: 1,
      bestOf: 5,
      pickSeconds: 120,
    })).toBe('Alpha | 1 - 1 | Beta // Bo5, Alpha you have 120 seconds to pick a map');
  });
});

describe('stream text', () => {
  const input = { tournament: 'Cup', stage: 'Semis', home: 'A', away: 'B', eventLabel: 'Showmatch', streamUrl: 'https://twitch.tv/x', when: 'Dec 5, 14:00 UTC' };
  it('builds the title and announcement', () => {
    expect(streamTitle(input)).toBe('Cup | Semis\nShowmatch: (A) vs (B)');
    expect(announcementText(input)).toContain('Currently livestreaming match from round Semis (Showmatch)');
    expect(announcementText(input)).toContain('**A vs B**');
    expect(announcementText(input)).toContain('https://twitch.tv/x');
  });

  it('includes seeds in titles but keeps plain names available for templates', () => {
    expect(streamTitle({ ...input, homeSeed: 1, awaySeed: 8 })).toBe(
      'Cup | Semis\nShowmatch: (#1 A) vs (#8 B)',
    );
    expect(announcementText({ ...input, homeSeed: 1, awaySeed: 8 })).toContain('**#1 A vs #8 B**');
  });

  it('honours a custom stream title template', () => {
    expect(
      streamTitle({
        ...input,
        homeSeed: 2,
        templates: { streamTitle: '{tournament} — {home} vs {away}' },
      }),
    ).toBe('Cup — #2 A vs B');
  });

  it('builds a starting-soon Discord ping', () => {
    expect(startingSoonText({ ...input, inLabel: '15 minutes', inviteHint: 'Invites in 10 minutes.' }))
      .toContain('starting in 15 minutes');
  });
});

describe('match live state', () => {
  it('builds Spodai pick / score lines', () => {
    expect(matchLiveStateText({
      home: 'Team 13',
      away: 'Schedule Angels',
      homeScore: 1,
      awayScore: 1,
      nextPick: 'Team 13',
      bestOf: 5,
      pickSeconds: 90,
    })).toBe(
      'Team 13 | 1 - 1 | Schedule Angels // Bo5, Team 13 you have 90 seconds to pick a map',
    );
  });

  it('filters used pool slots', () => {
    expect(availableMapSlots({
      poolSlots: ['NM1', 'NM2', 'HD1', 'TB'],
      usedSlots: ['NM1', 'hd1'],
    })).toEqual(['NM2', 'TB']);
  });
});

describe('results copypasta', () => {
  it('lists protects, bans, rundown (informative maps included) and the mp link', () => {
    const text = resultsCopypasta({
      home: 'A', away: 'B', homeScore: 2, awayScore: 0, winner: 'A', mpLink: mpLinkFor(99),
      stage: 'RO16', matchId: 12,
      protects: [{ team: 'A', map: 'NM1' }],
      bans: [{ team: 'B', map: 'HD1' }],
      maps: [
        { slot: 'NM2', pickedBy: 'A', winner: 'A', scores: { home: 1000, away: 900 } },
        { slot: 'TB1', winner: 'B', informative: true },
      ],
    });
    expect(text).toContain('**RO16:** Match 12');
    expect(text).toContain('**A** :red_circle: | 2 - 0 | :blue_circle: **B**');
    expect(text).toContain('- A: NM1');
    expect(text).toContain('- B: HD1');
    expect(text).toContain('1. NM2 [picked by A] - A (1,000 - 900)');
    expect(text).toContain('2. TB1 - B _(informative)_');
    expect(text).toContain('MP link: <https://osu.ppy.sh/community/matches/99>');
  });
});

describe('schedule text', () => {
  it('groups by day and skips empty days', () => {
    const text = scheduleText({
      title: 'Round of 16',
      footer: 'Times in UTC',
      groups: [
        { label: 'Saturday', rows: [{ time: '18:00', home: 'A', away: 'B', referee: 'Ref', stream: 'https://t.tv/x' }] },
        { label: 'Sunday', rows: [] },
        { label: 'Monday', rows: [{ time: '19:30', home: 'C', away: 'D' }] },
      ],
    });
    expect(text).toBe([
      '**Round of 16**', '', '**Saturday**', '18:00 | A vs B - ref: Ref - <https://t.tv/x>',
      '', '**Monday**', '19:30 | C vs D', '', '_Times in UTC_',
    ].join('\n'));
  });

  it('returns an empty string without matches', () => {
    expect(scheduleText({ footer: 'x', groups: [] })).toBe('');
  });
});
describe('mapWinnersFromScores', () => {
  const map = (index: number, team_id: number, osuBeatmapId: number, won: boolean) => ({ index, team_id, osuBeatmapId, won });
  it('gives each map to its winner and keeps the last play', () => {
    const winners = mapWinnersFromScores([
      map(0, 1, 100, true), map(0, 2, 100, false), map(1, 1, 200, false), map(1, 2, 200, true),
      map(2, 1, 100, false), map(2, 2, 100, true),
    ], 1, '2');
    expect([...winners]).toEqual([[100, 'blue'], [200, 'blue']]);
  });
  it('leaves out ties and maps without an id', () => {
    expect(mapWinnersFromScores([
      map(0, 1, 100, true), map(0, 2, 100, true), { index: 1, team_id: 1, won: true }, null,
    ], 1, 2).size).toBe(0);
  });
});
