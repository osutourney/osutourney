import { describe, expect, it, vi } from 'vitest';
import { createEdition, getEditionViewer, listEditionsByTournament, updateEdition, updateEditionStatus } from './application/index.js';
import { PendingAppealsError } from '@osutourney/domain-kit';
import {
  compositionGalleryVisible, evaluateEligibilityRules, filterEditionsByVisibility, staffByEdition,
  isEditionVisibleToViewer, normalizePortal, planEditionLifecycle, planEligibilityApply,
  recomputeStructureFromRows,
  resolveIncludeDrafts, validateEditionStatusTransition,
} from './domain/index.js';

describe('createEdition', () => {
  it('delegates atomic creation of an edition and regular phase', async () => {
    const repo = {
      listByTournament: vi.fn().mockResolvedValue([{ index: 0 }, { index: 1 }]),
      createWithDefaultPhase: vi.fn().mockResolvedValue({
        edition: { id: 7 }, phase: { type: 'regular' },
      }),
    };
    const audit = vi.fn();
    const result = await createEdition(repo as never, audit, {
      tournament_id: 3, index: 1, name: 'Edition 1',
      status: 'draft', gamemode: 'osu', winCondition: 'score', teamSize: 4,
      teamRoster: 8, teamFormationMode: 'players', countries: [], portal: {}, colors: {}, settings: {},
    });
    expect(repo.createWithDefaultPhase).toHaveBeenCalledOnce();
    expect((result as { phase: { type: string } }).phase.type).toBe('regular');
    expect(audit).toHaveBeenCalledOnce();
  });
});

describe('completed branding snapshot', () => {
  const tournament = {
    logoUrl: 'https://cdn/t/icon.png',
    settings: { cover: 'https://cdn/t/cover.png', colors: { primary: '#123456' } },
  };
  const setup = (status: string) => {
    const repo = {
      get: vi.fn().mockResolvedValue({ edition: { id: 5, status, settings: { keep: true } }, tournament }),
      update: vi.fn().mockImplementation(async (_id: number, input: unknown) => ({ id: 5, ...(input as object) })),
    };
    return repo;
  };

  it('snapshots tournament colors + assets on active -> completed', async () => {
    const repo = setup('active');
    await updateEditionStatus(repo as never, vi.fn(), 5, 'completed');
    const payload = repo.update.mock.calls[0]![1] as {
      status: string; colors: unknown; settings: Record<string, any>;
    };
    expect(payload.status).toBe('completed');
    expect(payload.colors).toEqual({ primary: '#123456' });
    expect(payload.settings.keep).toBe(true);
    expect(payload.settings.branding).toEqual({
      icon: 'https://cdn/t/icon.png', cover: 'https://cdn/t/cover.png', banner: null, favicon: null,
    });
    expect(payload.settings.brandingTheme).toEqual({ background: null });
    expect(typeof payload.settings.brandingSnapshotAt).toBe('string');
  });

  it('does not write a snapshot for intermediate V1 stage transitions', async () => {
    const repo = setup('screening');
    await updateEditionStatus(repo as never, vi.fn(), 5, 'assignment');
    expect(repo.update.mock.calls[0]![1]).toEqual({ status: 'assignment' });
  });
});

describe('edition settings', () => {
  const irc = { username: 'ref', passwordEncrypted: 'v1:secret' };
  const setup = () => ({
    get: vi.fn().mockResolvedValue({
      edition: { id: 5, status: 'active', colors: {}, settings: { irc, discordSetup: { status: 'applied' }, timezone: 'UTC' } },
      tournament: { settings: {} },
    }),
    listPhases: vi.fn().mockResolvedValue([]),
    update: vi.fn().mockImplementation(async (_id: number, input: object) => ({ id: 5, ...input })),
  });

  it('keeps the credentials and the Discord setup when a form saves the settings it loaded', async () => {
    const repo = setup();
    const audit = vi.fn();
    const saved = await updateEdition(repo as never, audit, 5, {
      settings: { irc: { passwordEncrypted: 'forged' }, discordSetup: { status: 'old' }, language: 'es' },
    } as never);
    expect(repo.update.mock.calls[0]![1]).toEqual({
      settings: { irc, discordSetup: { status: 'applied' }, language: 'es' },
    });
    expect(JSON.stringify([saved, audit.mock.calls])).not.toContain('passwordEncrypted');
  });

  it('never returns the IRC credentials to a viewer', async () => {
    const viewer = await getEditionViewer(setup() as never, 5);
    expect(viewer.settings).toEqual({ discordSetup: { status: 'applied' }, timezone: 'UTC' });
  });
});

