import { asRecord } from '@/lib/format-record';
import { readLobbySettings } from "@osutourney/contracts/lobby-settings"

/**
 * Bancho `!mp addref` / `!mp invite` need the osu! username — never Discord /
 * platform `username`. Missing osu link → empty (no Discord fallback).
 */
export function osuNameOf(row: Record<string, unknown>): string {
  const user = asRecord(row.user) ?? {}
  const profile = asRecord(row.profile) ?? asRecord(user.profile) ?? {}
  const osuIdentity = asRecord(profile.osuIdentity) ?? asRecord(profile.osu_identity) ?? {}
  return String(
    row.osuUsername ??
      row.osu_username ??
      user.osuUsername ??
      user.osu_username ??
      osuIdentity.username ??
      "",
  ).trim()
}

/** Bancho usernames: spaces → `_`, compare case-insensitively. */
export function normalizeOsuName(name: string): string {
  return name.trim().replace(/\s+/g, "_").toLowerCase()
}

/** `Tournament | Edition` when both differ; otherwise whichever is present. */
export function broadcastTournamentLabel(tournamentName: string, editionName: string): string {
  const tournament = tournamentName.trim()
  const edition = editionName.trim()
  if (tournament && edition && tournament.toLowerCase() !== edition.toLowerCase()) {
    return `${tournament} | ${edition}`
  }
  return tournament || edition
}

export function idOf(row: Record<string, unknown>): string {
  return String(row.id ?? row.user_id ?? row.userId ?? "")
}

/**
 * Unified referee surface: collapsible Bancho setup, Next Action + draft board,
 * colored mappool. Shared by lobby Sheet and bracket node Rundown.
 */
export function editionMatchIndex(
  preferred: number | null | undefined,
  matchRow: Record<string, unknown>,
  lobbyRow: Record<string, unknown>,
): number | undefined {
  const settings = readLobbySettings(lobbyRow.settings)
  const result = asRecord(matchRow.result) ?? {}
  const candidates = [
    preferred,
    matchRow.match_index,
    matchRow.matchIndex,
    result.match_index,
    result.matchIndex,
    settings.match_index,
    settings.matchIndex,
  ]
  for (const value of candidates) {
    if (typeof value === "number" && Number.isFinite(value)) return value
    if (typeof value === "string" && value.trim() !== "") {
      const parsed = Number(value)
      if (Number.isFinite(parsed)) return parsed
    }
  }
  return undefined
}
