import { describe, expect, it, vi } from 'vitest';
import { setDivisionMode, type DivisionModeSources } from './division-mode.js';
import type { DivisionRepository } from '../domain/index.js';

const rows = [{ id: 1, settings: { isDefault: true } }, { id: 2, settings: {} }];

function setup(underway = false) {
  const repo = {
    isEditionUnderway: vi.fn().mockResolvedValue(underway),
    listByEdition: vi.fn().mockResolvedValue(rows),
    delete: vi.fn(),
    update: vi.fn(),
  };
  const sources = {
    editionStatus: vi.fn().mockResolvedValue('screening'),
    moveRoster: vi.fn(),
    deleteDivisionPlay: vi.fn(),
    setMultiDivision: vi.fn(),
  } satisfies DivisionModeSources;
  return { repo: repo as typeof repo & DivisionRepository, sources, audit: vi.fn() };
}

describe('setDivisionMode', () => {
  it('moves everyone to the kept division and deletes the others', async () => {
    const { repo, sources, audit } = setup();
    await setDivisionMode(repo, sources, audit, { edition_id: 9, multiDivision: false, keep_division_id: 2 });
    expect(sources.moveRoster).toHaveBeenCalledWith(9, [1], 2);
    expect(sources.deleteDivisionPlay).toHaveBeenCalledWith([1]);
    expect(repo.delete).toHaveBeenCalledExactlyOnceWith(1);
    expect(repo.update).toHaveBeenCalledWith(2, { settings: { isDefault: true } });
    expect(sources.setMultiDivision).toHaveBeenCalledWith(9, false);
  });

  it('only flips the flag when going back to several', async () => {
    const { repo, sources, audit } = setup();
    await setDivisionMode(repo, sources, audit, { edition_id: 9, multiDivision: true });
    expect(repo.delete).not.toHaveBeenCalled();
    expect(sources.setMultiDivision).toHaveBeenCalledWith(9, true);
  });

  it('deletes nothing without a choice or once the tournament started', async () => {
    for (const { underway, keep } of [{ underway: false, keep: undefined }, { underway: false, keep: 7 }, { underway: true, keep: 1 }]) {
      const { repo, sources, audit } = setup(underway);
      await expect(setDivisionMode(repo, sources, audit, { edition_id: 9, multiDivision: false, keep_division_id: keep }))
        .rejects.toThrow();
      expect(repo.delete).not.toHaveBeenCalled();
      expect(sources.setMultiDivision).not.toHaveBeenCalled();
    }
  });
});
