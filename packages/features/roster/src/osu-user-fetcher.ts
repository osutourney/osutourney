import { DomainError } from '@osutourney/domain-kit';
/**
 * osu! API v2 user lookup via application client_credentials (same pattern as
 * mappool beatmap / match fetchers). Used on player registration to fill rank,
 * PP, country, and profile cover.
 */

export type OsuApiEnv = {
  OSU_CLIENT_ID?: string
  OSU_CLIENT_SECRET?: string
}

export type OsuUserSnapshot = {
  osuId: string
  username: string
  avatarUrl: string | null
  coverUrl: string | null
  countryCode: string | null
  globalRank: number | null
  pp: number | null
  /** ISO date each profile badge was awarded. */
  badges: string[]
}

type TokenCache = { accessToken: string; expiresAtMs: number }

export type OsuUserFetcher = {
  lookupUser(osuId: string | number, mode?: string): Promise<OsuUserSnapshot | null>
}

function countryCodeOf(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim().toUpperCase()
  return /^[A-Z]{2}$/.test(trimmed) ? trimmed : null
}

function positiveInt(value: unknown): number | null {
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : null
}

function nonNegNumber(value: unknown): number | null {
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) && n >= 0 ? n : null
}

/** Returns null when credentials are missing so registration can still succeed. */
export function createOsuUserFetcher(
  env: OsuApiEnv = process.env,
  fetchImpl: typeof fetch = fetch,
): OsuUserFetcher | null {
  const clientId = env.OSU_CLIENT_ID?.trim()
  const clientSecret = env.OSU_CLIENT_SECRET?.trim()
  if (!clientId || !clientSecret) return null

  let cache: TokenCache | null = null

  async function getAccessToken(): Promise<string> {
    const now = Date.now()
    if (cache && cache.expiresAtMs > now + 30_000) return cache.accessToken
    const response = await fetchImpl('https://osu.ppy.sh/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: 'client_credentials',
        scope: 'public',
      }),
    })
    if (!response.ok) {
      const body = await response.text().catch(() => '')
      throw DomainError.upstream(`osu token request failed (${response.status}): ${body.slice(0, 300)}`)
    }
    const json = (await response.json()) as { access_token?: string; expires_in?: number }
    if (!json.access_token) throw new Error('osu token response missing access_token')
    const expiresInSec = typeof json.expires_in === 'number' ? json.expires_in : 3600
    cache = {
      accessToken: json.access_token,
      expiresAtMs: now + expiresInSec * 1000,
    }
    return json.access_token
  }

  return {
    async lookupUser(osuId, mode = 'osu') {
      const id = String(osuId).trim()
      if (!id) return null
      const modeKey = ['osu', 'taiko', 'fruits', 'mania'].includes(mode) ? mode : 'osu'
      const token = await getAccessToken()
      const response = await fetchImpl(
        `https://osu.ppy.sh/api/v2/users/${encodeURIComponent(id)}/${modeKey}`,
        {
          headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
        },
      )
      if (response.status === 404) return null
      if (!response.ok) {
        const body = await response.text().catch(() => '')
        throw DomainError.upstream(`osu user lookup failed (${response.status}): ${body.slice(0, 300)}`)
      }
      const json = (await response.json()) as {
        id?: number
        username?: string
        avatar_url?: string | null
        country_code?: string | null
        country?: { code?: string | null } | null
        cover?: { url?: string | null; custom_url?: string | null } | null
        cover_url?: string | null
        statistics?: { global_rank?: number | null; pp?: number | null } | null
        badges?: Array<{ awarded_at?: string | null }> | null
      }
      const cover =
        (typeof json.cover?.custom_url === 'string' && json.cover.custom_url) ||
        (typeof json.cover?.url === 'string' && json.cover.url) ||
        (typeof json.cover_url === 'string' && json.cover_url) ||
        null
      return {
        osuId: String(json.id ?? id),
        username: typeof json.username === 'string' ? json.username : id,
        avatarUrl: typeof json.avatar_url === 'string' ? json.avatar_url : null,
        coverUrl: cover,
        countryCode: countryCodeOf(json.country_code ?? json.country?.code),
        globalRank: positiveInt(json.statistics?.global_rank),
        pp: nonNegNumber(json.statistics?.pp),
        badges: (json.badges ?? []).flatMap((badge) => badge.awarded_at ?? []),
      }
    },
  }
}
