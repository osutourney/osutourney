import { randomUUID } from 'node:crypto';
import type { AuditRecorder } from '@osutourney/audit';
import type {
  CreateRevealDto, RevealTemplate, SearchRevealsDto, SlideSeed, UpdateRevealDto, UpdateRevealSlideDto,
} from '@osutourney/contracts';
import { beatmaps, matches, matchScores, players, playerScores, revealSlides, reveals, teams, users, type DbPair } from '@osutourney/database';
import { and, asc, eq, ilike, inArray } from 'drizzle-orm';
import { buildSeedBreakdownSnapshot } from './seed-breakdown.js';
import { DomainError } from '@osutourney/domain-kit';

export * from './seed-breakdown.js';

export function slideSeedsFromBeatmaps(
  maps: Array<typeof beatmaps.$inferSelect>,
): SlideSeed[] {
  return maps.map((map) => ({
    type: 'beatmap',
    title: [map.slot, map.title].filter(Boolean).join(' — '),
    content: {
      beatmap_id: map.id,
      osuBeatmapId: map.osuBeatmapId,
      slot: map.slot,
      artist: map.artist,
      difficulty: map.difficulty,
      mapper: map.mapper,
      mods: map.mods,
      metadata: map.metadata,
    },
    durationSeconds: null,
  }));
}

type Team = typeof teams.$inferSelect;
type Player = typeof players.$inferSelect;

export function slideSeedsFromTemplate(
  template: RevealTemplate,
  reveal: typeof reveals.$inferSelect,
  teamRows: Team[],
  playerRows: Player[],
  extras?: {
    maps?: Array<typeof beatmaps.$inferSelect>;
    schedule?: Array<{ id: number; status: string; scheduledAt: Date | null; home_team_id: number | null; away_team_id: number | null }>;
  },
): SlideSeed[] {
  if (template === 'Title') {
    return [{ type: 'title', title: reveal.name, content: { edition_id: reveal.edition_id }, durationSeconds: null }];
  }
  if (template === 'SeedCard') {
    return teamRows.map((team) => ({
      type: 'seed-card', title: team.name,
      content: { team_id: team.id, seed: team.seed, logoUrl: team.logoUrl },
      durationSeconds: null,
    }));
  }
  if (template === 'TeamRoster') {
    return teamRows.map((team) => ({
      type: 'team-roster', title: team.name,
      content: {
        team_id: team.id,
        players: playerRows.filter((player) => player.team_id === team.id)
          .map((player) => ({ player_id: player.id, user_id: player.user_id, rank: player.rank, badge: player.badge })),
      },
      durationSeconds: null,
    }));
  }
  if (template === 'MapPool') {
    return slideSeedsFromBeatmaps(extras?.maps ?? []);
  }
  if (template === 'Schedule') {
    const rows = extras?.schedule ?? [];
    if (rows.length === 0) {
      return [{
        type: 'schedule',
        title: `${reveal.name} — Schedule`,
        content: { matches: [] },
        durationSeconds: null,
      }];
    }
    return rows.map((match) => ({
      type: 'schedule-match',
      title: match.scheduledAt?.toISOString() ?? String(match.id),
      content: {
        match_id: match.id,
        status: match.status,
        scheduledAt: match.scheduledAt,
        home_team_id: match.home_team_id,
        away_team_id: match.away_team_id,
      },
      durationSeconds: null,
    }));
  }
  return teamRows.map((team) => ({
    type: 'seed-breakdown',
    title: team.name,
    content: {
      vista: 'seed-breakdown',
      team_id: team.id,
      /** Placeholder; service fills Nest snapshot when scores exist */
      teams: teamRows.map((row) => ({ team_id: row.id, name: row.name, seed: row.seed })),
    },
    durationSeconds: null,
  }));
}

export function exampleSlideSeeds(revealName: string): SlideSeed[] {
  return [
    { type: 'title', title: revealName, content: { example: true }, durationSeconds: 5 },
    {
      type: 'seed-card',
      title: 'Example Team',
      content: { team_id: null, seed: 1, example: true },
      durationSeconds: 8,
    },
    {
      type: 'seed-breakdown',
      title: `${revealName} — Seeds`,
      content: { vista: 'seed-breakdown', teams: [{ name: 'Example Team', seed: 1 }], example: true },
      durationSeconds: 10,
    },
  ];
}