describe('validateEditionStatusTransition', () => {
  it('accepts supported lifecycle transitions without capabilities', () => {
    expect(() => validateEditionStatusTransition('draft', 'registration')).not.toThrow();
    expect(() => validateEditionStatusTransition('active', 'completed')).not.toThrow();
  });
  it('rejects backwards transitions', () => {
    expect(() => validateEditionStatusTransition('completed', 'active')).toThrow();
  });
});

describe('recomputeStructureFromRows', () => {
  it('produces ordered sections containing their rounds', () => {
    const structure = recomputeStructureFromRows(
      [{ id: 'phase-2', index: 1, name: 'Playoffs', type: 'playoffs' }, { id: 'phase-1', index: 0, name: 'Regular', type: 'regular' }],
      [{ id: 'round-1', phase_id: 'phase-1', index: 0, name: 'Week 1' }],
    );
    expect(structure.sections).toEqual([
      expect.objectContaining({ id: 'phase-1', rounds: [expect.objectContaining({ id: 'round-1' })] }),
      expect.objectContaining({ id: 'phase-2', rounds: [] }),
    ]);
  });
});

describe('edition visibility', () => {
  it('hides drafts unless includeDrafts is granted', () => {
    expect(isEditionVisibleToViewer('draft', false)).toBe(false);
    expect(isEditionVisibleToViewer('draft', true)).toBe(true);
    expect(isEditionVisibleToViewer('active', false)).toBe(true);
    expect(resolveIncludeDrafts(true, false)).toBe(false);
    expect(filterEditionsByVisibility(
      [{ status: 'draft' }, { status: 'registration' }],
      false,
    )).toEqual([{ status: 'registration' }]);
  });
});

describe('planEditionLifecycle', () => {
  const now = new Date('2026-06-01T12:00:00.000Z');

  it('moves registration editions to screening when registration closes', () => {
    const plan = planEditionLifecycle([
      { id: 'e1', status: 'registration', registrationClosesAt: '2026-06-01T00:00:00.000Z' },
    ], {}, now);
    expect(plan.toScreening).toEqual(['e1']);
  });

  it('never jumps registration directly to active or auto-completes active editions', () => {
    const plan = planEditionLifecycle(
      [
        { id: 'e1', status: 'registration', startsAt: '2026-06-01T00:00:00.000Z' },
        { id: 'e2', status: 'active' },
      ],
      { e2: [{ id: 'r1', settings: { status: 'finished' } }] },
      now,
    );
    expect(plan.toScreening).toEqual(['e1']);
  });
});

describe('evaluateEligibilityRules', () => {
  it('flags rank bounds', () => {
    expect(evaluateEligibilityRules(
      { minRank: 100, maxRank: 1000 },
      { status: 'registered', rank: 50 },
    )).toEqual({
      ok: false,
      reasons: ['rank_too_high'],
      onFail: 'mark_ineligible',
      demoteLevels: undefined,
    });
  });

  it('normalizes Nest demote_division onFail', () => {
    expect(evaluateEligibilityRules(
      { onFail: 'demote_division', demoteLevels: 2 },
      { status: 'registered' },
    )).toMatchObject({ onFail: 'demote', demoteLevels: 2 });
  });
});

