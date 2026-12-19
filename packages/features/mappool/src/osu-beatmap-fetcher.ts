import { normalizeModsFromUnknown } from '@osutourney/contracts';
import { DomainError } from '@osutourney/domain-kit';

export type OsuApiEnv = {
  OSU_CLIENT_ID?: string;
  OSU_CLIENT_SECRET?: string;
};

type TokenCache = {
  accessToken: string;
  expiresAtMs: number;
};

export type OsuBeatmapSnapshot = {
  title?: string;
  artist?: string;
  difficulty?: string;
  mapper?: string;
  starRating?: number;
  starRatingMods?: number;
};

/** Full beatmap details used by the dashboard "Fetch" autocomplete. */
export type OsuBeatmapLookup = {
  id: number;
  beatmapSetId?: number;
  title?: string;
  artist?: string;
  difficulty?: string;
  mapper?: string;
  starRating?: number;
  duration?: number;
  bpm?: number;
  circles?: number;
  sliders?: number;
  cs?: number;
  hp?: number;
  od?: number;
  ar?: number;
  maxCombo?: number;
  coverUrl?: string;
  songUrl?: string;
  downloadLink?: string;
  downloadDirectLink?: string;
};

type BeatmapJson = {
  id?: number;
  beatmapset_id?: number;
  difficulty_rating?: number;
  version?: string;
  total_length?: number;
  bpm?: number;
  count_circles?: number;
  count_sliders?: number;
  cs?: number;
  drain?: number;
  accuracy?: number;
  ar?: number;
  max_combo?: number;
  beatmapset?: {
    title?: string;
    artist?: string;
    creator?: string;
    user_id?: number;
    preview_url?: string;
    covers?: Record<string, string | undefined>;
  };
};

const num = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

const absoluteUrl = (value: unknown): string | undefined => {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const url = value.trim();
  return /^https?:\/\//i.test(url) ? url : `https:${url}`;
};

/**
 * osu! API v2 beatmap metadata + star ratings (client_credentials).
 * Returns undefined when credentials are missing.
 */
export function createOsuBeatmapFetcher(
  env: OsuApiEnv = process.env,
  fetchImpl: typeof fetch = fetch,
): OsuBeatmapClient | undefined {
  const clientId = env.OSU_CLIENT_ID?.trim() ?? '';
  const clientSecret = env.OSU_CLIENT_SECRET?.trim() ?? '';
  if (!clientId || !clientSecret) return undefined;
  return new OsuBeatmapClient(clientId, clientSecret, fetchImpl);
}

export class OsuBeatmapClient {
  private cache: TokenCache | undefined;

  constructor(
    private readonly clientId: string,
    private readonly clientSecret: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async resolveBeatmap(osuBeatmapId: number, modAcronyms: string[] = []): Promise<OsuBeatmapSnapshot> {
    const token = await this.getAccessToken();
    const beatmap = await this.getBeatmap(osuBeatmapId, token);
    const starRating = typeof beatmap.difficulty_rating === 'number'
      ? beatmap.difficulty_rating
      : undefined;
    const modStars = modAcronyms.length
      ? await this.getAttributesStarRating(osuBeatmapId, modAcronyms, token)
      : starRating;
    return {
      title: beatmap.beatmapset?.title,
      artist: beatmap.beatmapset?.artist,
      difficulty: beatmap.version,
      mapper: beatmap.beatmapset?.creator,
      starRating,
      starRatingMods: modStars ?? starRating,
    };
  }

  /** Full metadata snapshot for the dashboard beatmap lookup button. */
  async lookupBeatmap(osuBeatmapId: number): Promise<OsuBeatmapLookup> {
    const token = await this.getAccessToken();
    return this.toLookup(await this.getBeatmap(osuBeatmapId, token));
  }

  private toLookup(json: BeatmapJson): OsuBeatmapLookup {
    const set = json.beatmapset;
    const beatmapId = num(json.id) ?? 0;
    const setId = num(json.beatmapset_id);
    return {
      id: beatmapId,
      beatmapSetId: setId,
      title: set?.title,
      artist: set?.artist,
      difficulty: json.version,
      mapper: set?.creator,
      starRating: num(json.difficulty_rating),
      duration: num(json.total_length),
      bpm: num(json.bpm),
      circles: num(json.count_circles),
      sliders: num(json.count_sliders),
      cs: num(json.cs),
      hp: num(json.drain),
      od: num(json.accuracy),
      ar: num(json.ar),
      maxCombo: num(json.max_combo),
      coverUrl: absoluteUrl(set?.covers?.['cover@2x'] ?? set?.covers?.cover ?? set?.covers?.list),
      songUrl: absoluteUrl(set?.preview_url),
      downloadLink: beatmapId && setId
        ? `https://osu.ppy.sh/beatmapsets/${setId}#osu/${beatmapId}`
        : undefined,
      downloadDirectLink: beatmapId ? `https://osu.ppy.sh/beatmaps/${beatmapId}` : undefined,
    };
  }

  private async getBeatmap(osuBeatmapId: number, token: string): Promise<BeatmapJson> {
    const response = await this.fetchImpl(
      `https://osu.ppy.sh/api/v2/beatmaps/${encodeURIComponent(String(osuBeatmapId))}`,
      {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      },
    );
    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw DomainError.upstream(`osu beatmap fetch failed (${response.status}): ${body.slice(0, 300)}`);
    }
    return response.json() as Promise<BeatmapJson>;
  }

  private async getAttributesStarRating(
    osuBeatmapId: number,
    modAcronyms: string[],
    token: string,
  ): Promise<number | undefined> {
    const response = await this.fetchImpl(
      `https://osu.ppy.sh/api/v2/beatmaps/${encodeURIComponent(String(osuBeatmapId))}/attributes`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          mods: modAcronyms.map((acronym) => ({ acronym })),
        }),
      },
    );
    if (!response.ok) return undefined;
    const json = await response.json() as { attributes?: { star_rating?: number } };
    const rating = json.attributes?.star_rating;
    return typeof rating === 'number' ? rating : undefined;
  }

  private async getAccessToken(): Promise<string> {
    const now = Date.now();
    if (this.cache && this.cache.expiresAtMs > now + 30_000) {
      return this.cache.accessToken;
    }
    const response = await this.fetchImpl('https://osu.ppy.sh/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        client_id: this.clientId,
        client_secret: this.clientSecret,
        grant_type: 'client_credentials',
        scope: 'public',
      }),
    });
    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw DomainError.upstream(`osu token request failed (${response.status}): ${body.slice(0, 300)}`);
    }
    const json = await response.json() as { access_token?: string; expires_in?: number };
    if (!json.access_token) throw new Error('osu token response missing access_token');
    const expiresInSec = typeof json.expires_in === 'number' ? json.expires_in : 3600;
    this.cache = {
      accessToken: json.access_token,
      expiresAtMs: now + expiresInSec * 1000,
    };
    return json.access_token;
  }
}

export function modAcronymsFromUnknown(mods: unknown[] | undefined): string[] {
  return normalizeModsFromUnknown(mods);
}