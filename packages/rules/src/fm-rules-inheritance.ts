import { asRecord } from '@osutourney/contracts/json';
import { fmRulesSchema, type FmRules } from '@osutourney/contracts/fm-rules';

/** Where the effective Free Mod rules of a beatmap come from. */
export type FmRulesSource = 'beatmap' | 'mappool' | 'edition' | 'none';

export type ResolvedFmRules = {
  rules: FmRules | undefined;
  source: FmRulesSource;
};

/** Reads `fmRules` from a settings-like object; invalid or missing means "not set". */
export function readFmRules(container: unknown): FmRules | undefined {
  const raw = asRecord(container).fmRules;
  if (raw === undefined || raw === null) return undefined;
  const parsed = fmRulesSchema.safeParse(raw);
  return parsed.success ? parsed.data : undefined;
}

/**
 * Free Mod rules inherit edition > mappool > beatmap: the most specific level
 * that defines rules wins; "Inherit" at a level means the key is absent.
 *
 * - beatmap: `beatmaps.metadata.fmRules`
 * - mappool: `mappools.rules.fmRules`
 * - edition: `editions.settings.fmRules`
 */
export function resolveFmRules(sources: {
  beatmapMetadata?: unknown;
  mappoolRules?: unknown;
  editionSettings?: unknown;
}): ResolvedFmRules {
  const beatmap = readFmRules(sources.beatmapMetadata);
  if (beatmap) return { rules: beatmap, source: 'beatmap' };
  const mappool = readFmRules(sources.mappoolRules);
  if (mappool) return { rules: mappool, source: 'mappool' };
  const edition = readFmRules(sources.editionSettings);
  if (edition) return { rules: edition, source: 'edition' };
  return { rules: undefined, source: 'none' };
}

/** Returns a copy of `container` with `fmRules` set, or removed when `rules` is null (Inherit). */
export function withFmRules(container: unknown, rules: FmRules | null): Record<string, unknown> {
  const { fmRules: _previous, ...rest } = asRecord(container);
  return rules ? { ...rest, fmRules: rules } : rest;
}