export class RevealService {
  constructor(private readonly db: DbPair, private readonly audit: AuditRecorder) {}

  list(edition_id: number) {
    return this.db.dbRead.select().from(reveals).where(eq(reveals.edition_id, edition_id));
  }

  async search(input: SearchRevealsDto) {
    const conditions = [];
    if (input.edition_id) conditions.push(eq(reveals.edition_id, input.edition_id));
    if (input.status) conditions.push(eq(reveals.status, input.status));
    if (input.q?.trim()) conditions.push(ilike(reveals.name, `%${input.q.trim()}%`));
    const where = conditions.length === 0 ? undefined : conditions.length === 1 ? conditions[0] : and(...conditions);
    return where
      ? this.db.dbRead.select().from(reveals).where(where).orderBy(asc(reveals.name))
      : this.db.dbRead.select().from(reveals).orderBy(asc(reveals.name)).limit(100);
  }

  async getRevealWithSlides(id: number) {
    const [reveal] = await this.db.dbRead.select().from(reveals).where(eq(reveals.id, id)).limit(1);
    if (!reveal) throw DomainError.notFound('Reveal not found');
    const slides = await this.db.dbRead.select().from(revealSlides)
      .where(eq(revealSlides.reveal_id, id)).orderBy(asc(revealSlides.index));
    return { ...reveal, slides };
  }

  /** Public present “vista” lookup via settings.presentToken. */
  async getByPresentToken(token: string) {
    const rows = await this.db.dbRead.select().from(reveals);
    const reveal = rows.find((row) => {
      const settings = row.settings && typeof row.settings === 'object' && !Array.isArray(row.settings)
        ? row.settings as Record<string, unknown>
        : {};
      return settings.presentToken === token;
    });
    if (!reveal) throw DomainError.notFound('Reveal not found');
    if (reveal.status !== 'published') throw DomainError.conflict('Reveal is not published');
    return this.getRevealWithSlides(reveal.id);
  }

  async ensurePresentToken(id: number) {
    const [reveal] = await this.db.dbRead.select().from(reveals).where(eq(reveals.id, id)).limit(1);
    if (!reveal) throw DomainError.notFound('Reveal not found');
    const settings = reveal.settings && typeof reveal.settings === 'object' && !Array.isArray(reveal.settings)
      ? { ...(reveal.settings as Record<string, unknown>) }
      : {};
    if (typeof settings.presentToken === 'string' && settings.presentToken) {
      return { ...reveal, presentToken: settings.presentToken };
    }
    const presentToken = randomUUID().replace(/-/g, '').slice(0, 16);
    const [updated] = await this.db.dbWrite.update(reveals).set({
      settings: { ...settings, presentToken },
      updatedAt: new Date(),
    }).where(eq(reveals.id, id)).returning();
    return { ...updated!, presentToken };
  }

  async create(input: CreateRevealDto) {
    const [created] = await this.db.dbWrite.insert(reveals).values(input).returning();
    if (!created) throw new Error('Reveal could not be created');
    await this.audit({ action: 'reveal.create', entityType: 'reveal', entityId: String(created.id), after: created });
    return created;
  }

  async update(id: number, input: UpdateRevealDto) {
    const [before] = await this.db.dbRead.select().from(reveals).where(eq(reveals.id, id)).limit(1);
    if (!before) throw DomainError.notFound('Reveal not found');
    const [updated] = await this.db.dbWrite.update(reveals)
      .set({ ...input, updatedAt: new Date() }).where(eq(reveals.id, id)).returning();
    await this.audit({ action: 'reveal.update', entityType: 'reveal', entityId: String(id), before, after: updated });
    return updated;
  }

  async remove(id: number) {
    const [deleted] = await this.db.dbWrite.delete(reveals).where(eq(reveals.id, id)).returning();
    if (!deleted) throw DomainError.notFound('Reveal not found');
    await this.audit({ action: 'reveal.delete', entityType: 'reveal', entityId: String(id), before: deleted });
    return deleted;
  }