describe('planEligibilityApply', () => {
  it('demotes to a lower division by level offset', () => {
    const plan = planEligibilityApply(
      { ok: false, reasons: ['pp_too_high'], onFail: 'demote', demoteLevels: 1 },
      {
        current_division_id: 'div-1',
        divisionsByLevel: new Map([[1, 'div-1'], [2, 'div-2']]),
      },
    );
    expect(plan).toEqual({
      action: 'demote',
      from_division_id: 'div-1',
      to_division_id: 'div-2',
      demoteLevels: 1,
    });
  });

  it('withdraws when demote target is missing', () => {
    expect(planEligibilityApply(
      { ok: false, reasons: ['screened'], onFail: 'demote', demoteLevels: 1 },
      { current_division_id: 'div-2', divisionsByLevel: new Map([[2, 'div-2']]) },
    )).toEqual({
      action: 'withdraw',
      from_division_id: 'div-2',
      reason: 'demote_target_missing',
    });
  });
});

describe('normalizePortal', () => {
  it('keeps only the sanitized theme of a legacy portal document', () => {
    const portal = normalizePortal({
      pages: [{ slug: 'home', blocks: [{ type: 'text', props: { text: 'gone' } }] }],
      components: [{ id: 'x' }],
      theme: { colors: { primary: '#ff0066' }, fonts: { bodyFont: 'Inter' } },
    });
    expect(portal.pages).toBeUndefined();
    expect(portal.components).toBeUndefined();
    expect(portal.theme?.colors).toEqual({ primary: '#ff0066' });
  });
  it('returns an empty document without a theme', () => {
    expect(normalizePortal({ pages: [] })).toEqual({});
    expect(normalizePortal(null)).toEqual({});
  });
});

describe('compositionGalleryVisible', () => {
  it('filters public gallery and owner mine/all scopes', () => {
    const owned = { visibility: 'private', owner_user_id: 'u1' };
    const pub = { visibility: 'public', owner_user_id: 'u2' };
    expect(compositionGalleryVisible(pub, 'public')).toBe(true);
    expect(compositionGalleryVisible(owned, 'public')).toBe(false);
    expect(compositionGalleryVisible(owned, 'mine', 'u1')).toBe(true);
    expect(compositionGalleryVisible(owned, 'all', 'u1')).toBe(true);
    expect(compositionGalleryVisible(pub, 'all', 'u1')).toBe(true);
    expect(compositionGalleryVisible(owned, 'all', 'u9')).toBe(false);
  });
});

