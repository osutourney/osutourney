import type { AuditWriter } from '@osutourney/audit';
import { osuMatchPayloadSchema, type OsuMatchPayload } from '@osutourney/contracts/competition';
import type { CompetitionRepository, OsuMatchFetcher } from '../domain/index.js';
import { mapOsuClientMatchToPayload, mapOsuMatchToLobbyLink } from './map-osu-match.js';
import { adjustImportedScore, resolveModMultipliers } from './persist-autoref-scores.js';
import { DomainError } from '@osutourney/domain-kit';

export type ImportScoresInput = {
  /** Normalized games payload, or raw osu! client JSON (`events`). */
  payload?: OsuMatchPayload | unknown;
  /** Nest-style match id — fetch via osu client when payload absent. */
  osuMatchId?: string;
  osu_match_id?: string | number;
  /** Link-only fallback when teams/scores cannot be mapped yet. */
  linkOnly?: boolean;
};

function resolveMatchId(input: ImportScoresInput): string | undefined {
  const value = input.osuMatchId ?? input.osu_match_id;
  if (typeof value === 'number' && value > 0) return String(value);
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

/**
 * Resolve Nest client-mapped import input into a normalized `OsuMatchPayload`.
 * Accepts already-normalized `{ match, games }`, raw osu! `{ match, events }`,
 * or `{ osuMatchId }` with an optional fetcher.
 */
export async function resolveImportPayload(
  input: ImportScoresInput | OsuMatchPayload | unknown,
  fetcher?: OsuMatchFetcher,
): Promise<{ payload: OsuMatchPayload; linked?: ReturnType<typeof mapOsuMatchToLobbyLink> }> {
  if (input && typeof input === 'object' && !Array.isArray(input) && 'match' in input && 'games' in input) {
    return { payload: osuMatchPayloadSchema.parse(input) };
  }

  const body = (input && typeof input === 'object' && !Array.isArray(input)
    ? input
    : {}) as ImportScoresInput & { match?: { id?: number | number }; events?: unknown[] };
  const matchId = resolveMatchId(body)
    ?? (body.match?.id != null ? String(body.match.id) : undefined);
  let raw = body.payload;

  // Nest client shape: top-level `{ match, events }` (no nested payload).
  if (raw == null && Array.isArray(body.events) && body.match) {
    raw = { match: body.match, events: body.events };
  }

  if (raw == null && matchId) {
    if (!fetcher?.getMatch) {
      if (body.linkOnly) {
        const linked = mapOsuMatchToLobbyLink(matchId);
        return {
          payload: { match: { id: matchId }, games: [] },
          linked,
        };
      }
      throw DomainError.invalid('osu match fetcher is required when only osuMatchId is provided');
    }
    raw = await fetcher.getMatch(matchId);
  }

  if (raw == null) throw DomainError.invalid('payload or osuMatchId is required');

  if (body.linkOnly) {
    const linked = mapOsuMatchToLobbyLink(matchId ?? '0', raw);
    return {
      payload: mapOsuClientMatchToPayload(raw, matchId),
      linked,
    };
  }

  return { payload: mapOsuClientMatchToPayload(raw, matchId) };
}

export async function importOsuScores(
  repo: CompetitionRepository,
  audit: AuditWriter,
  lobbyId: number,
  payloadInput: ImportScoresInput | OsuMatchPayload | unknown,
  actor_id?: string,
  fetcher?: OsuMatchFetcher,
) {
  const { payload, linked } = await resolveImportPayload(payloadInput, fetcher);
  const parsed = osuMatchPayloadSchema.parse(payload);
  const lobby = await repo.getLobby(lobbyId);
  if (!lobby) throw DomainError.notFound('Lobby not found');
  if (typeof lobby.edition_id !== 'number') throw DomainError.conflict('Lobby has no edition');

  if (linked?.osuLobbyId) {
    await repo.patchLobby(lobbyId, { externalId: linked.osuLobbyId });
    await repo.patchLobbySettings(lobbyId, {
      osuLobbyId: linked.osuLobbyId,
      osuLobbyUrl: linked.osuLobbyUrl,
    });
  } else if (parsed.match.id != null) {
    const osuId = String(parsed.match.id);
    await repo.patchLobby(lobbyId, { externalId: osuId });
  }

  if (parsed.games.length === 0) {
    const summary = {
      lobbyId,
      matchId: null as number | null,
      osuMatchId: String(parsed.match.id),
      games: 0,
      teamTotals: {} as Record<string, number>,
      linked: linked ?? null,
    };
    await audit({
      actor_id,
      action: 'lobby.import-osu-scores',
      entityType: 'lobby',
      entityId: String(lobbyId),
      after: summary,
      metadata: { edition_id: lobby.edition_id, linkOnly: true },
    });
    return summary;
  }

  const match = await repo.ensureMatch(lobbyId);
  if (typeof match.id !== 'number') throw DomainError.conflict('Match has no id');

  const lobbySettings = lobby.settings && typeof lobby.settings === 'object'
    ? lobby.settings as Record<string, unknown>
    : {};
  // Staff may set `settings.skip_mod_multipliers: true` to import raw (then patch manually).
  const skipMultipliers = lobbySettings.skip_mod_multipliers === true;

  const players = await repo.importPlayers(lobby.edition_id);
  const playersByOsuId = new Map(players.map((player) => [player.osu_id, player]));
  const teamTotals = new Map<number, number>();

  for (const [gameIndex, game] of parsed.games.entries()) {
    const gameMods = Array.isArray(game.mods)
      ? game.mods.map(String)
      : [];
    const multipliers = resolveModMultipliers(lobbySettings, game.beatmap_id);
    const adjustedScores = game.scores.map((score) => {
      const mods = Array.isArray(score.mods) && score.mods.length
        ? score.mods.map(String)
        : gameMods;
      const raw = score.score;
      const adjusted = skipMultipliers
        ? raw
        : adjustImportedScore(raw, mods, multipliers);
      return { ...score, score: adjusted, _raw: raw, _mods: mods };
    });

    const scoresByTeam = new Map<number, typeof adjustedScores>();
    for (const score of adjustedScores) {
      const player = playersByOsuId.get(score.user_id);
      if (!player?.team_id) continue;
      const teamScores = scoresByTeam.get(player.team_id) ?? [];
      teamScores.push(score);
      scoresByTeam.set(player.team_id, teamScores);
    }

    const gameTotals = [...scoresByTeam.entries()].map(([teamId, scores]) => ({
      teamId,
      scores,
      total: scores.reduce((sum, score) => sum + score.score, 0),
    }));
    const winningTotal = Math.max(0, ...gameTotals.map((entry) => entry.total));

    const corrected = new Map<number, number>();
    const rowOf = (entry: (typeof gameTotals)[number], total: number, won: boolean) => ({
      match_id: match.id!,
      beatmap_id: null,
      index: gameIndex,
      team_id: entry.teamId,
      score: total,
      mods: game.mods ?? [],
      won,
      details: {
        osuGameId: String(game.id),
        osuBeatmapId: game.beatmap_id ? String(game.beatmap_id) : null,
        multipliersApplied: !skipMultipliers,
      },
    });
    for (const entry of gameTotals) {
      const matchScore = await repo.upsertMatchScore(rowOf(entry, entry.total, entry.total === winningTotal));
      if (typeof matchScore.id !== 'number') throw DomainError.conflict('Match score has no id');

      for (const score of entry.scores) {
        const player = playersByOsuId.get(score.user_id);
        if (!player) continue;
        const accuracy = score.accuracy === undefined
          ? null
          : Math.round(score.accuracy <= 1 ? score.accuracy * 1_000_000 : score.accuracy * 10_000);
        const current = await repo.getPlayerScore(matchScore.id, player.player_id);
        // A score corrected by staff stays, and counts instead of the one of the room.
        if ((current?.statistics as { staffOverride?: boolean } | undefined)?.staffOverride) {
          corrected.set(entry.teamId, (corrected.get(entry.teamId) ?? 0) + Number(current!.score) - score.score);
          continue;
        }
        await repo.upsertPlayerScore({
          match_score_id: matchScore.id,
          player_id: player.player_id,
          score: score.score,
          accuracy,
          combo: score.max_combo ?? null,
          statistics: {
            ...(score.statistics ?? {}),
            rawScore: score._raw,
            mods: score._mods,
            multipliersApplied: !skipMultipliers,
          },
        });
      }
    }
    const totals = gameTotals.map((entry) => entry.total + (corrected.get(entry.teamId) ?? 0));
    const best = Math.max(0, ...totals);
    for (const [index, entry] of gameTotals.entries()) {
      teamTotals.set(entry.teamId, (teamTotals.get(entry.teamId) ?? 0) + totals[index]!);
      // Written again only when a correction changed the totals of this map.
      if (corrected.size) await repo.upsertMatchScore(rowOf(entry, totals[index]!, totals[index] === best));
    }
  }

  const winningMatchTotal = Math.max(0, ...teamTotals.values());
  for (const [teamId, score] of teamTotals) {
    await repo.upsertTeamScore({
      match_id: match.id,
      team_id: teamId,
      score,
      won: score === winningMatchTotal,
      details: { osuMatchId: String(parsed.match.id), games: parsed.games.length },
    });
  }

  const summary = {
    lobbyId,
    matchId: match.id,
    osuMatchId: String(parsed.match.id),
    games: parsed.games.length,
    teamTotals: Object.fromEntries(teamTotals),
    linked: linked ?? null,
  };
  await repo.emitImportEvent({
    lobbyId: summary.lobbyId,
    matchId: summary.matchId,
    osuMatchId: summary.osuMatchId,
    games: summary.games,
  });
  await audit({
    actor_id,
    action: 'lobby.import-osu-scores',
    entityType: 'match',
    entityId: String(match.id),
    after: summary,
    metadata: { edition_id: lobby.edition_id },
  });
  return summary;
}