  async publishReveal(id: number) {
    const [before] = await this.db.dbRead.select().from(reveals).where(eq(reveals.id, id)).limit(1);
    if (!before) throw DomainError.notFound('Reveal not found');
    const [updated] = await this.db.dbWrite.update(reveals)
      .set({ status: 'published', publishedAt: new Date(), updatedAt: new Date() })
      .where(eq(reveals.id, id)).returning();
    await this.audit({ action: 'reveal.publish', entityType: 'reveal', entityId: String(id), before, after: updated });
    return updated;
  }

  async generateSlides(reveal_id: number, supplied?: SlideSeed[]) {
    const [reveal] = await this.db.dbRead.select().from(reveals).where(eq(reveals.id, reveal_id)).limit(1);
    if (!reveal) throw DomainError.notFound('Reveal not found');
    let seeds = supplied;
    if (!seeds) {
      if (!reveal.mappool_id) throw DomainError.conflict('Reveal has no mappool or slide seeds');
      const maps = await this.db.dbRead.select().from(beatmaps)
        .where(eq(beatmaps.mappool_id, reveal.mappool_id)).orderBy(asc(beatmaps.index));
      seeds = slideSeedsFromBeatmaps(maps);
    }
    const created = await this.db.dbWrite.transaction(async (tx) => {
      await tx.delete(revealSlides).where(eq(revealSlides.reveal_id, reveal_id));
      if (seeds.length === 0) return [];
      return tx.insert(revealSlides).values(seeds.map((seed, index) => ({
        reveal_id,
        index,
        ...seed,
      }))).returning();
    });
    await this.audit({ action: 'reveal.generate_slides', entityType: 'reveal', entityId: String(reveal_id), after: { count: created.length } });
    return created;
  }

  async generateSlidesFromTemplate(reveal_id: number, template: RevealTemplate) {
    const [reveal] = await this.db.dbRead.select().from(reveals).where(eq(reveals.id, reveal_id)).limit(1);
    if (!reveal) throw DomainError.notFound('Reveal not found');
    const teamRows = await this.db.dbRead.select().from(teams)
      .where(eq(teams.edition_id, reveal.edition_id)).orderBy(asc(teams.seed), asc(teams.name));
    const playerRows = teamRows.length === 0
      ? []
      : await this.db.dbRead.select().from(players).where(inArray(players.team_id, teamRows.map((team) => team.id)));
    const maps = (template === 'MapPool' || template === 'SeedBreakdown') && reveal.mappool_id
      ? await this.db.dbRead.select().from(beatmaps)
        .where(eq(beatmaps.mappool_id, reveal.mappool_id)).orderBy(asc(beatmaps.index))
      : [];
    const schedule = template === 'Schedule'
      ? await this.db.dbRead.select({
        id: matches.id,
        status: matches.status,
        scheduledAt: matches.scheduledAt,
        home_team_id: matches.home_team_id,
        away_team_id: matches.away_team_id,
      }).from(matches).where(eq(matches.edition_id, reveal.edition_id)).orderBy(asc(matches.scheduledAt))
      : [];

    if (template === 'SeedBreakdown') {
      const userIds = [...new Set(playerRows.map((player) => player.user_id))];
      const userRows = userIds.length === 0
        ? []
        : await this.db.dbRead.select().from(users).where(inArray(users.id, userIds));
      const usersById = new Map(userRows.map((user) => [user.id, user]));
      const mapIds = maps.map((map) => map.id);
      const scoreRows = mapIds.length === 0 || playerRows.length === 0
        ? []
        : await this.db.dbRead.select({
          player_id: playerScores.player_id,
          beatmap_id: matchScores.beatmap_id,
          score: playerScores.score,
        }).from(playerScores)
          .innerJoin(matchScores, eq(playerScores.match_score_id, matchScores.id))
          .where(and(
            inArray(playerScores.player_id, playerRows.map((player) => player.id)),
            inArray(matchScores.beatmap_id, mapIds),
          ));
      const seeds: SlideSeed[] = teamRows.map((team) => {
        const roster = playerRows.filter((player) => player.team_id === team.id);
        const snapshot = buildSeedBreakdownSnapshot({
          team: {
            id: team.id,
            name: team.name,
            icon: team.logoUrl,
            seed: team.seed,
            countries: Array.isArray(team.countries)
              ? team.countries.filter((value): value is string => typeof value === 'string')
              : [],
          },
          players: roster.map((player) => {
            const user = usersById.get(player.user_id);
            return {
              id: player.id,
              name: user?.username ?? String(player.user_id),
              avatar: user?.avatarUrl,
              rank: player.rank,
            };
          }),
          maps: maps.map((map) => ({ id: map.id, slot: map.slot, index: map.index })),
          scores: scoreRows
            .filter((row) => row.beatmap_id && roster.some((player) => player.id === row.player_id))
            .map((row) => ({
              playerId: row.player_id,
              beatmapId: row.beatmap_id!,
              score: row.score,
            })),
        });
        return {
          type: 'seed-breakdown',
          title: team.name,
          content: { vista: 'seed-breakdown', snapshot },
          durationSeconds: null,
        };
      });
      return this.generateSlides(reveal_id, seeds);
    }

    return this.generateSlides(
      reveal_id,
      slideSeedsFromTemplate(template, reveal, teamRows, playerRows, { maps, schedule }),
    );
  }