describe('start guard: pending screening appeals', () => {
  const setup = (status: string, pending: number) => ({
    get: vi.fn().mockResolvedValue({ edition: { id: 5, status, settings: {} }, tournament: {} }),
    update: vi.fn().mockImplementation(async (_id: number, input: unknown) => ({ id: 5, ...(input as object) })),
    countPendingScreeningAppeals: vi.fn().mockResolvedValue(pending),
  });

  it('blocks assignment -> active while appeals are pending', async () => {
    const repo = setup('assignment', 2);
    await expect(updateEditionStatus(repo as never, vi.fn(), 5, 'active')).rejects.toBeInstanceOf(PendingAppealsError);
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('allows the start once every appeal has a decision', async () => {
    const repo = setup('assignment', 0);
    await updateEditionStatus(repo as never, vi.fn(), 5, 'active');
    expect(repo.update).toHaveBeenCalledOnce();
  });

  it('also guards the generic PATCH that sets status', async () => {
    const repo = setup('assignment', 1);
    await expect(updateEdition(repo as never, vi.fn(), 5, { status: 'active' })).rejects.toThrow(/1 screening appeal is still pending/);
  });

  it('does not let the generic PATCH skip steps', async () => {
    const repo = setup('registration', 0);
    await expect(updateEdition(repo as never, vi.fn(), 5, { status: 'completed' })).rejects.toThrow(/Invalid edition status/);
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('asks for new dates before reopening registration', async () => {
    const repo = setup('screening', 0);
    repo.get.mockResolvedValue({
      edition: { id: 5, status: 'screening', settings: {}, registrationClosesAt: new Date('2020-01-01') }, tournament: {},
    });
    await expect(updateEditionStatus(repo as never, vi.fn(), 5, 'registration')).rejects.toMatchObject({ code: 'REGISTRATION_DATES_PAST' });
    await updateEdition(repo as never, vi.fn(), 5, { status: 'registration', registrationClosesAt: new Date(Date.now() + 86_400_000) });
    expect(repo.update).toHaveBeenCalledOnce();
  });

  it('does not count appeals for other transitions', async () => {
    const repo = setup('screening', 3);
    await updateEditionStatus(repo as never, vi.fn(), 5, 'assignment');
    expect(repo.countPendingScreeningAppeals).not.toHaveBeenCalled();
  });
});

describe('edition card staff', () => {
  const staff = [
    { edition_id: 1, roles: ['co_host'], username: 'coach', avatarUrl: null },
    { edition_id: 1, roles: ['host', 'referee'], username: 'owner', avatarUrl: 'https://cdn/a.png' },
    { edition_id: 1, roles: ['referee'], username: 'ref', avatarUrl: null },
    { edition_id: 2, roles: ['admin'], username: 'boss', avatarUrl: null },
  ];

  it('lists every staff member, hosts first, then co-hosts and the rest', () => {
    const map = staffByEdition(staff);
    expect(map.get(1)).toEqual({
      people: [
        { name: 'owner', avatar: 'https://cdn/a.png', role: 'host' },
        { name: 'coach', avatar: null, role: 'co_host' },
        { name: 'ref', avatar: null, role: 'referee' },
      ],
      total: 3,
    });
    expect(map.get(2)).toEqual({ people: [{ name: 'boss', avatar: null, role: 'co_host' }], total: 1 });
    expect(map.get(3)).toBeUndefined();
  });

  it('adds staff and brand to each edition of the listing', async () => {
    const repo = {
      listByTournament: vi.fn().mockResolvedValue([{ id: 1, status: 'active' }, { id: 3, status: 'draft' }]),
      getTournamentBrandSource: vi.fn().mockResolvedValue({ logoUrl: 'https://cdn/t/icon.png', settings: {} }),
      listStaffByTournament: vi.fn().mockResolvedValue(staff),
    };
    const rows = await listEditionsByTournament(repo as never, 9) as Array<{ staff: unknown[]; staff_count: number; brand: { icon?: string } }>;
    expect(repo.listStaffByTournament).toHaveBeenCalledWith(9);
    expect(rows[0]!.staff).toHaveLength(3);
    expect(rows[0]!.staff_count).toBe(3);
    expect(rows[1]!.staff).toEqual([]);
    expect(rows[0]!.brand.icon).toBe('https://cdn/t/icon.png');
  });
});

describe('rules players signed up under', () => {
  const repo = (entrants: number) => ({
    get: vi.fn(async () => ({ edition: { id: 5, status: 'registration', teamSize: 2, gamemode: 'osu', teamFormationMode: 'captain', settings: {} }, tournament: {} })),
    update: vi.fn(async () => ({ id: 5 })),
    countEntrants: vi.fn(async () => entrants),
  });

  it('locks team size once someone registered', async () => {
    const locked = repo(1);
    await expect(updateEdition(locked as never, vi.fn(), 5, { teamSize: 4 })).rejects.toMatchObject({ code: 'RULES_LOCKED' });
    expect(locked.update).not.toHaveBeenCalled();
  });

  it('allows it before registrations and when nothing locked changes', async () => {
    await updateEdition(repo(0) as never, vi.fn(), 5, { teamSize: 4 });
    const same = repo(3);
    await updateEdition(same as never, vi.fn(), 5, { teamSize: 2, teamFormationMode: 'players', teamRoster: 6 });
    expect(same.update).toHaveBeenCalledOnce();
  });
});
