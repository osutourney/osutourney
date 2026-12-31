/**
 * The file the streaming client imports: the tournament setup plus one match. Its shape is the
 * client's (`version: 1`), so names here follow it rather than ours.
 */
import { z } from 'zod';

const side = z.enum(['left', 'right']);
const team = z.object({ side, teamId: z.string(), teamName: z.string() });

const multiplierRule = z.object({
  mods: z.array(z.string()).min(1),
  match: z.literal('containsAll'),
  multiplier: z.number().positive(),
});

const draftPhase = z.object({ pattern: z.array(z.enum(['first', 'second'])).min(1), repeat: z.boolean() });

const stage = z.object({
  id: z.string(),
  name: z.string(),
  shortName: z.string(),
  rules: z.object({
    bestOf: z.number().int().positive(),
    draft: z.object({ protect: draftPhase.optional(), ban: draftPhase.optional(), pick: draftPhase }),
    scoring: z.object({ modMultipliers: z.array(multiplierRule), rounding: z.literal('floor') }),
  }),
  mappools: z.array(z.object({
    id: z.string(),
    name: z.string(),
    maps: z.array(z.object({
      id: z.string(),
      beatmapId: z.number().int(),
      slot: z.string(),
      modPool: z.string(),
      multiplierRulesOverride: z.array(multiplierRule).optional(),
    })),
    tiebreakerMapId: z.string().optional(),
  })),
});

const playedPlayer = z.object({
  osuId: z.number().int(),
  username: z.string(),
  side,
  teamId: z.string(),
  score: z.object({ raw: z.number(), adjusted: z.number() }),
  multiplier: z.number(),
  /** `null`: osu! did not give it, or the map was saved before we kept it. */
  accuracyPercent: z.number().nullable(),
  maxCombo: z.number().nullable(),
  hitResults: z.object({
    count300: z.number(), count100: z.number(), count50: z.number(), misses: z.number(),
  }).nullable(),
  mods: z.array(z.string()),
});

/** The fixed data of the tournament; the client runs the match on top of it. */
export const streamingSetupSchema = z.object({
  version: z.literal(1),
  config: z.object({
    tournament: z.object({ name: z.string(), acronym: z.string() }),
    players: z.array(z.object({ osuId: z.number().int() })),
    teams: z.array(z.object({
      id: z.string(), name: z.string(), roster: z.array(z.number().int()), logoPath: z.string().nullable(),
    })),
    stages: z.array(stage),
  }),
});

export type StreamingSetup = z.infer<typeof streamingSetupSchema>;

export const streamingExportSchema = streamingSetupSchema.extend({
  match: z.object({
    config: z.object({
      id: z.string(),
      stageId: z.string(),
      mappoolId: z.string(),
      sides: z.object({ left: z.object({ teamId: z.string() }), right: z.object({ teamId: z.string() }) }),
      draftSetup: z.object({
        firstSide: z.object({ protect: side.optional(), ban: side.optional(), pick: side.optional() }),
      }),
    }),
    status: z.enum(['draft', 'playing', 'finished']),
    draftActions: z.array(z.object({
      id: z.string(),
      type: z.enum(['protect', 'ban', 'pick']),
      by: team,
      mapId: z.string(),
      createdAt: z.string().nullable(),
    })),
    activeMap: z.null(),
    playedMaps: z.array(z.object({
      id: z.string(),
      map: z.object({ mapId: z.string(), beatmapId: z.number().int(), slot: z.string() }),
      selection: z.object({ type: z.enum(['pick', 'tiebreaker']), by: team.nullable() }).nullable(),
      winner: team.nullable(),
      teams: z.record(side, z.object({
        teamId: z.string(), teamName: z.string(), rawScore: z.number(), adjustedScore: z.number(),
      })),
      players: z.array(playedPlayer),
      resultSource: z.enum(['live', 'import']),
      startedAt: z.string().nullable(),
      finishedAt: z.string().nullable(),
    })),
  }),
});

export type StreamingExport = z.infer<typeof streamingExportSchema>;