  async generateExampleSlides(reveal_id: number) {
    const [reveal] = await this.db.dbRead.select().from(reveals).where(eq(reveals.id, reveal_id)).limit(1);
    if (!reveal) throw DomainError.notFound('Reveal not found');
    return this.generateSlides(reveal_id, exampleSlideSeeds(reveal.name));
  }

  async updateSlide(reveal_id: number, slideId: number, input: UpdateRevealSlideDto) {
    const [slide] = await this.db.dbRead.select().from(revealSlides)
      .where(and(eq(revealSlides.id, slideId), eq(revealSlides.reveal_id, reveal_id))).limit(1);
    if (!slide) throw DomainError.notFound('Slide not found');
    const [updated] = await this.db.dbWrite.update(revealSlides).set({
      ...input,
      updatedAt: new Date(),
    }).where(eq(revealSlides.id, slideId)).returning();
    await this.audit({
      action: 'reveal.update_slide',
      entityType: 'reveal_slide',
      entityId: String(slideId),
      before: slide,
      after: updated,
    });
    return updated;
  }

  async resetSlideTemplate(reveal_id: number, slideId: number, template: RevealTemplate = 'Title') {
    const seeds = exampleSlideSeeds('Reset');
    const seed = template === 'SeedCard' ? seeds[1] : template === 'SeedBreakdown' ? seeds[2] : seeds[0];
    return this.updateSlide(reveal_id, slideId, {
      type: seed!.type,
      title: seed!.title,
      content: seed!.content,
      durationSeconds: seed!.durationSeconds,
    });
  }

  async reorderSlides(reveal_id: number, ids: number[]) {
    const existing = await this.db.dbRead.select().from(revealSlides)
      .where(eq(revealSlides.reveal_id, reveal_id));
    const existingIds = new Set(existing.map((slide) => slide.id));
    if (existing.length !== ids.length || new Set(ids).size !== ids.length || ids.some((id) => !existingIds.has(id))) {
      throw DomainError.invalid('Slide order must contain every reveal slide exactly once');
    }
    await this.db.dbWrite.transaction(async (tx) => {
      for (const [index, id] of ids.entries()) {
        await tx.update(revealSlides).set({ index: -(index + 1) }).where(eq(revealSlides.id, id));
      }
      for (const [index, id] of ids.entries()) {
        await tx.update(revealSlides).set({ index, updatedAt: new Date() }).where(eq(revealSlides.id, id));
      }
    });
    await this.audit({ action: 'reveal.reorder_slides', entityType: 'reveal', entityId: String(reveal_id), after: { ids } });
    return this.getRevealWithSlides(reveal_id);
  }
}
