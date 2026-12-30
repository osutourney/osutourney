/**
 * What every product operation answers, audits and leaves in the database. Needs a real Postgres.
 */
import { createDb, type Database } from '@osutourney/database';
import { domainEvents } from '@osutourney/database/audit';
import { bracketNodes, brackets, lobbies, matches, rounds } from '@osutourney/database/competition';
import { editions } from '@osutourney/database/edition';
import { users } from '@osutourney/database/identity';
import { beatmaps, mappools } from '@osutourney/database/mappool';
import { scheduleRequests, teamSheets, teamWorkspaces, userAvailabilities } from '@osutourney/database/product';
import { players, teamInvites, teams } from '@osutourney/database/roster';
import { divisions, tournaments } from '@osutourney/database/tournament';
import {
  hasAvailability, listOpenTimeProposals, listUserAvailabilities, productResourceParent, readScheduleRequest,
  readWorkspace, updateWorkspace,
} from '@osutourney/product';
import { asc, eq, getTableName, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { productUnderTest } from './product-under-test.fixture.js';

const url = process.env.TEST_DATABASE_URL;

const WATCHED = [
  teams, players, teamInvites, teamSheets, teamWorkspaces, userAvailabilities, scheduleRequests, lobbies, matches,
  domainEvents,
];

const TOKENS = new Set(['token', 'joinToken']);
const DAY = 86_400_000;

/** Clocks and random ids change between runs; nothing else may. */
function stable(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value ?? null, (key, entry) => {
    if (key === 'franchise_id' && entry != null) return '<franchise>';
    if (typeof entry !== 'string') return entry;
    if (TOKENS.has(key)) return '<token>';
    if (/^[0-9a-f]{24}$/.test(entry)) return '<item>';
    if (key === 'slug') return entry.replace(/-[0-9a-f]{6}$/, '-<random>');
    if (/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(entry) && Math.abs(Date.parse(entry) - Date.now()) < DAY) return '<now>';
    return entry;
  }));
}

async function seed(db: Database) {
  await db.execute(sql`truncate tournaments, users, domain_events restart identity cascade`);
  await db.insert(users).values([
    { osuId: '11', username: 'captain', discordId: 'd1', avatarUrl: 'a1' },
    { osuId: '22', username: 'mate', discordId: 'd2' },
    { osuId: '33', username: 'free', discordId: 'd3' },
    { osuId: '44', username: 'outsider', discordId: 'd4' },
    { osuId: '55', username: 'rival', discordId: 'd5' },
    { osuId: '66', username: 'extra', discordId: 'd6' },
    { osuId: '77', username: 'nodiscord' },
    { osuId: '88', username: 'staffed', discordId: 'd8' },
  ]);
  await db.insert(tournaments).values({ main_guild_id: '1', name: 'Cup', shortName: 'CUP' });
  const edition = { tournament_id: 1, gamemode: 'osu', teamSize: 2, teamRoster: 3 };
  await db.insert(editions).values([
    { ...edition, index: 1, name: 'First', status: 'registration', teamFormationMode: 'players' },
    { ...edition, index: 2, name: 'Second', status: 'registration', teamFormationMode: 'staff' },
  ]);
  await db.insert(divisions).values({ edition_id: 1, name: 'Open', slug: 'open' });
  await db.insert(rounds).values([
    { division_id: 1, index: 1, name: 'Qualifiers', settings: { type: 'qualifiers' } },
    { division_id: 1, index: 2, name: 'Finals', settings: { enabled: false } },
    { division_id: 1, index: 3, name: 'Semis', settings: {} },
  ]);
  await db.insert(teams).values([
    { edition_id: 1, name: 'Red', captain_id: 1 },
    { edition_id: 1, name: 'Blue', captain_id: 5 },
    { edition_id: 2, name: 'Closed', captain_id: 8 },
  ]);
  await db.insert(players).values([
    { edition_id: 1, user_id: 1, team_id: 1 },
    { edition_id: 1, user_id: 2, team_id: 1 },
    { edition_id: 1, user_id: 3 },
    { edition_id: 1, user_id: 5, team_id: 2 },
    { edition_id: 1, user_id: 6 },
    { edition_id: 1, user_id: 7 },
    { edition_id: 2, user_id: 8, team_id: 3 },
    { edition_id: 2, user_id: 3 },
  ]);
  await db.insert(mappools).values([
    { edition_id: 1, round_id: 1, name: 'Qualifier pool', published: true },
    { edition_id: 1, round_id: 2, name: 'Finals pool' },
  ]);
  await db.insert(beatmaps).values([
    { mappool_id: 1, osuBeatmapId: 500, slot: 'NM1', index: 0, title: 'One', artist: 'A' },
    { mappool_id: 1, osuBeatmapId: 501, slot: 'HD1', index: 1, metadata: { bpm: 180, coverUrl: 'c' } },
    { mappool_id: 2, osuBeatmapId: 600, slot: 'NM1', index: 0, title: 'Secret' },
  ]);
  await db.insert(brackets).values({ division_id: 1, name: 'Main', type: 'single_elimination' });
  await db.insert(lobbies).values([
    { edition_id: 1, round_id: 1, name: 'Q1', status: 'scheduled', settings: { max_teams: 1 } },
    { edition_id: 1, round_id: 1, name: 'Q2', status: 'scheduled', settings: {} },
    { edition_id: 1, round_id: 1, name: 'Old', status: 'closed', settings: {} },
    { edition_id: 1, round_id: 3, name: 'Semi lobby', status: 'scheduled', settings: {} },
    { edition_id: 1, name: 'Loose', status: 'scheduled', settings: {} },
  ]);
  await db.insert(bracketNodes).values([
    { bracket_id: 1, round_id: 3, index: 0, state: { home_team_id: 1, away_team_id: 2 } },
    { bracket_id: 1, round_id: 3, index: 1, state: { home_team_id: 1, away_team_id: 2, winner_team_id: 1 } },
    { bracket_id: 1, round_id: 3, index: 2, state: { home_team_id: 1 } },
  ]);
  await db.insert(lobbies).values([
    { edition_id: 1, round_id: 3, name: 'M1', status: 'scheduled', settings: { bracket_node_id: 1 } },
    { edition_id: 1, round_id: 3, name: 'M2', status: 'closed', settings: { bracket_node_id: 3 } },
  ]);
  await db.insert(matches).values({ edition_id: 1, round_id: 3, lobby_id: 6, bracket_node_id: 1 });
}

