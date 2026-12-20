import { describe, expect, it } from 'vitest';
import {
  buildEditionBrandingSnapshot, isEditionBrandFrozen, pickThemeColors, readEditionBrandingTheme,
  pickBrandColor, resolveEditionBrandColor, resolveEditionBrandMedia, toHexColor, withBrandingSnapshot,
} from './branding.js';

const tournament = {
  logoUrl: 'https://cdn/t/icon.png',
  settings: {
    icon: 'https://cdn/t/icon.png',
    cover: 'https://cdn/t/cover.png',
    banner: 'https://cdn/t/banner.png',
    colors: { primary: '#ff0000', link: 'rgb(1,2,3)', bogus: '#fff', accent: 'javascript:alert(1)' },
  },
};

describe('tournament branding', () => {
  it('keeps only valid ThemeColors keys', () => {
    expect(pickThemeColors(tournament.settings.colors)).toEqual({ primary: '#ff0000', link: 'rgb(1,2,3)' });
  });

  it('live editions follow the tournament, ignoring edition settings.branding', () => {
    const media = resolveEditionBrandMedia({
      status: 'active',
      editionSettings: { branding: { cover: 'https://cdn/old.png' } },
      tournament,
    });
    expect(media.cover).toBe('https://cdn/t/cover.png');
    expect(media.favicon).toBeNull();
  });

  it('completed editions use the frozen snapshot', () => {
    const snapshot = buildEditionBrandingSnapshot(tournament, new Date('2026-01-01T00:00:00Z'));
    const editionSettings = { branding: snapshot.branding, brandingSnapshotAt: snapshot.brandingSnapshotAt };
    const changed = { ...tournament, settings: { ...tournament.settings, cover: 'https://cdn/t/new.png' } };
    expect(resolveEditionBrandMedia({ status: 'completed', editionSettings, tournament: changed }).cover)
      .toBe('https://cdn/t/cover.png');
    expect(snapshot.colors).toEqual({ primary: '#ff0000', link: 'rgb(1,2,3)' });
  });

  it('freezes the background with the snapshot', () => {
    const themed = {
      ...tournament,
      settings: {
        ...tournament.settings,
        background: 'https://cdn/t/bg.webp',
        theme: { colors: { primary: '#000000' } },
      },
    };
    const snapshot = buildEditionBrandingSnapshot(themed, new Date('2026-01-01T00:00:00Z'));
    expect(snapshot.theme).toEqual({ background: 'https://cdn/t/bg.webp' });
    const settings = withBrandingSnapshot({ keep: true }, snapshot);
    expect(settings.keep).toBe(true);
    expect(readEditionBrandingTheme(settings)).toEqual(snapshot.theme);
    expect(readEditionBrandingTheme({})).toBeNull();
  });
  it('archived stays frozen only when previously snapshotted', () => {
    expect(isEditionBrandFrozen('archived', { brandingSnapshotAt: '2026-01-01T00:00:00.000Z' })).toBe(true);
    expect(isEditionBrandFrozen('archived', {})).toBe(false);
    expect(isEditionBrandFrozen('draft', { brandingSnapshotAt: 'x' })).toBe(false);
  });

  it("normalises brand colours to #rrggbb and ignores non-hex", () => {
    expect(toHexColor("#ABC")).toBe("#aabbcc");
    expect(toHexColor("#11223344")).toBe("#112233");
    expect(toHexColor("rgb(1,2,3)")).toBeNull();
    expect(pickBrandColor({ colors: { primary: "rgb(1,2,3)", accent: "#0af" } })).toBe("#00aaff");
    expect(pickBrandColor({})).toBeNull();
  });

  it("freezes the brand colour with the edition snapshot", () => {
    const source = { settings: { colors: { primary: "#ff0000" } } };
    const snapshot = buildEditionBrandingSnapshot(source, new Date("2026-01-01T00:00:00Z"));
    const editionSettings = withBrandingSnapshot({}, snapshot);
    const changed = { settings: { colors: { primary: "#00ff00" } } };
    expect(resolveEditionBrandColor({ status: "active", tournament: changed })).toBe("#00ff00");
    expect(resolveEditionBrandColor({ status: "completed", editionSettings, tournament: changed })).toBe("#ff0000");
    expect(resolveEditionBrandColor({ status: "completed", editionSettings: {}, tournament: changed })).toBe("#00ff00");
  });
});
