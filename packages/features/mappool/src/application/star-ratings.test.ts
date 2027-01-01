import { describe, expect, it, vi } from 'vitest';
import { OsuBeatmapClient } from './osu-beatmap-fetcher';
import { ratingMods, refreshPendingStarRatings } from './star-ratings';

describe('ratingMods', () => {
  it('takes the mods of the slot, whatever was stored', () => {
    expect(ratingMods('DT1', [])).toEqual(['DT']);
    expect(ratingMods('HDHR2', undefined)).toEqual(['HD', 'HR']);
    expect(ratingMods('NM1', ['HR'])).toEqual([]);
  });

  it('has no fixed mods in FM and TB, and the chosen ones in SP', () => {
    expect(ratingMods('FM1', [])).toEqual([]);
    expect(ratingMods('TB', [])).toEqual([]);
    expect(ratingMods('SP1', ['hd', { acronym: 'DT' }])).toEqual(['DT', 'HD']);
  });
});

describe('resolveBeatmap', () => {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const client = (attributes: (body: Record<string, unknown>) => Response, mode = 'osu') => {
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).endsWith('/oauth/token')) return json({ access_token: 't', expires_in: 3600 });
      return String(url).endsWith('/attributes') 
        ? attributes(JSON.parse(String(init?.body)))
        : json({ mode, difficulty_rating: 5.1 });
    });
    return { osu: new OsuBeatmapClient('1', 's', fetchImpl as unknown as typeof fetch), fetchImpl };
  };

  it('asks osu! for the rating with mods', async () => {
    const { osu, fetchImpl } = client(() => json({ attributes: { star_rating: 7.2 } }));
    expect(await osu.resolveBeatmap(9, ['DT'])).toMatchObject({ starRating: 5.1, starRatingMods: 7.2 });
    const call = fetchImpl.mock.calls.find(([url]) => String(url).endsWith('/beatmaps/9/attributes'));
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({ mods: [{ acronym: 'DT' }] });
  });

  it('rates an osu! map as converted to the mode of the edition', async () => {
    const maniaRating = (body: { mods?: unknown }) => ((body.mods as unknown[]).length ? 4.2 : 3.3);
    const { osu } = client((body) => json({
      attributes: { star_rating: body.ruleset !== 'mania' ? 0 : maniaRating(body) },
    }));
    expect(await osu.resolveBeatmap(9, ['DT'], 'mania')).toMatchObject({ mode: 'osu', starRating: 3.3, starRatingMods: 4.2 });
    expect(await osu.resolveBeatmap(9, [], 'mania')).toMatchObject({ starRating: 3.3, starRatingMods: 3.3 });
  });

  it('leaves the mode of its own maps to osu!', async () => {
    const { osu } = client((body) => json({ attributes: { star_rating: 'ruleset' in body ? 0 : 6 } }), 'mania');
    expect(await osu.resolveBeatmap(9, ['DT'], 'mania')).toMatchObject({ mode: 'mania', starRating: 5.1, starRatingMods: 6 });
  });

  it('does not pass the base rating off as the one with mods', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { osu } = client(() => json({}, 500));
    const snap = await osu.resolveBeatmap(9, ['DT']);
    expect(snap.starRating).toBe(5.1);
    expect(snap.starRatingMods).toBeUndefined();
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});

describe('refreshPendingStarRatings', () => {
  it('rates each pending map with its slot mods and goes on after a failure', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const rows = [
      { id: 1, osuBeatmapId: 10, slot: 'HR1', mods: [], edition_id: 1 },
      { id: 2, osuBeatmapId: 20, slot: 'DT1', mods: [], edition_id: 2 },
    ];
    const saved: Array<{ stars: object; mode: string | undefined }> = [];
    const ratings = {
      unrated: async () => rows,
      save: async (_map: unknown, stars: object, mode: string | undefined) => {
        saved.push({ stars, mode });
        return true;
      },
    };
    const resolveBeatmap = vi.fn()
      .mockRejectedValueOnce(new Error('404'))
      .mockResolvedValueOnce({ mode: 'osu', starRating: 5, starRatingMods: 7 });
    const audit = vi.fn(async () => undefined);
    const pause = vi.fn(async () => undefined);

    const result = await refreshPendingStarRatings({ ratings }, { resolveBeatmap }, audit as never, {
      editionGamemodes: async () => new Map([[1, 'osu'], [2, 'mania']]),
    }, { pause });

    expect(resolveBeatmap.mock.calls).toEqual([[10, ['HR'], 'osu'], [20, ['DT'], 'mania']]);
    expect(result).toEqual({ pending: 2, refreshed: 1, failed: 1 });
    expect(saved[0]).toEqual({ stars: {}, mode: undefined });
    expect(saved[1]).toEqual({ stars: { starRating: 5, starRatingMods: 7 }, mode: 'osu' });
    expect(pause).toHaveBeenCalledOnce();
    expect(audit).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});
