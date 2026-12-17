import { describe, expect, it, vi } from 'vitest';
import { createEdition, listEditionsByTournament, updateEdition, updateEditionStatus } from './application/index.js';
import { PendingAppealsError } from '@osutourney/domain-kit';
import {
  compositionGalleryVisible, defaultPortalPages, evaluateEligibilityRules, filterEditionsByVisibility, hostsByEdition,
  isEditionVisibleToViewer, normalizePortal, planEditionLifecycle, planEligibilityApply,
  recomputeStructureFromRows, reseedEditionPortalSystemPages, reseedTournamentPortalSystemPages,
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
    expect(payload.settings.brandingTheme).toEqual({ fonts: {}, sizes: {}, background: null, backgroundEffects: {} });
    expect(typeof payload.settings.brandingSnapshotAt).toBe('string');
  });

  it('does not write a snapshot for intermediate V1 stage transitions', async () => {
    const repo = setup('screening');
    await updateEditionStatus(repo as never, vi.fn(), 5, 'assignment');
    expect(repo.update.mock.calls[0]![1]).toEqual({ status: 'assignment' });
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
      { minRank: 1000, maxRank: 100 },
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

describe('defaultPortalPages', () => {
  it('seeds a sheet-like home with hero CTAs, quick links, and modules', () => {
    const home = defaultPortalPages().find((page) => page.systemKey === 'home');
    expect(home?.blocks[0]).toMatchObject({
      type: 'hero',
      props: {
        ctaUrl: 'register',
        i18nCtaKey: 'dashboard:portal.defaults.homeCtaRegister',
        variant: 'banner',
        useBrandBanner: true,
      },
    });
    expect(home?.blocks.some((block) => block.type === 'box' && block.id === 'home-quick-links')).toBe(true);
    expect(home?.blocks.some((block) => block.type === 'module_live_matches')).toBe(true);
    expect(home?.blocks.some((block) => block.type === 'module_overview')).toBe(true);
    const pulse = home?.blocks.find((block) => block.id === 'home-pulse');
    const nested = pulse?.children?.flatMap((col) => col.children ?? []) ?? [];
    expect(nested.some((block) => block.id === 'home-schedule' && block.type === 'collection')).toBe(true);
    expect(nested.some((block) => block.id === 'home-lobbies' && block.type === 'collection')).toBe(true);
  });

  it('seeds multi-section rules and chrome around module pages', () => {
    const rules = defaultPortalPages().find((page) => page.systemKey === 'rules');
    expect(rules?.blocks.filter((block) => block.type === 'heading').length).toBeGreaterThanOrEqual(4);
    expect(rules?.blocks.some((block) => block.id === 'rules-general')).toBe(true);

    const schedule = defaultPortalPages().find((page) => page.systemKey === 'schedule');
    expect(schedule?.blocks.map((block) => block.type)).toEqual([
      'heading', 'text', 'button', 'collection',
    ]);
  });
});

describe('reseedEditionPortalSystemPages', () => {
  it('overwrites system blocks but keeps custom pages and theme', () => {
    const next = reseedEditionPortalSystemPages({
      theme: { sizes: { radius: 'lg' } },
      pages: [
        {
          id: 'home', slug: 'home', title: 'Custom Home Title', published: false, order: 0,
          kind: 'system', systemKey: 'home',
          blocks: [{ id: 'old', type: 'text', style: {}, props: { text: 'old' } }],
        },
        {
          id: 'custom-1', slug: 'news', title: 'News', published: true, order: 99,
          kind: 'custom',
          blocks: [{ id: 'news-1', type: 'heading', style: {}, props: { text: 'News', level: 1 } }],
        },
      ],
    });
    const home = next.pages.find((page) => page.systemKey === 'home');
    expect(home?.title).toBe('Custom Home Title');
    expect(home?.published).toBe(false);
    expect(home?.blocks[0]?.type).toBe('hero');
    expect(next.pages.some((page) => page.id === 'custom-1' && page.slug === 'news')).toBe(true);
    expect(next.theme).toMatchObject({ sizes: { radius: 'lg' } });
    expect(next.pages.some((page) => page.systemKey === 'schedule')).toBe(true);
  });

  it('reseeds tournament hub home blocks', () => {
    const next = reseedTournamentPortalSystemPages({
      pages: [{
        id: 'home', slug: 'home', title: 'Hub', published: true, order: 0,
        kind: 'system', systemKey: 'home',
        blocks: [{ id: 'old', type: 'text', style: {}, props: { text: 'old' } }],
      }],
    });
    const home = next.pages.find((page) => page.systemKey === 'home');
    expect(home?.blocks.some((block) => block.type === 'hero')).toBe(true);
    expect(home?.blocks.some((block) => block.type === 'module_edition_grid')).toBe(true);
    expect(home?.blocks.some((block) => block.id === 'tournament-intro')).toBe(true);
  });

  it('keeps unique descendant ids so the portal editor schema can load pages', () => {
    const next = reseedEditionPortalSystemPages({ pages: [] });
    const ids: string[] = [];
    const walk = (blocks: typeof next.pages[number]['blocks']) => {
      for (const block of blocks) {
        ids.push(`${block.id}`);
        if (block.children) walk(block.children);
      }
    };
    const home = next.pages.find((page) => page.systemKey === 'home');
    walk(home?.blocks ?? []);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('home-link-schedule');
  });
});

describe('normalizePortal', () => {
  it('defaults home/rules/about and strips html from text blocks', () => {
    const portal = normalizePortal({
      contentPages: [{ id: 'legacy', bodyHtml: '<b>x</b>' }],
      pages: [{
        id: 'home', slug: 'Home', title: 'Home', published: true, order: 0,
        blocks: [{
          id: 't1', type: 'text',
          style: { fontSize: 16, textAlign: 'center', margin: { top: 8 }, color: '#fff', backgroundImage: 'javascript:alert(1)' },
          props: { text: '<script>bad</script>Hello' },
        }, {
          id: 'v1', type: 'video',
          props: { src: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', autoplay: true },
        }],
      }],
    }, { seedSystemPages: false });
    expect(portal.pages).toHaveLength(1);
    expect(portal.pages[0]).toMatchObject({ slug: 'home', published: true, kind: 'system', systemKey: 'home' });
    expect(portal.pages[0].blocks[0]).toMatchObject({
      type: 'text',
      props: { text: 'Hello' },
      style: { fontSize: 16, textAlign: 'center', margin: { top: 8 }, color: '#fff' },
    });
    expect(portal.pages[0].blocks[0].style.backgroundImage).toBeUndefined();
    expect(portal.pages[0].blocks[1]).toMatchObject({
      type: 'video',
      props: {
        provider: 'youtube',
        preload: 'metadata',
        lazy: true,
        muted: true,
        autoplay: true,
      },
    });
    expect(portal.contentPages).toBeUndefined();
    expect(normalizePortal({}).pages.some((page) => page.systemKey === 'home')).toBe(true);
    expect(normalizePortal({}).pages.some((page) => page.systemKey === 'schedule')).toBe(true);
  });

  it('renames duplicate block ids so a page stays uniquely addressable', () => {
    const portal = normalizePortal({
      pages: [{
        id: 'home', slug: 'home', title: 'Home', published: true, order: 0,
        blocks: [{
          id: 'row',
          type: 'box',
          props: { layout: 'row' },
          children: [
            { id: 'row', type: 'button', props: { label: 'A', url: 'schedule' } },
            { id: 'row', type: 'button', props: { label: 'B', url: 'teams' } },
          ],
        }],
      }],
    }, { seedSystemPages: false });
    const ids: string[] = [];
    const walk = (blocks: typeof portal.pages[number]['blocks']) => {
      for (const block of blocks) {
        ids.push(block.id);
        if (block.children) walk(block.children);
      }
    };
    walk(portal.pages[0]?.blocks ?? []);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('normalizes nested boxes and division_id on embeds', () => {
    const portal = normalizePortal({
      pages: [{
        id: 'home', slug: 'home', title: 'Home', published: true, order: 0,
        blocks: [{
          id: 'box-1',
          type: 'box',
          props: { layout: 'row', gap: 8 },
          children: [{
            id: 'sched',
            type: 'embed_schedule',
            props: { limit: 5, division_id: '9' },
          }],
        }],
      }],
    }, { seedSystemPages: false });
    const box = portal.pages[0]?.blocks[0];
    expect(box).toMatchObject({
      type: 'box',
      props: { layout: 'row', gap: 8 },
    });
    expect(box?.children?.[0]).toMatchObject({
      type: 'embed_schedule',
      props: { limit: 5, division_id: 9 },
    });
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

  it('does not count appeals for other transitions', async () => {
    const repo = setup('screening', 3);
    await updateEditionStatus(repo as never, vi.fn(), 5, 'assignment');
    expect(repo.countPendingScreeningAppeals).not.toHaveBeenCalled();
  });
});

describe('edition card hosts', () => {
  const staff = [
    { edition_id: 1, roles: ['co_host'], username: 'coach', avatarUrl: null },
    { edition_id: 1, roles: ['host', 'referee'], username: 'owner', avatarUrl: 'https://cdn/a.png' },
    { edition_id: 1, roles: ['referee'], username: 'ref', avatarUrl: null },
    { edition_id: 2, roles: ['admin'], username: 'boss', avatarUrl: null },
  ];

  it('keeps only host-like staff and lists hosts before co-hosts', () => {
    const map = hostsByEdition(staff);
    expect(map.get(1)).toEqual([
      { name: 'owner', avatar: 'https://cdn/a.png', role: 'host' },
      { name: 'coach', avatar: null, role: 'co_host' },
    ]);
    expect(map.get(2)).toEqual([{ name: 'boss', avatar: null, role: 'co_host' }]);
    expect(map.get(3)).toBeUndefined();
  });

  it('adds hosts and brand to each edition of the listing', async () => {
    const repo = {
      listByTournament: vi.fn().mockResolvedValue([{ id: 1, status: 'active' }, { id: 3, status: 'draft' }]),
      getTournamentBrandSource: vi.fn().mockResolvedValue({ logoUrl: 'https://cdn/t/icon.png', settings: {} }),
      listStaffByTournament: vi.fn().mockResolvedValue(staff),
    };
    const rows = await listEditionsByTournament(repo as never, 9) as Array<{ hosts: unknown[]; brand: { icon?: string } }>;
    expect(repo.listStaffByTournament).toHaveBeenCalledWith(9);
    expect(rows[0]!.hosts).toHaveLength(2);
    expect(rows[1]!.hosts).toEqual([]);
    expect(rows[0]!.brand.icon).toBe('https://cdn/t/icon.png');
  });
});