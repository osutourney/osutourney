import { DomainError } from '@osutourney/domain-kit';
import type {
  AddWorkspaceOsuBeatmapDto,
  UpsertWorkspaceRoundDto,
  UpdateWorkspaceRoundBeatmapDto,
} from '@osutourney/contracts/features';
import { beatmaps, rounds, type DbPair } from '@osutourney/database';
import { and, inArray } from 'drizzle-orm';
import { asArray, asObject } from '../team-sheet-fields.js';
import { nextRoundId } from '../product-support.js';
import type { WorkspaceStore } from './workspace-store.js';
import type { ProductLookups } from '../product-lookups.js';

/** Rounds and maps a team prepares in its workspace. */
export class WorkspaceRounds {
  constructor(
    private readonly db: DbPair,
    private readonly store: WorkspaceStore,
    private readonly lookups: ProductLookups,
  ) {}

  async bulkAddRoundBeatmaps(id: number, round_id: number, beatmap_ids: number[]) {
    await this.assertPublishedBeatmaps(id, beatmap_ids);
    return this.store.patchWorkspace(id, (settings) => {
      const links = asObject(settings.roundBeatmaps);
      const current = Array.isArray(links[round_id]) ? links[round_id] as unknown[] : [];
      return {
        ...settings,
        roundBeatmaps: { ...links, [round_id]: [...new Set([...current, ...beatmap_ids])] },
      };
    }, 'team_workspace.bulk_add_round_beatmaps');
  }

  /** A linked team can only add maps its edition already published. */
  private async assertPublishedBeatmaps(workspace_id: number, beatmap_ids: number[]) {
    const team = await this.lookups.team((await this.lookups.workspace(workspace_id)).team_id);
    const valid = team.edition_id == null ? [] : await this.db.dbRead.select({ id: beatmaps.id }).from(beatmaps)
      .where(and(
        inArray(beatmaps.id, beatmap_ids),
        inArray(beatmaps.mappool_id, this.lookups.publishedMappools(team.edition_id)),
      ));
    const validIds = new Set(valid.map((map) => map.id));
    if (beatmap_ids.some((beatmapId) => !validIds.has(beatmapId))) throw DomainError.notFound('Beatmap not found');
  }

  deleteRound(id: number, round_id: number) {
    return this.store.patchWorkspace(id, (settings) => {
      const rounds = Array.isArray(settings.rounds)
        ? settings.rounds.filter((entry) => asObject(entry).round_id !== round_id)
        : [];
      const links = asObject(settings.roundBeatmaps);
      const { [round_id]: _removed, ...roundBeatmaps } = links;
      const prep = asObject(settings.prep);
      const { [round_id]: _prepRemoved, ...nextPrep } = prep;
      return { ...settings, rounds, roundBeatmaps, prep: nextPrep };
    }, 'team_workspace.delete_round');
  }

  removeBeatmapFromRound(id: number, round_id: number, beatmap_id: number) {
    return this.store.patchWorkspace(id, (settings) => {
      const links = asObject(settings.roundBeatmaps);
      const current = Array.isArray(links[round_id]) ? links[round_id] as unknown[] : [];
      return {
        ...settings,
        roundBeatmaps: {
          ...links,
          [round_id]: current.filter((value) => value !== beatmap_id),
        },
      };
    }, 'team_workspace.remove_beatmap');
  }

  updateRoundBeatmap(
    id: number,
    round_id: number,
    beatmap_id: number,
    input: UpdateWorkspaceRoundBeatmapDto,
  ) {
    return this.store.patchWorkspace(id, (settings) => {
      const details = asObject(settings.roundBeatmapDetails);
      const roundDetails = asObject(details[round_id]);
      return {
        ...settings,
        roundBeatmapDetails: {
          ...details,
          [round_id]: {
            ...roundDetails,
            [beatmap_id]: {
              ...asObject(roundDetails[beatmap_id]),
              ...(input.notes === undefined ? {} : { notes: input.notes }),
              ...(input.prep ? { prep: input.prep } : {}),
              ...(input.title === undefined ? {} : { title: input.title }),
              ...(input.slot === undefined ? {} : { slot: input.slot }),
              ...(input.cover === undefined ? {} : { cover: input.cover }),
              ...(input.artist === undefined ? {} : { artist: input.artist }),
              ...(input.difficulty === undefined ? {} : { difficulty: input.difficulty }),
              ...(input.rankingMetric === undefined
                ? {}
                : { rankingMetric: input.rankingMetric }),
              ...(input.enableFreeMod === undefined
                ? {}
                : { enableFreeMod: input.enableFreeMod }),
            },
          },
        },
      };
    }, 'team_workspace.update_round_beatmap');
  }

