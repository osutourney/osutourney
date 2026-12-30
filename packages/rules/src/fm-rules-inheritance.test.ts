import { describe, expect, it } from 'vitest';
import { readFmRules, resolveFmRules, withFmRules } from './fm-rules-inheritance.js';

const rules = (count: number) => ({
  scope: 'per_team' as const,
  requiredGroups: [{ anyOf: [['HD']], count }],
});

describe('resolveFmRules', () => {
  it('returns none when no level defines rules', () => {
    expect(resolveFmRules({})).toEqual({ rules: undefined, source: 'none' });
  });

  it('inherits edition rules when mappool and beatmap are silent', () => {
    const result = resolveFmRules({ editionSettings: { fmRules: rules(1) }, mappoolRules: {}, beatmapMetadata: {} });
    expect(result.source).toBe('edition');
    expect(result.rules?.requiredGroups[0]?.count).toBe(1);
  });

  it('prefers the mappool over the edition', () => {
    const result = resolveFmRules({ editionSettings: { fmRules: rules(1) }, mappoolRules: { fmRules: rules(2) } });
    expect(result.source).toBe('mappool');
    expect(result.rules?.requiredGroups[0]?.count).toBe(2);
  });

  it('prefers the beatmap over every other level', () => {
    const result = resolveFmRules({
      editionSettings: { fmRules: rules(1) },
      mappoolRules: { fmRules: rules(2) },
      beatmapMetadata: { fmRules: rules(3) },
    });
    expect(result.source).toBe('beatmap');
    expect(result.rules?.requiredGroups[0]?.count).toBe(3);
  });

  it('skips a level with invalid rules and falls back to the next one', () => {
    const result = resolveFmRules({
      beatmapMetadata: { fmRules: { requiredGroups: 'nope' } },
      mappoolRules: { fmRules: rules(2) },
    });
    expect(result.source).toBe('mappool');
  });
});

describe('withFmRules', () => {
  it('sets rules and keeps unrelated keys', () => {
    expect(withFmRules({ other: 1 }, readFmRules({ fmRules: rules(1) }) ?? null)).toMatchObject({ other: 1 });
  });

  it('removes the key to inherit', () => {
    expect(withFmRules({ other: 1, fmRules: rules(1) }, null)).toEqual({ other: 1 });
  });
});
