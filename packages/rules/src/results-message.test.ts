import { describe, expect, it } from 'vitest';
import { matchReport, type MatchReportInput } from './match-report.js';
import { changedMessageTemplate, renderMessage } from './message-templates.js';
import type { DraftSide, DraftStep, NodeDraft } from './node-draft.js';
import {
  DISCORD_MESSAGE_MAX, renderResultsMessage, resultsMessage,
} from './results-message.js';

const PICKS: Array<[DraftSide, string, DraftSide]> = [['blue', 'NM2', 'red'], ['red', 'DT1', 'blue']];

function draft(): NodeDraft {
  const phases: Omit<DraftStep, 'index'>[] = [
    { type: 'protect', side: 'red', status: 'done' },
    { type: 'ban', side: 'blue', status: 'done' },
    ...PICKS.flatMap<Omit<DraftStep, 'index'>>(([side, , winner]) => [
      { type: 'pick', side, status: 'done' },
      { type: 'play', side: winner, status: 'done' },
    ]),
  ];
  return {
    rules: { bestOf: 9 },
    phases: phases.map((phase, index) => ({ ...phase, index })),
    protects: [{ side: 'red', slot: 'NM5' }],
    bans: [{ side: 'blue', slot: 'HD2' }],
    picks: PICKS.map(([side, slot]) => ({ side, slot })),
    score: { red: 5, blue: 1 },
    status: 'finished',
  };
}

const input: MatchReportInput = {
  title: 'SH2',
  stage: 'Round of 64',
  number: 8,
  home: 'Aqui & Polistin',
  away: 'Treesnaga',
  url: 'https://site.test/m/8',
  mpLink: 'https://osu.ppy.sh/community/matches/1',
  streams: ['https://twitch.tv/x'],
  draft: draft(),
  games: [
    { slot: 'NM2', red: 819_044, blue: 560_384 },
    { slot: 'DT1', red: 995_213, blue: 1_119_801 },
  ],
  staff: [
    { role: 'referee', name: 'Ref', avatarUrl: 'https://a.test/r.png' },
    { role: 'caster', name: 'Cas', avatarUrl: 'https://a.test/c.png' },
  ],
};

describe('results message', () => {
  it('draws the pasted message', () => {
    expect(resultsMessage(input)).toBe([
      '### [SH2 Round of 64 - Match 8](<https://site.test/m/8>)',
      '🟥 **Aqui & Polistin** `5 : 1` **Treesnaga** 🟦',
      'Best of 9 · 🟥 **Aqui & Polistin** takes the match',
      '[osu! match](<https://osu.ppy.sh/community/matches/1>)',
      '[Stream](<https://twitch.tv/x>)',
      '```',
      '🟥 protect NM5',
      '🟦 ban     HD2',
      '🟦 pick    NM2  819,044 –   560,384  🟥 +258,660  1-0',
      '🟥 pick    DT1  995,213 – 1,119,801  🟦 +124,588  1-1',
      '```',
      'Closest game: `DT1`, decided by 124,588 points',
      'Caster: Cas',
      'Referee: Ref',
      '-# SH2 - Round of 64',
    ].join('\n'));
  });

  it('leaves out what is not known', () => {
    const text = resultsMessage({ home: 'A', away: 'B' });
    expect(text).toBe('🟥 **A** vs **B** 🟦');
  });

  it('never formats or pings from a team name', () => {
    expect(resultsMessage({ home: '@everyone **x**', away: 'B' })).not.toMatch(/@everyone|[^\\]\*\*x/);
  });

  it('stays under the limit of a message and of an embed', () => {
    const games = Array.from({ length: 80 }, (_, index) => ({ slot: `NM${index}`, red: 1_000_000, blue: 900_000 }));
    const long: MatchReportInput = { ...input, draft: null, games };
    expect(resultsMessage(long).length).toBeLessThanOrEqual(DISCORD_MESSAGE_MAX);
    expect(resultsMessage(long)).toContain('NM79');
    const { embeds } = renderResultsMessage(matchReport(long));
    expect(embeds[0]!.description!.length).toBeLessThanOrEqual(4096);
    expect(embeds[0]!.description).toContain('NM79');
  });

  it('heads the embed with the referee avatar, in the edition colour unless asked', () => {
    const [embed] = renderResultsMessage(matchReport(input), undefined, { color: '#112233' }).embeds;
    expect(embed).toMatchObject({
      color: 0x112233, url: input.url, footer: { text: 'SH2 - Round of 64' },
      author: { name: 'Referee: Ref', icon_url: 'https://a.test/r.png' },
    });
    expect(JSON.stringify(embed)).not.toContain('c.png');
    expect(renderResultsMessage(matchReport(input), { color: 'winner' }).embeds[0]!.color).toBe(0xed4245);
  });

  it('renders Discord times in text and fields, and pings only a role of the template', () => {
    const at = new Date('2027-01-02T03:04:05Z');
    const message = renderMessage(
      { content: '<@&5> {{name}}', title: '{{time}}', description: '{{time}} · {{missing}}\n{{timeRelative}}' },
      { name: '<@&9>', time: at, timeRelative: at },
    );
    expect(message.embeds[0]).toMatchObject({
      title: '2027-01-02 03:04 UTC', description: '<t:1798859045:F>\n<t:1798859045:R>',
    });
    expect(message.allowed_mentions.roles).toEqual(['5']);
    expect(changedMessageTemplate('lifecycle', 'en', { color: 'edition', footer: 'x' })).toEqual({ footer: 'x' });
  });
});