  async listRounds(id: number) {
    const workspace = await this.store.visibleWorkspace(await this.lookups.workspace(id));
    const rounds = asObject(workspace.settings).rounds;
    return Array.isArray(rounds) ? rounds : [];
  }

  async upsertRound(id: number, input: UpsertWorkspaceRoundDto) {
    if (input.round_id === undefined) await this.assertIndependent(id);
    else {
      const hidden = await this.lookups.hiddenFromTeam((await this.lookups.workspace(id)).team_id);
      if (hidden.rounds.has(input.round_id)) throw DomainError.notFound('Round not found');
    }
    return this.store.patchWorkspace(id, (settings) => {
      const round_id = input.round_id ?? nextRoundId(settings);
      const rounds = asArray(settings.rounds);
      // An edited round keeps its place in the tabs.
      return {
        ...settings,
        rounds: rounds.some((entry) => asObject(entry).round_id === round_id)
          ? rounds.map((entry) => asObject(entry).round_id === round_id ? { ...asObject(entry), ...input, round_id } : entry)
          : [...rounds, { ...input, round_id }],
      };
    }, 'team_workspace.upsert_round');
  }

  /**
   * Without an edition there is no mappool to pick from: the osu! id is the map's id. With
   * `replaces_beatmap_id` it takes the place of that map, keeping the team's notes on it.
   */
  async addOsuBeatmapToRound(id: number, round_id: number, input: AddWorkspaceOsuBeatmapDto) {
    await this.assertIndependent(id);
    const { osu_beatmap_id, replaces_beatmap_id, ...details } = input;
    return this.store.patchWorkspace(id, (settings) => {
      if (!asArray(settings.rounds).some((entry) => asObject(entry).round_id === round_id)) {
        throw DomainError.notFound('Round not found');
      }
      const links = asObject(settings.roundBeatmaps);
      const allDetails = asObject(settings.roundBeatmapDetails);
      const roundDetails = { ...asObject(allDetails[round_id]) };
      const current = asArray(links[round_id]);
      let saved = asObject(roundDetails[osu_beatmap_id]);
      if (replaces_beatmap_id !== undefined) {
        if (!current.includes(replaces_beatmap_id)) throw DomainError.notFound('Beatmap not found');
        const { notes } = asObject(roundDetails[replaces_beatmap_id]);
        saved = notes === undefined ? {} : { notes };
        delete roundDetails[replaces_beatmap_id];
      }
      return {
        ...settings,
        roundBeatmaps: {
          ...links,
          [round_id]: [...new Set([
            ...current.map((value) => value === replaces_beatmap_id ? osu_beatmap_id : value), osu_beatmap_id,
          ])],
        },
        roundBeatmapDetails: {
          ...allDetails,
          [round_id]: {
            ...roundDetails,
            [osu_beatmap_id]: { ...saved, ...details },
          },
        },
      };
    }, 'team_workspace.add_osu_beatmap');
  }

  private async assertIndependent(id: number) {
    const team = await this.lookups.team((await this.lookups.workspace(id)).team_id);
    if (team.edition_id != null) throw DomainError.invalid('This Team sheet follows an edition: use its rounds and mappools');
  }

  async addBeatmapToRound(id: number, round_id: number, beatmap_id: number) {
    await this.assertPublishedBeatmaps(id, [beatmap_id]);
    return this.store.patchWorkspace(id, (settings) => {
      const links = asObject(settings.roundBeatmaps);
      const current = Array.isArray(links[round_id]) ? links[round_id] as unknown[] : [];
      return { ...settings, roundBeatmaps: { ...links, [round_id]: [...new Set([...current, beatmap_id])] } };
    }, 'team_workspace.add_beatmap');
  }
}