type Step = [string, () => unknown];

describe.skipIf(!url)('product operations (real Postgres)', () => {
  let db: Database;
  let effects: unknown[];
  const make = () => productUnderTest(
    db,
    async (entry) => { effects.push({ audit: stable(entry) }); },
    async (notice) => { effects.push({ notice: stable(notice) }); },
  );

  beforeEach(async () => {
    if (!/_test(\?|$)/.test(url!)) throw new Error('TEST_DATABASE_URL must point to a *_test database');
    db ??= createDb(`${url!}?client_min_messages=warning`);
    await seed(db);
    effects = [];
  });

  async function rows() {
    const found = new Map<string, string>();
    for (const table of WATCHED) {
      for (const row of await db.select().from(table).orderBy(asc(table.id))) {
        found.set(`${getTableName(table)}#${row.id}`, JSON.stringify(row));
      }
    }
    return found;
  }

  async function answer(run: () => unknown) {
    try {
      return { ok: stable(await run()) };
    } catch (error) {
      const failure = error as { domainKind?: string; code?: string; message: string };
      return { refused: failure.message, kind: failure.domainKind, code: failure.code };
    }
  }

  /** Runs each step and notes its answer or refusal, its audit entries and the rows it changed. */
  async function record(steps: Step[]) {
    let before = await rows();
    for (const [name, run] of steps) {
      effects = [];
      const result = await answer(run);
      const audited = effects;
      const after = await rows();
      const written = Object.fromEntries([...after].filter(([key, row]) => before.get(key) !== row)
        .map(([key, row]) => [key, stable(JSON.parse(row))]));
      const removed = [...before.keys()].filter((key) => !after.has(key));
      before = after;
      expect({ ...result, effects: audited, written, removed }).toMatchSnapshot(name);
    }
  }

  const sheetRow = async (id: number) => (await db.select().from(teamSheets).where(eq(teamSheets.id, id)))[0];

  it('creates, links and lists team sheets', async () => {
    const { product } = make();
    await record([
      ['ensure', () => product.ensureTeamSheet(1)],
      ['ensure again', () => product.ensureTeamSheet(1)],
      ['ensure named', () => product.ensureTeamSheet(1, 'practice')],
      ['from round', () => product.ensureTeamSheetFromRound(1, 1)],
      ['from hidden pool', () => product.ensureTeamSheetFromRound(1, 2)],
      ['from round without pool', () => product.ensureTeamSheetFromRound(1, 3)],
      ['from no round', () => product.ensureTeamSheetFromRound(1, 99)],
      ['from no team', () => product.ensureTeamSheetFromRound(99, 1)],
      ['from another edition', () => product.ensureTeamSheetFromRound(3, 1)],
      ['sync', () => product.syncTeamSheetsForTeam(1)],
      ['sync no team', () => product.syncTeamSheetsForTeam(99)],
      ['hidden sheet', () => product.ensureTeamSheet(1, '2')],
      ['list', () => product.listTeamSheets(1)],
      ['list no team', () => product.listTeamSheets(99)],
      ['edition sheets', () => product.listEditionSheets(1)],
      ['edition without teams', () => product.listEditionSheets(99)],
      ['get', () => product.getTeamSheet(1)],
      ['get hidden', () => product.getTeamSheet(4)],
      ['get missing', () => product.getTeamSheet(99)],
      ['view', () => product.viewTeamSheet(1)],
      ['view missing', () => product.viewTeamSheet(99)],
    ]);
  });

  it('edits a sheet', async () => {
    const { product } = make();
    await product.ensureTeamSheet(1);
    await record([
      ['upsert', () => product.upsertTeamSheet(1, 'default', {
        lineup: [{ beatmap_id: 1 }, { beatmap_id: 3 }], comforts: { '1:1': 3, '1:3': 4 }, votes: [{ beatmap_id: 3 }],
        marks: [], comments: [], scores: [{ beatmap_id: 3, score: 1 }], meta: { beatmaps: [{ id: 3 }] }, published: true,
      })],
      ['upsert new name', () => product.upsertTeamSheet(1, 'other', {})],
      ['patch list', () => product.patchSheetField(1, 'votes', [{ beatmap_id: 1 }])],
      ['patch meta', () => product.patchSheetField(1, 'meta', { note: 'x' })],
      ['patch unknown', () => product.patchSheetField(1, 'nope', 1)],
      ['patch missing', () => product.patchSheetField(99, 'votes', [])],
      ['vote', () => product.upsertSheetVote(1, { player_id: 1, beatmap_id: 1, vote: 'like' } as never)],
      ['mark', () => product.upsertSheetMark(1, { beatmap_id: 1, mark: 'like' } as never)],
      ['comment', () => product.upsertSheetComment(1, { player_id: 1, beatmap_id: 1, comment: 'gg' })],
      ['comfort', () => product.upsertSheetComfort(1, { player_id: 1, beatmap_id: 2, comfort: 8 })],
      ['lineup', () => product.upsertSheetLineupEntry(1, {
        beatmap_id: 2, beatmapSlot: 'HD1', beatmapTitle: 't', starter_player_ids: [1],
      })],
      ['vote missing', () => product.upsertSheetVote(99, { player_id: 1, beatmap_id: 1 })],
      ['field', () => product.getSheetField(1, 'comforts')],
      ['field missing', () => product.getSheetField(99, 'votes')],
      ['create round', () => product.createSheetRound(1, { name: 'r' })],
      ['rounds', () => product.listSheetRounds(1)],
      ['create beatmap', () => product.createSheetBeatmap(1, { id: 1 })],
      ['beatmaps', () => product.listSheetBeatmaps(1)],
      ['readers', () => product.setReaders(1, [2, 3])],
      ['join link', () => product.createJoinLink(1)],
      ['join link missing', () => product.createJoinLink(99)],
      ['stored', () => sheetRow(1)],
    ]);
  });

  it('suggests lineups and imports scores', async () => {
    const { product } = make();
    const { workspace } = await product.ensureEditionTeamWorkspace(1, 1);
    const sheet = await product.ensureTeamSheet(1, 'practice');
    const pool = await product.ensureTeamSheetFromRound(1, 1);
    const games = [
      { id: 1, beatmap_id: 500, scores: [{ user_id: '11', score: 900 }, { user_id: '44', score: 1 }] },
      { id: 2, beatmap_id: 600, scores: [{ user_id: '22', score: 800, accuracy: 0.9, mods: ['HD'] }] },
      { id: 3, scores: [{ user_id: '22', score: 700 }] },
    ];
    const without = (value: unknown) => JSON.parse(JSON.stringify(value, (key, entry) =>
      (key === 'importedAt' ? undefined : entry)));
    await record([
      ['no maps', async () => without(await product.generateLineups(sheet.id))],
      ['round maps', () => product.bulkAddRoundBeatmaps(workspace.id, 1, [1, 2])],
      ['import', () => product.importTeamSheetScores(sheet.id, { payload: { match: { id: 9 }, games } })],
      ['import again', () => product.importTeamSheetScores(sheet.id, {
        payload: { match: { id: 10 }, games: [games[2]] }, replace: true, beatmapIds: [2], osuMatchUrl: 'https://osu/10',
      })],
      ['import invalid', () => product.importTeamSheetScores(sheet.id, { payload: {} })],
      ['import missing', () => product.importTeamSheetScores(99, { payload: { match: { id: 9 }, games } })],
      ['lineups', () => product.generateLineups(sheet.id)],
      ['lineups of a pool', () => product.generateLineups(pool.id, { rosterCap: 1 })],
      ['lineups of one map', () => product.generateLineups(pool.id, { beatmap_id: 2 })],
      ['lineups of another map', () => product.generateLineups(pool.id, { beatmap_id: 3 })],
      ['lineups without roster', async () => product.generateLineups((await product.ensureTeamSheet(3, '1')).id)],
      ['lineups missing', () => product.generateLineups(99)],
    ]);
  });

  it('opens and configures workspaces', async () => {
    const { product } = make();
    await record([
      ['ensure edition team', () => product.ensureEditionTeamWorkspace(1, 1)],
      ['ensure edition team again', () => product.ensureEditionTeamWorkspace(1, 2)],
      ['no team', () => product.ensureEditionTeamWorkspace(1, 3)],
      ['not registered', () => product.ensureEditionTeamWorkspace(1, 4)],
      ['ensure', () => product.ensureWorkspace(2, 'blue')],
      ['ensure again', () => product.ensureWorkspace(2, 'other')],
      ['standalone', () => product.createStandaloneWorkspace(4, {
        name: ' Solo Sheet! ', team_size: 1, team_roster: 2, win_condition: 'score_v2', invite_user_id: 6,
      } as never)],
      ['standalone self invite', () => product.createStandaloneWorkspace(4, {
        name: '!!!', team_size: 1, team_roster: 2, win_condition: 'score_v2', invite_user_id: 4,
        default_map_slots: ['NM'], qualifier_map_slots: ['HD'], appearance: { a: 1 },
      } as never)],
      ['mine', () => product.listMyWorkspaces(4)],
      ['mine as player', () => product.listMyWorkspaces(2)],
      ['nothing mine', () => product.listMyWorkspaces(7)],
      ['get', () => product.getWorkspace(1)],
      ['get missing', () => product.getWorkspace(99)],
      ['by team', () => product.getWorkspaceByTeam(1)],
      ['by team without', () => product.getWorkspaceByTeam(3)],
      ['prep', () => product.patchWorkspacePrep(1, { 1: { a: 1 } })],
      ['prep missing', () => product.patchWorkspacePrep(99, {})],
      ['sheet', () => product.getWorkspaceSheet(1)],
      ['save sheet', () => product.upsertWorkspaceSheet(1, { title: 'T', beatmap_ids: [1] })],
      ['save sheet partly', () => product.upsertWorkspaceSheet(1, {})],
      ['sheet after', () => product.getWorkspaceSheet(1)],
      ['sheet missing', () => product.getWorkspaceSheet(99)],
      ['team icon', () => product.updateTeamIcon(1, 'i.png')],
      ['icon of no team', () => product.updateTeamIcon(99, null)],
      ['general', () => product.patchWorkspaceGeneral(1, {
        name: 'Crimson', slug: 'crimson', iconUrl: 'w.png', settings: { members: [9], appearance: { b: 2 } },
      })],
      ['general settings only', () => product.patchWorkspaceGeneral(1, { settings: { appearance: { c: 3 } } })],
      ['general missing', () => product.patchWorkspaceGeneral(99, {})],
      ['workspace icon', () => product.updateWorkspaceIcon(1, null)],
      ['normalize nothing', () => product.normalizeWorkspaceIfNeeded(1)],
      ['legacy settings', async () => {
        await updateWorkspace(db, 2, { settings: {
          rounds: [{ id: 'q', name: 'Q', beatmaps: [{ id: 1, comfort: 3, votes: [] }] }], scores: [{ score: 1 }],
        } });
      }],
      ['normalize', () => product.normalizeWorkspaceIfNeeded(2)],
      ['normalize missing', () => product.normalizeWorkspaceIfNeeded(99)],
    ]);
  });

  it('handles invites, links and captaincy', async () => {
    const { product } = make();
    const { workspace } = await product.ensureEditionTeamWorkspace(1, 1);
    const id = workspace.id;
    let token = '';
    const link = async () => {
      const made = await product.createWorkspaceJoinLink(id);
      token = made.token;
      return made;
    };
    await record([
      ['resolve id', () => product.resolveUserId({ user_id: 3 })],
      ['resolve discord', () => product.resolveUserId({ discord_id: ' d3 ' })],
      ['resolve nothing', () => product.resolveUserId({})],
      ['resolve unknown', () => product.resolveUserId({ discord_id: 'zz' })],
      ['invite', () => product.createInvite(id, { discord_id: 'd3', invited_by: 1 })],
      ['invite again', () => product.createInvite(id, { user_id: 3, invited_by: 1 })],
      ['invite self', () => product.createInvite(id, { user_id: 1, invited_by: 1 })],
      ['invite without discord', () => product.createInvite(id, { user_id: 7, invited_by: 1 })],
      ['invite expired', () => product.createInvite(id, { user_id: 4, invited_by: 1, expiresAt: new Date('2000-01-01') })],
      ['invite for a full team', () => product.createInvite(id, { user_id: 6, invited_by: 1 })],
      ['request', () => product.createInvite(id, { user_id: 5, invited_by: 1 })],
      ['invite missing', () => product.createInvite(99, { user_id: 3, invited_by: 1 })],
      ['invites', () => product.listInvites(id)],
      ['invites missing', () => product.listInvites(99)],
      ['accept', () => product.acceptInvite(id, 3)],
      ['accept answered', () => product.acceptInvite(id, 3)],
      ['accept expired', () => product.acceptInvite(id, 4)],
      ['accept full', () => product.acceptInvite(id, 6)],
      ['accept from another team', () => product.acceptInvite(id, 5)],
      ['accept own request', async () => {
        await db.update(teamInvites).set({ invited_by: 7 }).where(eq(teamInvites.user_id, 7));
        return product.acceptInvite(id, 7);
      }],
      ['accept missing', () => product.acceptInvite(id, 8)],
      ['decline', () => product.declineInvite(id, 6)],
      ['decline again', () => product.declineInvite(id, 6)],
      ['decline missing workspace', () => product.declineInvite(99, 6)],
      ['remove player', () => product.removeMember(id, 3)],
      ['remove guest', () => product.removeMember(id, 9)],
      ['remove from missing', () => product.removeMember(99, 3)],
      ['captain outsider', () => product.transferCaptain(1, 4)],
      ['captain mate', () => product.transferCaptain(1, 2)],
      ['no link', () => product.getWorkspaceJoinLink(id)],
      ['link', link],
      ['read link', () => product.getWorkspaceJoinLink(id)],
      ['open wrong token', () => product.acceptWorkspaceOpenToken('nope', 3)],
      ['open as player of another team', () => product.acceptWorkspaceOpenToken(token, 5)],
      ['open unregistered', () => product.acceptWorkspaceOpenToken(token, 4)],
      ['open full', () => product.acceptWorkspaceOpenToken(token, 6)],
      ['open as member', () => product.acceptWorkspaceOpenToken(token, 2)],
      ['open with room', async () => {
        await db.update(players).set({ team_id: null }).where(eq(players.user_id, 3));
        return product.acceptWorkspaceOpenToken(token, 6);
      }],
      ['revoke', () => product.revokeWorkspaceJoinLink(id)],
      ['open revoked', () => product.acceptWorkspaceOpenToken(token, 3)],
      ['expired link', async () => {
        await updateWorkspace(db, id, { settings: { joinLink: { token: 'old', expiresAt: '2000-01-01T00:00:00Z' } } });
        return product.acceptWorkspaceOpenToken('old', 3);
      }],
      ['closed edition', async () => {
        const closed = await product.ensureWorkspace(3, 'closed');
        await product.createInvite(closed.id, { user_id: 3, invited_by: 8 });
        await db.update(players).set({ team_id: null }).where(eq(players.user_id, 3));
        return product.acceptInvite(closed.id, 3);
      }],
    ]);
  });

  it('prepares rounds and maps', async () => {
    const { product } = make();
    const { workspace } = await product.ensureEditionTeamWorkspace(1, 1);
    const solo = await product.createStandaloneWorkspace(4, {
      name: 'Solo', team_size: 1, team_roster: 2, win_condition: 'score_v2',
    } as never);
    const linked = workspace.id;
    await record([
      ['round', () => product.upsertRound(linked, { round_id: 1, name: 'Q' })],
      ['hidden round', () => product.upsertRound(linked, { round_id: 2, name: 'F' })],
      ['unnumbered on edition', () => product.upsertRound(linked, { name: 'X' })],
      ['add', () => product.addBeatmapToRound(linked, 1, 1)],
      ['add hidden', () => product.addBeatmapToRound(linked, 1, 3)],
      ['bulk', () => product.bulkAddRoundBeatmaps(linked, 1, [1, 2])],
      ['bulk hidden', () => product.bulkAddRoundBeatmaps(linked, 1, [2, 3])],
      ['details', () => product.updateRoundBeatmap(linked, 1, 1, {
        notes: 'n', prep: { a: 1 }, title: 't', slot: 'NM1', cover: 'c', artist: 'a', difficulty: 'd',
        rankingMetric: 'score', enableFreeMod: true,
      } as never)],
      ['rounds', () => product.listRounds(linked)],
      ['remove', () => product.removeBeatmapFromRound(linked, 1, 1)],
      ['delete', () => product.deleteRound(linked, 1)],
      ['rounds missing', () => product.listRounds(99)],
      ['own round', () => product.upsertRound(solo.id, { name: 'A' })],
      ['own round edited', () => product.upsertRound(solo.id, { round_id: 1, notes: 'n' })],
      ['osu map', () => product.addOsuBeatmapToRound(solo.id, 1, { osu_beatmap_id: 456, slot: 'NM1', title: 'Song' })],
      ['replace osu map', () => product.addOsuBeatmapToRound(solo.id, 1, { osu_beatmap_id: 789, replaces_beatmap_id: 456, slot: 'HD1' })],
      ['replace missing', () => product.addOsuBeatmapToRound(solo.id, 1, { osu_beatmap_id: 1, replaces_beatmap_id: 456, slot: 'HD1' })],
      ['osu map no round', () => product.addOsuBeatmapToRound(solo.id, 9, { osu_beatmap_id: 456, slot: 'NM1' })],
      ['osu map on edition', () => product.addOsuBeatmapToRound(linked, 1, { osu_beatmap_id: 456, slot: 'NM1' })],
      ['edition map on own sheet', () => product.addBeatmapToRound(solo.id, 1, 1)],
      ['import own match', () => product.importTeamSheetScores(solo.sheets[0]!.id, {
        payload: { match: { id: 1 }, games: [{ id: 1, beatmap_id: 789, scores: [{ user_id: '44', score: 5 }] }] },
      }).then((result) => ({ imported: result.imported, skipped: result.skipped }))],
    ]);
  });

  it('keeps availability', async () => {
    const { product } = make();
    const weekly = [{ weekday: 1, slots: [{ startTime: '18:00', endTime: '20:00', status: 'available' }] }];
    const range = { from: '2031-05-05', to: '2031-05-07' };
    await record([
      ['weekly', () => product.upsertWeekly({ user_id: 1, timezone: 'America/Mexico_City', weekly } as never)],
      ['weekly again', () => product.upsertWeekly({ user_id: 1, weekly: [] } as never)],
      ['weekly edition', () => product.upsertWeekly({ user_id: 1, edition_id: 1, weekly } as never)],
      ['mine', () => product.getMine(1)],
      ['mine of edition', () => product.getMine(1, 1)],
      ['global', () => product.getGlobalOrLegacyMine(1)],
      ['legacy', async () => {
        await product.upsertWeekly({ user_id: 2, edition_id: 1, weekly } as never);
        return product.getGlobalOrLegacyMine(2);
      }],
      ['nothing', () => product.getGlobalOrLegacyMine(3)],
      ['overrides', () => product.setDateOverrides(1, 1, { '2031-05-05': [] })],
      ['day', () => product.upsertDayOverride(1, 1, {
        date: '2031-05-06', slots: [{ startTime: '10:00', endTime: '12:00', status: 'negotiable' }],
      })],
      ['delete day', () => product.deleteDayOverride(1, 1, '2031-05-05')],
      ['another user', () => product.deleteDayOverride(1, 2, '2031-05-06')],
      ['missing', () => product.setDateOverrides(99, 1, {})],
      ['calendar', () => product.myCalendar({ user_id: 1, ...range })],
      ['edition calendar', () => product.myCalendar({ user_id: 1, edition_id: 1, viewTimezone: 'UTC', ...range })],
      ['team calendar', () => product.teamCalendar({ team_id: 1, ...range })],
      ['team calendar sized', () => product.teamCalendar({ team_id: 1, teamSize: 1, viewTimezone: 'America/Lima', ...range })],
      ['calendar no team', () => product.teamCalendar({ team_id: 99, ...range })],
      ['has general', () => hasAvailability(db, 1, 1)],
      ['has none', () => hasAvailability(db, 3, 1)],
      ['of users', () => listUserAvailabilities(db, 1, [1, 2])],
      ['of nobody', () => listUserAvailabilities(db, 1, [])],
    ]);
  });

  it('seats teams in qualifier lobbies', async () => {
    const { product, lobbies: seats } = make();
    const join = (lobby_id: number, user_id: number, team_id?: number) => () =>
      product.joinQualifierLobbyDirect({ edition_id: 1, lobby_id, user_id, team_id });
    const move = (lobby_id: number, user_id: number) => () =>
      product.switchQualifierLobbyDirect({ edition_id: 1, lobby_id, user_id, from_lobby_id: 99 });
    await record([
      ['join', join(1, 1)],
      ['join again', join(1, 1)],
      ['full', join(1, 5)],
      ['twice', join(2, 1)],
      ['closed', join(3, 5)],
      ['not qualifier', join(4, 5)],
      ['no round', join(5, 5)],
      ['bracket lobby', join(6, 5)],
      ['missing lobby', join(99, 5)],
      ['no team', join(2, 3)],
      ['named team of another', join(2, 3, 1)],
      ['named team of another edition', join(2, 1, 3)],
      ['named own team', join(2, 5, 2)],
      ['switch', move(2, 1)],
      ['switch to same', move(2, 1)],
      ['switch to closed', move(3, 1)],
      ['switch without team', move(2, 3)],
      ['team for', () => seats.teamFor(1, 1)],
      ['team for none', () => seats.teamFor(1, 3)],
      ['containing', () => seats.containing(1, 1)],
      ['containing none', () => seats.containing(2, 3)],
      ['direct switch', () => seats.switch({ edition_id: 1, lobby_id: 1, team_id: 1 })],
      ['direct join elsewhere', () => seats.join({ edition_id: 1, lobby_id: 2, team_id: 1 })],
      ['direct join', () => seats.join({ edition_id: 1, lobby_id: 1, team_id: 1 })],
    ]);
  });

  it('asks for times and lobbies', async () => {
    const { product } = make();
    const at = '2031-05-01T18:00:00.000Z';
    const ask = (input: Record<string, unknown>) => () => product.createScheduleRequest(
      { edition_id: 1, requested_by: 1, payload: {}, ...input } as never,
    );
    const bracket = { kind: 'bracket_propose_time', payload: { schedule_at: at } };
    await record([
      ['proposal', ask(bracket)],
      ['proposal without time', ask({ kind: 'bracket_propose_time' })],
      ['proposal bad time', ask({ kind: 'bracket_propose_time', payload: { schedule_at: 'soon' } })],
      ['proposal decided', ask({ ...bracket, payload: { schedule_at: at, bracket_node_id: 2 } })],
      ['proposal of others', ask({ ...bracket, team_id: 3 })],
      ['proposal not playing', ask({ ...bracket, requested_by: 3 })],
      ['lobby request', ask({ kind: 'qualifier_propose_lobby', requested_by: 5, payload: { schedule_at: at, name: 'Mine' } })],
      ['lobby wrong round', ask({ kind: 'qualifier_propose_lobby', payload: { schedule_at: at, round_id: 3 } })],
      ['lobby without time', ask({ kind: 'qualifier_propose_lobby' })],
      ['join request', ask({ kind: 'qualifier_join', payload: { lobby_id: 2 } })],
      ['switch request', ask({ kind: 'qualifier_switch_lobby', payload: { lobby_id: 1 } })],
      ['unsupported', ask({ kind: 'other' })],
      ['all', () => product.listScheduleRequests(1)],
      ['seen by rival', () => product.listScheduleRequestsForUser(1, 5)],
      ['seen by free', () => product.listScheduleRequestsForUser(1, 3)],
      ['seen by outsider', () => product.listScheduleRequestsForUser(1, 4)],
      ['open proposals', () => listOpenTimeProposals(db, 1)],
      ['read one', () => readScheduleRequest(db, 1)],
      ['approve unaccepted', () => product.approveScheduleRequest(1, {})],
      ['accept by requester', () => product.peerAcceptScheduleRequest(1, 1)],
      ['accept by mate', () => product.peerAcceptScheduleRequest(1, 2)],
      ['accept lobby request', () => product.peerAcceptScheduleRequest(2, 1)],
      ['accept missing', () => product.peerAcceptScheduleRequest(99, 5)],
      ['accept', () => product.peerAcceptScheduleRequest(1, 5, 'ok')],
      ['accept twice', () => product.peerAcceptScheduleRequest(1, 5)],
      ['approve', () => product.approveScheduleRequest(1, { staff: 'yes' })],
      ['approve twice', () => product.approveScheduleRequest(1, {})],
      ['approve new lobby', () => product.approveScheduleRequest(2, {})],
      ['approve join', () => product.approveScheduleRequest(3, {})],
      ['approve switch', () => product.approveScheduleRequest(4, {})],
      ['approve unsupported', () => product.approveScheduleRequest(5, {})],
      ['approve missing', () => product.approveScheduleRequest(99, {})],
      ['reject', () => product.rejectScheduleRequest(5, { why: 'no' })],
      ['reject resolved', () => product.rejectScheduleRequest(5, {})],
      ['reject approved', () => product.rejectScheduleRequest(1, {})],
      ['reject missing', () => product.rejectScheduleRequest(99, {})],
    ]);
  });

  it('applies one of two simultaneous changes', async () => {
    const { product } = make();
    const settled = async (work: Array<Promise<unknown>>) => (await Promise.allSettled(work))
      .map((result) => result.status).sort();
    const join = (user_id: number) => product.joinQualifierLobbyDirect({ edition_id: 1, lobby_id: 1, user_id });
    expect(await settled([join(1), join(5)])).toMatchSnapshot('last spot');
    await product.createScheduleRequest({
      edition_id: 1, requested_by: 1, kind: 'qualifier_propose_lobby', payload: { schedule_at: '2031-05-01T18:00:00Z' },
    } as never);
    const approve = () => product.approveScheduleRequest(1, {});
    expect(await settled([approve(), approve()])).toMatchSnapshot('approval');
    expect((await db.select({ name: lobbies.name }).from(lobbies)).length).toMatchSnapshot('lobbies');
    const ws = await product.ensureWorkspace(1, 'red');
    await Promise.all([product.patchWorkspacePrep(ws.id, { a: 1 }), product.patchWorkspacePrep(ws.id, { b: 2 })]);
    expect((await readWorkspace(db, ws.id))?.settings).toEqual({ prep: { a: 1, b: 2 } });
  });

  it('knows who may touch what', async () => {
    const { product, access } = make();
    const { workspace, sheet } = await product.ensureEditionTeamWorkspace(1, 1);
    await record([
      ['captain', () => access.levelOf({ kind: 'team', id: 1 }, 1)],
      ['member', () => access.levelOf({ kind: 'sheet', id: sheet.id }, 2)],
      ['stranger', () => access.levelOf({ kind: 'workspace', id: workspace.id }, 4)],
      ['context', () => access.context({ kind: 'team', id: 3 }, 8)],
      ['no team', () => access.levelOf({ kind: 'team', id: 99 }, 1)],
      ['no sheet', () => access.levelOf({ kind: 'sheet', id: 99 }, 1)],
      ['no workspace', () => access.levelOf({ kind: 'workspace', id: 99 }, 1)],
      ['parent of sheet', () => productResourceParent(db, 'teamSheet', sheet.id)],
      ['parent of workspace', () => productResourceParent(db, 'workspace', workspace.id)],
      ['parent of availability', () => productResourceParent(db, 'availability', 99)],
      ['parent of request', () => productResourceParent(db, 'scheduleRequest', 99)],
      ['read workspace', () => readWorkspace(db, workspace.id)],
    ]);
  });
});
