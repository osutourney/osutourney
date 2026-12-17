import type {
  CreateEditionDto,
  CreatePhaseDto,
  EditionPortalSystemKey,
  PortalPageKind,
  UpdateEditionDto,
  UpdatePhaseDto,
} from '@osutourney/contracts';
import {
  PORTAL_MAX_CHILDREN,
  PORTAL_MAX_DEPTH,
  PORTAL_MAX_NODES_PER_PAGE,
  PORTAL_MAX_NODES_PER_PORTAL,
  editionPortalSystemKeySchema,
  isEditionBrandFrozen,
  portalBlockTypeSchema,
  portalModuleBlockTypeSchema,
  sanitizePlainText,
  sanitizePortalLinkUrl,
  sanitizeSiteTheme,
} from '@osutourney/contracts';

export type EditionStatus =
  | 'draft' | 'registration' | 'screening' | 'assignment' | 'active' | 'completed' | 'archived';

/** V1 flow. Screening and assignment are explicit, host-controlled gates. */
const transitions: Record<EditionStatus, EditionStatus[]> = {
  draft: ['registration', 'archived'],
  registration: ['draft', 'screening', 'archived'],
  screening: ['registration', 'assignment', 'archived'],
  assignment: ['screening', 'active', 'archived'],
  active: ['completed', 'archived'],
  completed: ['archived'],
  archived: [],
};

export function canTransitionEditionStatus(from: EditionStatus, to: EditionStatus): boolean {
  if (from === to) return true;
  return transitions[from]?.includes(to) ?? false;
}

export function validateEditionStatusTransition(from: EditionStatus, to: EditionStatus): void {
  if (!canTransitionEditionStatus(from, to)) {
    throw new Error(`Invalid edition status transition: ${from} -> ${to}`);
  }
}

export type EditionHost = { name: string; avatar: string | null; role: 'host' | 'co_host' };

export type EditionStaffRow = { edition_id: number; roles: unknown; username: string; avatarUrl: string | null };

/** Hosts per edition: owners (host) first, then co-hosts and admins (co_host). */
export function hostsByEdition(rows: EditionStaffRow[]): Map<number, EditionHost[]> {
  const out = new Map<number, EditionHost[]>();
  for (const row of rows) {
    const roles = Array.isArray(row.roles) ? row.roles.map(String) : [];
    const role = roles.includes('host') ? 'host' : roles.some((entry) => entry === 'co_host' || entry === 'admin') ? 'co_host' : null;
    if (!role) continue;
    const list = out.get(row.edition_id) ?? [];
    list.push({ name: row.username, avatar: row.avatarUrl ?? null, role });
    out.set(row.edition_id, list);
  }
  for (const list of out.values()) list.sort((a, b) => Number(b.role === 'host') - Number(a.role === 'host'));
  return out;
}

export interface EditionRepository {
  createWithDefaultPhase(input: CreateEditionDto & { index: number }): Promise<unknown>;
  get(id: number): Promise<any>;
  listByTournament(tournamentId: number): Promise<unknown[]>;
  /** Active staff of every edition of a tournament (users joined); callers pick the hosts. */
  listStaffByTournament(tournamentId: number): Promise<EditionStaffRow[]>;
  /** Tournament row used for brand resolution (logoUrl + settings). */
  getTournamentBrandSource(tournamentId: number): Promise<{ logoUrl?: unknown; settings?: unknown } | undefined>;
  listLifecycleCandidates(editionId?: number): Promise<Array<{ id: number; status: string; registrationClosesAt: Date | null; startsAt: Date | null; settings: Record<string, unknown> }>>;
  update(id: number, input: UpdateEditionDto): Promise<unknown>;
  delete(id: number): Promise<unknown>;
  createPhase(input: CreatePhaseDto): Promise<unknown>;
  getPhase(id: number): Promise<unknown>;
  updatePhase(id: number, input: UpdatePhaseDto): Promise<unknown>;
  deletePhase(id: number): Promise<unknown>;
  listPhases(editionId: number): Promise<unknown[]>;
  createEligibilityPolicy(input: any): Promise<unknown>;
  getEligibilityPolicy(id: number): Promise<unknown>;
  listEligibilityPolicies(editionId: number): Promise<unknown[]>;
  updateEligibilityPolicy(id: number, input: any): Promise<unknown>;
  deleteEligibilityPolicy(id: number): Promise<unknown>;
  createCompositionTemplate(input: any): Promise<unknown>;
  getCompositionTemplate(id: number): Promise<unknown>;
  listCompositionTemplates(editionId: number): Promise<unknown[]>;
  listCompositionTemplatesGlobal(): Promise<unknown[]>;
  updateCompositionTemplate(id: number, input: any): Promise<unknown>;
  deleteCompositionTemplate(id: number): Promise<unknown>;
  getPlayerForEligibility(playerId: number): Promise<{
    id: number;
    edition_id: number;
    team_id: number | null;
    status: string;
    rank: number | null;
    profile: Record<string, unknown>;
  } | undefined>;
  updatePlayerEligibilityStatus(playerId: number, status: string, team_id?: number | null): Promise<unknown>;
  getTeamPlacement(editionId: number, teamId: number): Promise<{ id: number; division_id: number } | undefined>;
  listTournamentDivisionsForEdition(editionId: number): Promise<Array<{ id: number; settings: Record<string, unknown> | null }>>;
  updateTeamPlacementDivision(placementId: number, division_id: number, metadata?: Record<string, unknown>): Promise<unknown>;
  listRoundsByEdition(editionId: number): Promise<unknown[]>;
  recordDiscordSetupApply(editionId: number, input: Record<string, unknown>, output: Record<string, unknown>): Promise<unknown>;
  recordLifecycleRefresh(editionId: number | undefined, output: Record<string, unknown>): Promise<unknown>;
  /** Screening appeals still waiting for a staff decision. */
  countPendingScreeningAppeals(editionId: number): Promise<number>;
}

// Viewer brand resolution is intentionally centralized here. Edition colors override
// tournament settings.colors; callers do not perform ad-hoc fallbacks.
// Live editions keep `colors` empty (follow the tournament); `completed` writes a snapshot
// into `colors` (see updateEdition), after which tournament changes no longer apply.
export function resolveViewerColors(
  editionColors: Record<string, unknown>, tournamentSettings: Record<string, unknown>,
  edition?: { status?: unknown; settings?: unknown },
): Record<string, unknown> {
  if (Object.keys(editionColors).length > 0) return editionColors;
  const settings: JsonObject = isObject(edition?.settings) ? edition.settings as JsonObject : {};
  if (isEditionBrandFrozen(edition?.status, settings) && typeof settings.brandingSnapshotAt === 'string') {
    return editionColors;
  }
  const colors = tournamentSettings.colors;
  if (!colors || typeof colors !== 'object' || Array.isArray(colors)) return {};
  return colors as Record<string, unknown>;
}

type JsonObject = Record<string, unknown>;

const dangerousCss = /(?:expression\s*\(|javascript\s*:|@import|url\s*\(\s*['"]?\s*(?:javascript|data:text\/html))/gi;

export function sanitizePortalTheme(theme: JsonObject): JsonObject {
  return sanitizeSiteTheme(theme) as JsonObject;
}

export type PortalBlockType = (typeof portalBlockTypeSchema.options)[number];

export type PortalBlockStyle = Record<string, unknown>;

export type PortalBlock = {
  id: string;
  type: PortalBlockType;
  /** Optional staff-facing label in the editor (does not change `type`). */
  name?: string;
  style: PortalBlockStyle;
  styleByBreakpoint?: { tablet?: PortalBlockStyle; mobile?: PortalBlockStyle };
  styleStates?: { hover?: PortalBlockStyle; focus?: PortalBlockStyle };
  props: Record<string, unknown>;
  children?: PortalBlock[];
};

export type PortalComponent = {
  id: string;
  name: string;
  description?: string;
  master: PortalBlock;
  variants: Array<{ id: string; name: string; master: PortalBlock }>;
};

export type PortalPage = {
  id: string;
  slug: string;
  title: string;
  published: boolean;
  order: number;
  kind: PortalPageKind;
  systemKey?: EditionPortalSystemKey;
  blocks: PortalBlock[];
};

export type EditionPortal = {
  theme?: JsonObject;
  pages: PortalPage[];
  [key: string]: unknown;
};

const PORTAL_BLOCK_TYPES = new Set<string>(portalBlockTypeSchema.options);
const PORTAL_MODULE_TYPES = new Set<string>(portalModuleBlockTypeSchema.options);
const EDITION_SYSTEM_KEYS = new Set<string>(editionPortalSystemKeySchema.options);

const KNOWN_SYSTEM_SLUGS: Record<string, EditionPortalSystemKey> = {
  home: 'home',
  rules: 'rules',
  about: 'about',
  schedule: 'schedule',
  matches: 'matches',
  standings: 'standings',
  brackets: 'brackets',
  groups: 'groups',
  teams: 'teams',
  players: 'players',
  staff: 'staff',
  mappools: 'mappools',
  rounds: 'rounds',
  lobbies: 'lobbies',
  stats: 'stats',
  'free-agents': 'free_agents',
  register: 'register',
  screening: 'screening',
  'my-team': 'my_team',
};

function detectVideoProvider(src: string | null, explicit?: unknown): 'youtube' | 'vimeo' | 'file' {
  if (explicit === 'youtube' || explicit === 'vimeo' || explicit === 'file') return explicit;
  if (!src) return 'youtube';
  if (/youtube\.com|youtu\.be/i.test(src)) return 'youtube';
  if (/vimeo\.com/i.test(src)) return 'vimeo';
  return 'file';
}

function systemPage(
  systemKey: EditionPortalSystemKey,
  slug: string,
  title: string,
  order: number,
  blocks: PortalBlock[],
): PortalPage {
  return {
    id: systemKey,
    slug,
    title,
    published: true,
    order,
    kind: 'system',
    systemKey,
    blocks,
  };
}

function moduleBlock(id: string, type: PortalBlockType, props: JsonObject = {}): PortalBlock {
  return { id, type, style: {}, props };
}

function headingBlock(id: string, text: string, i18nKey: string, level: 1 | 2 | 3 = 1): PortalBlock {
  return { id, type: 'heading', style: {}, props: { text, level, i18nKey } };
}

function textBlock(id: string, text: string, i18nKey: string): PortalBlock {
  return { id, type: 'text', style: {}, props: { text, i18nKey } };
}

function dividerBlock(id: string): PortalBlock {
  return { id, type: 'divider', style: { marginAll: 16 }, props: {} };
}

function ctaButton(
  id: string,
  label: string,
  i18nKey: string,
  url: string,
  variant: 'solid' | 'outline' | 'ghost' = 'outline',
): PortalBlock {
  return { id, type: 'button', style: {}, props: { label, i18nKey, url, variant } };
}

function sectionHeading(id: string, text: string, i18nKey: string): PortalBlock {
  return headingBlock(id, text, i18nKey, 2);
}

function matchCollectionTemplate(prefix: string): PortalBlock[] {
  return [
    {
      id: `${prefix}-row`,
      type: 'box',
      style: {
        paddingAll: 12,
        borderRadius: '0.75rem',
        borderWidth: 1,
        backgroundColor: 'transparent',
      },
      props: { layout: 'row', gap: 12, wrap: true, alignItems: 'center', justifyContent: 'space-between' },
      children: [
        {
          id: `${prefix}-main`,
          type: 'box',
          style: {},
          props: { layout: 'stack', gap: 4 },
          children: [
            { id: `${prefix}-label`, type: 'field', style: { fontWeight: 600 }, props: { path: 'label', variant: 'text' } },
            { id: `${prefix}-when`, type: 'field', style: {}, props: { path: 'when', variant: 'datetime', fallback: '—' } },
          ],
        },
        { id: `${prefix}-status`, type: 'field', style: {}, props: { path: 'status', variant: 'chip', fallback: '' } },
        {
          id: `${prefix}-open`,
          type: 'action',
          style: {},
          props: {
            label: 'Open',
            i18nKey: 'dashboard:portal.defaults.actionOpen',
            action: 'navigate',
            variant: 'outline',
            payloadFromItem: ['href'],
          },
        },
      ],
    },
  ];
}

function lobbyCollectionTemplate(prefix: string): PortalBlock[] {
  return [
    {
      id: `${prefix}-row`,
      type: 'box',
      style: {
        paddingAll: 12,
        borderRadius: '0.75rem',
        borderWidth: 1,
      },
      props: { layout: 'row', gap: 12, wrap: true, alignItems: 'center', justifyContent: 'space-between' },
      children: [
        {
          id: `${prefix}-main`,
          type: 'box',
          style: {},
          props: { layout: 'stack', gap: 4 },
          children: [
            { id: `${prefix}-label`, type: 'field', style: { fontWeight: 600 }, props: { path: 'label', variant: 'text' } },
            { id: `${prefix}-when`, type: 'field', style: {}, props: { path: 'scheduledAt', variant: 'datetime', fallback: '—' } },
          ],
        },
        { id: `${prefix}-status`, type: 'field', style: {}, props: { path: 'status', variant: 'chip', fallback: '' } },
        {
          id: `${prefix}-join`,
          type: 'action',
          style: {},
          props: {
            label: 'Join lobby',
            i18nKey: 'dashboard:portal.defaults.actionLobbyJoin',
            action: 'lobby_join',
            variant: 'solid',
            payloadFromItem: ['id', 'round_id'],
          },
        },
      ],
    },
  ];
}

/** List page chrome: title + intro (+ optional CTA) + editable collection or island. */
function modulePage(
  systemKey: EditionPortalSystemKey,
  slug: string,
  title: string,
  order: number,
  moduleType: PortalBlockType,
  introKey: string,
  introFallback: string,
  cta?: { label: string; i18nKey: string; url: string },
  extras?: PortalBlock[],
): PortalPage {
  const prefix = systemKey.replace(/_/g, '-');
  const blocks: PortalBlock[] = [
    headingBlock(`${prefix}-title`, title, `dashboard:portal.defaults.${introKey}Title`, 1),
    textBlock(`${prefix}-intro`, introFallback, `dashboard:portal.defaults.${introKey}Intro`),
  ];
  if (cta) {
    blocks.push(ctaButton(`${prefix}-cta`, cta.label, cta.i18nKey, cta.url));
  }
  if (extras?.length) blocks.push(...extras);
  else blocks.push(moduleBlock(`${prefix}-module`, moduleType));
  return systemPage(systemKey, slug, title, order, blocks);
}

/** Detail pages stay thin: title + hint + module. */
function detailPage(
  systemKey: EditionPortalSystemKey,
  slug: string,
  title: string,
  order: number,
  moduleType: PortalBlockType,
  hintKey: string,
  hintFallback: string,
): PortalPage {
  const prefix = systemKey.replace(/_/g, '-');
  return systemPage(systemKey, slug, title, order, [
    headingBlock(`${prefix}-title`, title, `dashboard:portal.defaults.${hintKey}Title`, 1),
    textBlock(`${prefix}-hint`, hintFallback, `dashboard:portal.defaults.${hintKey}Hint`),
    moduleBlock(`${prefix}-module`, moduleType),
  ]);
}

/**
 * A usable site out of the box. Seed text is resolved through i18n keys so both
 * `en` and `es` are complete; once staff edits a text block the key is cleared.
 * System module pages wrap the existing public React islands with sheet-like chrome.
 */
export function defaultPortalPages(): PortalPage[] {
  return [
    systemPage('home', 'home', 'Home', 0, [
      {
        id: 'home-hero',
        type: 'hero',
        style: { minHeight: '18rem', borderRadius: '1.25rem' },
        props: {
          title: 'Tournament portal',
          subtitle: 'Everything for this edition in one place.',
          i18nKey: 'dashboard:portal.defaults.homeTitle',
          i18nSubtitleKey: 'dashboard:portal.defaults.homeSubtitle',
          ctaLabel: 'Register',
          i18nCtaKey: 'dashboard:portal.defaults.homeCtaRegister',
          ctaUrl: 'register',
          variant: 'banner',
          useBrandBanner: true,
        },
      },
      {
        id: 'home-quick-links',
        type: 'box',
        style: { marginAll: 4 },
        props: { layout: 'row', gap: 8, wrap: true, justifyContent: 'start' },
        children: [
          ctaButton('home-link-schedule', 'Schedule', 'dashboard:portal.defaults.linkSchedule', 'schedule'),
          ctaButton('home-link-lobbies', 'Lobbies', 'dashboard:portal.defaults.linkLobbies', 'lobbies'),
          ctaButton('home-link-teams', 'Teams', 'dashboard:portal.defaults.linkTeams', 'teams'),
          ctaButton('home-link-mappools', 'Mappools', 'dashboard:portal.defaults.linkMappools', 'mappools'),
          ctaButton('home-link-brackets', 'Brackets', 'dashboard:portal.defaults.linkBrackets', 'brackets'),
          ctaButton('home-link-rules', 'Rules', 'dashboard:portal.defaults.linkRules', 'pages/rules'),
        ],
      },
      sectionHeading('home-overview-heading', 'Overview', 'dashboard:portal.defaults.homeOverviewHeading'),
      moduleBlock('home-overview', 'module_overview'),
      dividerBlock('home-div-1'),
      sectionHeading('home-live-heading', 'Live now', 'dashboard:portal.defaults.homeLiveHeading'),
      textBlock(
        'home-live-intro',
        'Matches that are live or about to start.',
        'dashboard:portal.defaults.homeLiveIntro',
      ),
      moduleBlock('home-live', 'module_live_matches'),
      dividerBlock('home-div-2'),
      {
        id: 'home-pulse',
        type: 'box',
        style: {},
        props: { layout: 'grid', gap: 16, columns: 2 },
        children: [
          {
            id: 'home-schedule-col',
            type: 'box',
            style: {},
            props: { layout: 'stack', gap: 12 },
            children: [
              sectionHeading('home-schedule-heading', 'Upcoming schedule', 'dashboard:portal.defaults.homeScheduleHeading'),
              {
                id: 'home-schedule',
                type: 'collection',
                style: {},
                props: {
                  source: 'matches',
                  limit: 6,
                  sort: 'scheduled_at',
                  layout: 'stack',
                  gap: 8,
                  emptyText: 'No upcoming matches yet.',
                },
                children: matchCollectionTemplate('home-sched'),
              },
            ],
          },
          {
            id: 'home-lobbies-col',
            type: 'box',
            style: {},
            props: { layout: 'stack', gap: 12 },
            children: [
              sectionHeading('home-lobbies-heading', 'Qualifier lobbies', 'dashboard:portal.defaults.homeLobbiesHeading'),
              textBlock(
                'home-lobbies-intro',
                'Join an open qualifier lobby as a team, or propose a new time from My team.',
                'dashboard:portal.defaults.homeLobbiesIntro',
              ),
              {
                id: 'home-lobbies',
                type: 'collection',
                style: {},
                props: {
                  source: 'lobbies',
                  limit: 6,
                  sort: 'scheduled_at',
                  layout: 'stack',
                  gap: 8,
                  emptyText: 'No open lobbies yet.',
                },
                children: lobbyCollectionTemplate('home-lobby'),
              },
            ],
          },
        ],
      },
      dividerBlock('home-div-3'),
      sectionHeading('home-mvp-heading', 'Spotlight', 'dashboard:portal.defaults.homeMvpHeading'),
      moduleBlock('home-mvp', 'module_mvp'),
      dividerBlock('home-div-4'),
      {
        id: 'home-more',
        type: 'box',
        style: {},
        props: { layout: 'grid', gap: 16, columns: 2 },
        children: [
          {
            id: 'home-standings-col',
            type: 'box',
            style: {},
            props: { layout: 'stack', gap: 12 },
            children: [
              sectionHeading('home-standings-heading', 'Standings', 'dashboard:portal.defaults.homeStandingsHeading'),
              { id: 'home-standings', type: 'embed_standings', style: {}, props: { limit: 8 } },
            ],
          },
          {
            id: 'home-mappools-col',
            type: 'box',
            style: {},
            props: { layout: 'stack', gap: 12 },
            children: [
              sectionHeading('home-mappools-heading', 'Mappools', 'dashboard:portal.defaults.homeMappoolsHeading'),
              { id: 'home-mappools', type: 'embed_mappool', style: {}, props: { limit: 6 } },
            ],
          },
        ],
      },
      dividerBlock('home-div-5'),
      textBlock(
        'home-closing',
        'Need the full rules or staff contacts? Open About and Staff from the navigation.',
        'dashboard:portal.defaults.homeClosing',
      ),
      {
        id: 'home-closing-links',
        type: 'box',
        style: {},
        props: { layout: 'row', gap: 8, wrap: true },
        children: [
          ctaButton('home-link-about', 'About', 'dashboard:portal.defaults.linkAbout', 'pages/about'),
          ctaButton('home-link-staff', 'Staff', 'dashboard:portal.defaults.linkStaff', 'staff'),
        ],
      },
    ]),
    systemPage('rules', 'rules', 'Rules', 1, [
      headingBlock('rules-title', 'Rules', 'dashboard:portal.defaults.rulesTitle', 1),
      textBlock(
        'rules-intro',
        'Edit these sections with your edition\'s real rules. They are a starting sheet, not final policy.',
        'dashboard:portal.defaults.rulesIntro',
      ),
      dividerBlock('rules-div-1'),
      sectionHeading('rules-general-h', 'General', 'dashboard:portal.defaults.rulesGeneralHeading'),
      textBlock(
        'rules-general',
        'Players must follow osu! community guidelines and staff instructions during the edition.',
        'dashboard:portal.defaults.rulesGeneralBody',
      ),
      sectionHeading('rules-reg-h', 'Registration', 'dashboard:portal.defaults.rulesRegistrationHeading'),
      textBlock(
        'rules-reg',
        'Register before the deadline. Rosters and eligibility are checked during screening.',
        'dashboard:portal.defaults.rulesRegistrationBody',
      ),
      sectionHeading('rules-match-h', 'Match conduct', 'dashboard:portal.defaults.rulesMatchHeading'),
      textBlock(
        'rules-match',
        'Be on time for scheduled matches. No-shows and delays may forfeit maps or the match per staff decision.',
        'dashboard:portal.defaults.rulesMatchBody',
      ),
      sectionHeading('rules-mappool-h', 'Mappools & scoring', 'dashboard:portal.defaults.rulesMappoolHeading'),
      textBlock(
        'rules-mappool',
        'Official mappools and win conditions for each round are published on this portal. Private pools are not allowed unless staff says otherwise.',
        'dashboard:portal.defaults.rulesMappoolBody',
      ),
      sectionHeading('rules-staff-h', 'Staff authority', 'dashboard:portal.defaults.rulesStaffHeading'),
      textBlock(
        'rules-staff',
        'Hosts and referees may pause, remake, or overturn results when needed for fairness. Disputes go through staff channels.',
        'dashboard:portal.defaults.rulesStaffBody',
      ),
    ]),
    systemPage('about', 'about', 'About', 2, [
      headingBlock('about-title', 'About', 'dashboard:portal.defaults.aboutTitle', 1),
      textBlock(
        'about-intro',
        'This portal is the public home for the edition: registration, teams, schedule, brackets, and mappools in one place.',
        'dashboard:portal.defaults.aboutIntro',
      ),
      dividerBlock('about-div-1'),
      sectionHeading('about-what-h', 'What you will find', 'dashboard:portal.defaults.aboutWhatHeading'),
      textBlock(
        'about-what',
        'Live and upcoming matches, standings, published mappools, staff contacts, and player tools such as registration and my team.',
        'dashboard:portal.defaults.aboutWhatBody',
      ),
      sectionHeading('about-nav-h', 'How to navigate', 'dashboard:portal.defaults.aboutNavHeading'),
      textBlock(
        'about-nav',
        'Use the side navigation for modules, or open custom pages from the site menu. Start with Register if sign-ups are open.',
        'dashboard:portal.defaults.aboutNavBody',
      ),
      {
        id: 'about-links',
        type: 'box',
        style: {},
        props: { layout: 'row', gap: 8, wrap: true },
        children: [
          ctaButton('about-link-register', 'Register', 'dashboard:portal.defaults.homeCtaRegister', 'register'),
          ctaButton('about-link-schedule', 'Schedule', 'dashboard:portal.defaults.linkSchedule', 'schedule'),
          ctaButton('about-link-rules', 'Rules', 'dashboard:portal.defaults.linkRules', 'pages/rules'),
        ],
      },
    ]),
    modulePage(
      'schedule',
      'schedule',
      'Schedule',
      10,
      'module_schedule',
      'schedulePage',
      'Upcoming and past matches for this edition.',
      { label: 'Brackets', i18nKey: 'dashboard:portal.defaults.linkBrackets', url: 'brackets' },
      [
        {
          id: 'schedule-list',
          type: 'collection',
          style: {},
          props: {
            source: 'matches',
            limit: 40,
            sort: 'scheduled_at',
            layout: 'stack',
            gap: 8,
            emptyText: 'No scheduled matches yet.',
          },
          children: matchCollectionTemplate('schedule'),
        },
      ],
    ),
    modulePage('matches', 'matches', 'Matches', 11, 'module_schedule', 'matchesPage', 'Browse match listings for this edition.', undefined, [
      {
        id: 'matches-list',
        type: 'collection',
        style: {},
        props: { source: 'matches', limit: 40, sort: 'scheduled_at_desc', layout: 'stack', gap: 8 },
        children: matchCollectionTemplate('matches'),
      },
    ]),
    detailPage('match_detail', 'match-detail', 'Match', 12, 'module_match_detail', 'matchDetail', 'Match details, lobby info, and results.'),
    modulePage('standings', 'standings', 'Standings', 13, 'module_standings', 'standingsPage', 'Current standings for divisions and rounds.'),
    modulePage(
      'brackets',
      'brackets',
      'Brackets',
      14,
      'module_brackets',
      'bracketsPage',
      'Elimination and playoff brackets.',
      undefined,
      [{ id: 'brackets-view', type: 'bracket', style: {}, props: {} }],
    ),
    modulePage('groups', 'groups', 'Groups', 15, 'module_groups', 'groupsPage', 'Group stage tables and placements.'),
    modulePage('teams', 'teams', 'Teams', 16, 'module_teams', 'teamsPage', 'Registered teams for this edition.', {
      label: 'Register', i18nKey: 'dashboard:portal.defaults.homeCtaRegister', url: 'register',
    }, [
      {
        id: 'teams-list',
        type: 'collection',
        style: {},
        props: { source: 'teams', limit: 60, sort: 'name', layout: 'grid', columns: 2, gap: 12 },
        children: [
          {
            id: 'teams-card',
            type: 'box',
            style: { paddingAll: 12, borderRadius: '0.75rem', borderWidth: 1 },
            props: { layout: 'row', gap: 12, alignItems: 'center' },
            children: [
              { id: 'teams-logo', type: 'field', style: {}, props: { path: 'logoUrl', variant: 'avatar' } },
              { id: 'teams-name', type: 'field', style: { fontWeight: 600 }, props: { path: 'label', variant: 'link', hrefPath: 'href' } },
            ],
          },
        ],
      },
    ]),
    detailPage('team_detail', 'team-detail', 'Team', 17, 'module_team_detail', 'teamDetail', 'Roster and results for a single team.'),
    modulePage('players', 'players', 'Players', 18, 'module_players', 'playersPage', 'Players taking part in this edition.'),
    detailPage('player_detail', 'player-detail', 'Player', 19, 'module_player_detail', 'playerDetail', 'Profile and match history for a player.'),
    modulePage('staff', 'staff', 'Staff', 20, 'module_staff', 'staffPage', 'Hosts, referees, and other staff for this edition.', undefined, [
      {
        id: 'staff-list',
        type: 'collection',
        style: {},
        props: { source: 'staff', limit: 40, sort: 'name', layout: 'stack', gap: 8 },
        children: [
          {
            id: 'staff-row',
            type: 'box',
            style: { paddingAll: 10, borderRadius: '0.75rem', borderWidth: 1 },
            props: { layout: 'row', gap: 12, alignItems: 'center' },
            children: [
              { id: 'staff-avatar', type: 'field', style: {}, props: { path: 'avatarUrl', variant: 'avatar' } },
              { id: 'staff-name', type: 'field', style: { fontWeight: 600 }, props: { path: 'label', variant: 'text' } },
              { id: 'staff-role', type: 'field', style: {}, props: { path: 'role', variant: 'chip' } },
            ],
          },
        ],
      },
    ]),
    modulePage('mappools', 'mappools', 'Mappools', 21, 'module_mappools', 'mappoolsPage', 'Published mappools by round.'),
    detailPage('mappool_detail', 'mappool-detail', 'Mappool', 22, 'module_mappool_detail', 'mappoolDetail', 'Beatmaps and mods for this mappool.'),
    modulePage('rounds', 'rounds', 'Rounds', 23, 'module_rounds', 'roundsPage', 'Rounds and stages for this edition.', undefined, [
      {
        id: 'rounds-list',
        type: 'collection',
        style: {},
        props: { source: 'rounds', limit: 40, sort: 'scheduled_at', layout: 'stack', gap: 8 },
        children: [
          {
            id: 'rounds-row',
            type: 'box',
            style: { paddingAll: 12, borderRadius: '0.75rem', borderWidth: 1 },
            props: { layout: 'row', gap: 12, justifyContent: 'space-between', alignItems: 'center' },
            children: [
              { id: 'rounds-label', type: 'field', style: { fontWeight: 600 }, props: { path: 'label', variant: 'text' } },
              { id: 'rounds-status', type: 'field', style: {}, props: { path: 'status', variant: 'chip' } },
            ],
          },
        ],
      },
    ]),
    modulePage(
      'lobbies',
      'lobbies',
      'Lobbies',
      24,
      'module_lobbies',
      'lobbiesPage',
      'Open and scheduled multiplayer lobbies. Captains can join qualifier lobbies here.',
      undefined,
      [
        {
          id: 'lobbies-list',
          type: 'collection',
          style: {},
          props: {
            source: 'lobbies',
            limit: 40,
            sort: 'scheduled_at',
            layout: 'stack',
            gap: 8,
            emptyText: 'No lobbies published yet.',
          },
          children: lobbyCollectionTemplate('lobbies'),
        },
        {
          id: 'lobbies-propose',
          type: 'form',
          style: { marginAll: 8, paddingAll: 16, borderRadius: '1rem', borderWidth: 1 },
          props: { layout: 'stack', gap: 12, action: 'schedule_propose' },
          children: [
            sectionHeading('lobbies-propose-h', 'Propose a lobby time', 'dashboard:portal.defaults.lobbiesProposeHeading'),
            {
              id: 'lobbies-kind',
              type: 'input',
              style: {},
              props: {
                name: 'kind',
                label: 'Request type',
                i18nLabelKey: 'dashboard:portal.defaults.inputScheduleKind',
                inputType: 'select',
                required: true,
                options: [
                  { value: 'qualifier_join', label: 'Join qualifier lobby' },
                  { value: 'qualifier_propose_lobby', label: 'Propose new lobby' },
                  { value: 'bracket_propose_time', label: 'Propose match time' },
                ],
              },
            },
            {
              id: 'lobbies-time',
              type: 'input',
              style: {},
              props: {
                name: 'schedule_at',
                label: 'Proposed time',
                i18nLabelKey: 'dashboard:portal.defaults.inputProposedTime',
                inputType: 'datetime',
                required: true,
              },
            },
            {
              id: 'lobbies-lobby-id',
              type: 'input',
              style: {},
              props: {
                name: 'lobby_id',
                label: 'Lobby id (for join / switch)',
                i18nLabelKey: 'dashboard:portal.defaults.inputLobbyId',
                inputType: 'text',
              },
            },
            {
              id: 'lobbies-submit',
              type: 'action',
              style: {},
              props: {
                label: 'Submit request',
                i18nKey: 'dashboard:portal.defaults.actionSubmitRequest',
                action: 'schedule_propose',
                variant: 'solid',
              },
            },
          ],
        },
      ],
    ),
    modulePage('stats', 'stats', 'Stats', 25, 'module_stats', 'statsPage', 'Player and team statistics for this edition.'),
    modulePage('free_agents', 'free-agents', 'Free agents', 26, 'module_free_agents', 'freeAgentsPage', 'Players looking for a team.', {
      label: 'Register', i18nKey: 'dashboard:portal.defaults.homeCtaRegister', url: 'register',
    }),
    modulePage(
      'register',
      'register',
      'Register',
      27,
      'module_register',
      'registerPage',
      'Sign up for this edition when registration is open.',
      undefined,
      [
        {
          id: 'register-grid',
          type: 'box',
          style: {},
          props: { layout: 'grid', gap: 16, columns: 2 },
          children: [
            {
              id: 'register-player-form',
              type: 'form',
              style: { paddingAll: 16, borderRadius: '1rem', borderWidth: 1 },
              props: { layout: 'stack', gap: 12, action: 'register_player' },
              children: [
                sectionHeading('register-player-h', 'Register as player', 'dashboard:portal.defaults.registerPlayerHeading'),
                textBlock(
                  'register-player-hint',
                  'Join the player pool for this edition.',
                  'dashboard:portal.defaults.registerPlayerHint',
                ),
                {
                  id: 'register-player-submit',
                  type: 'action',
                  style: {},
                  props: {
                    label: 'Register',
                    i18nKey: 'dashboard:portal.defaults.homeCtaRegister',
                    action: 'register_player',
                    variant: 'solid',
                  },
                },
              ],
            },
            {
              id: 'register-team-form',
              type: 'form',
              style: { paddingAll: 16, borderRadius: '1rem', borderWidth: 1 },
              props: { layout: 'stack', gap: 12, action: 'register_team' },
              children: [
                sectionHeading('register-team-h', 'Create a team', 'dashboard:portal.defaults.registerTeamHeading'),
                {
                  id: 'register-team-name',
                  type: 'input',
                  style: {},
                  props: {
                    name: 'name',
                    label: 'Team name',
                    i18nLabelKey: 'dashboard:portal.defaults.inputTeamName',
                    inputType: 'text',
                    required: true,
                  },
                },
                {
                  id: 'register-team-submit',
                  type: 'action',
                  style: {},
                  props: {
                    label: 'Create team',
                    i18nKey: 'dashboard:portal.defaults.actionCreateTeam',
                    action: 'register_team',
                    variant: 'solid',
                  },
                },
              ],
            },
            {
              id: 'register-fa-form',
              type: 'form',
              style: { paddingAll: 16, borderRadius: '1rem', borderWidth: 1 },
              props: { layout: 'stack', gap: 12, action: 'register_free_agent' },
              children: [
                sectionHeading('register-fa-h', 'Join as free agent', 'dashboard:portal.defaults.registerFaHeading'),
                {
                  id: 'register-fa-submit',
                  type: 'action',
                  style: {},
                  props: {
                    label: 'Join free agents',
                    i18nKey: 'dashboard:portal.defaults.actionJoinFa',
                    action: 'register_free_agent',
                    variant: 'outline',
                  },
                },
              ],
            },
            {
              id: 'register-staff-form',
              type: 'form',
              style: { paddingAll: 16, borderRadius: '1rem', borderWidth: 1 },
              props: { layout: 'stack', gap: 12, action: 'register_staff' },
              children: [
                sectionHeading('register-staff-h', 'Apply as staff', 'dashboard:portal.defaults.registerStaffHeading'),
                {
                  id: 'register-staff-roles',
                  type: 'input',
                  style: {},
                  props: {
                    name: 'roles',
                    label: 'Preferred roles',
                    i18nLabelKey: 'dashboard:portal.defaults.inputStaffRoles',
                    inputType: 'text',
                    placeholder: 'referee, streamer',
                  },
                },
                {
                  id: 'register-staff-submit',
                  type: 'action',
                  style: {},
                  props: {
                    label: 'Apply',
                    i18nKey: 'dashboard:portal.defaults.actionApplyStaff',
                    action: 'register_staff',
                    variant: 'outline',
                  },
                },
              ],
            },
          ],
        },
      ],
    ),
    modulePage('screening', 'screening', 'Screening', 28, 'module_screening', 'screeningPage', 'Screening status and appeals for your registration.'),
    modulePage('my_team', 'my-team', 'My team', 29, 'module_my_team', 'myTeamPage', 'Your team roster, availability, and match tools.'),
  ];
}

export function defaultTournamentPortalPages(): PortalPage[] {
  return [
    systemPage('home', 'home', 'Home', 0, [
      {
        id: 'tournament-hero',
        type: 'hero',
        style: {},
        props: {
          title: 'Tournament',
          subtitle: 'Browse editions and join the competition.',
          i18nKey: 'dashboard:portal.defaults.tournamentHomeTitle',
          i18nSubtitleKey: 'dashboard:portal.defaults.tournamentHomeSubtitle',
        },
      },
      textBlock(
        'tournament-intro',
        'Each edition has its own schedule, teams, mappools, and registration.',
        'dashboard:portal.defaults.tournamentHomeIntro',
      ),
      moduleBlock('tournament-editions', 'module_edition_grid'),
      textBlock(
        'tournament-closing',
        'Open an edition to see the full public portal for that season.',
        'dashboard:portal.defaults.tournamentHomeClosing',
      ),
    ]),
  ];
}

/**
 * Force-refresh system page block trees from `defaultPortalPages()` while keeping
 * theme, components, custom pages, and per-system title/slug/published/order.
 */
export function reseedEditionPortalSystemPages(portal: unknown): EditionPortal {
  const normalized = normalizePortal(portal);
  const defaults = defaultPortalPages();
  const byKey = new Map(
    defaults
      .filter((page) => page.kind === 'system' && page.systemKey)
      .map((page) => [page.systemKey!, page]),
  );
  const seen = new Set<string>();
  const pages: PortalPage[] = normalized.pages.map((page) => {
    if (page.kind !== 'system' || !page.systemKey) return page;
    const seed = byKey.get(page.systemKey);
    if (!seed) return page;
    seen.add(page.systemKey);
    return {
      ...page,
      blocks: seed.blocks.map((block) => clonePortalBlockKeepIds(block)),
    };
  });
  for (const seed of defaults) {
    if (seed.kind !== 'system' || !seed.systemKey || seen.has(seed.systemKey)) continue;
    pages.push({
      ...seed,
      blocks: seed.blocks.map((block) => clonePortalBlockKeepIds(block)),
    });
  }
  return normalizePortal({
    ...normalized,
    pages: pages.sort((a, b) => a.order - b.order),
  });
}

/** Reseed tournament hub home blocks from `defaultTournamentPortalPages()`. */
export function reseedTournamentPortalSystemPages(portal: unknown): EditionPortal {
  const normalized = normalizeTournamentPortal(portal);
  const seedHome = defaultTournamentPortalPages().find((page) => page.systemKey === 'home');
  if (!seedHome) return normalized;
  const pages = normalized.pages.map((page) => {
    if (page.systemKey !== 'home') return page;
    return {
      ...page,
      blocks: seedHome.blocks.map((block) => clonePortalBlockKeepIds(block)),
    };
  });
  if (!pages.some((page) => page.systemKey === 'home')) {
    pages.push({
      ...seedHome,
      blocks: seedHome.blocks.map((block) => clonePortalBlockKeepIds(block)),
    });
  }
  return normalizeTournamentPortal({
    ...normalized,
    pages: pages.sort((a, b) => a.order - b.order),
  });
}

export function defaultPortal(): EditionPortal {
  return { pages: defaultPortalPages() };
}

export function defaultTournamentPortal(): EditionPortal {
  return { pages: defaultTournamentPortalPages() };
}

/** Deep clone that keeps every node's own id (reseed / copy of a seed tree). */
export function clonePortalBlockKeepIds(block: PortalBlock): PortalBlock {
  return clonePortalBlockDeep(block, (source) => source.id);
}

export function clonePortalBlockDeep(
  block: PortalBlock,
  idFactory: (source: PortalBlock) => string,
): PortalBlock {
  const next: PortalBlock = {
    id: idFactory(block),
    type: block.type,
    style: { ...block.style },
    props: { ...block.props },
    ...(block.name ? { name: block.name } : {}),
  };
  if (block.type === 'box' || block.type === 'collection' || block.type === 'form') {
    next.children = (block.children ?? []).map((child) => clonePortalBlockDeep(child, idFactory));
  }
  return next;
}

function sanitizeHttpUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const trimmed = value.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  if (/javascript\s*:/i.test(trimmed)) return null;
  return trimmed.slice(0, 2048);
}

function sanitizeCssLength(value: unknown): number | string | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.toLowerCase() === 'auto') return 'auto';
    if (/^-?\d+(\.\d+)?(px|%|em|rem)?$/i.test(trimmed) && trimmed.length <= 32) return trimmed;
  }
  return undefined;
}

function sanitizeSpacing(value: unknown): Record<string, number | string> | undefined {
  if (!isObject(value)) return undefined;
  const next: Record<string, number | string> = {};
  for (const side of ['top', 'right', 'bottom', 'left'] as const) {
    const cleaned = sanitizeCssLength(value[side]);
    if (cleaned !== undefined) next[side] = cleaned;
  }
  return Object.keys(next).length ? next : undefined;
}

function sanitizeCorners(value: unknown): Record<string, number | string> | undefined {
  if (!isObject(value)) return undefined;
  const next: Record<string, number | string> = {};
  for (const corner of ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'] as const) {
    const cleaned = sanitizeCssLength(value[corner]);
    if (cleaned !== undefined) next[corner] = cleaned;
  }
  return Object.keys(next).length ? next : undefined;
}

function sanitizeColor(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim().slice(0, 64);
  if (!/^(#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})|rgba?\([^)]{1,48}\)|transparent)$/i.test(trimmed)) {
    return undefined;
  }
  return trimmed.replace(dangerousCss, '');
}

export function sanitizePortalBlockStyle(style: unknown): PortalBlockStyle {
  if (!isObject(style)) return {};
  const out: PortalBlockStyle = {};
  const margin = sanitizeSpacing(style.margin);
  const padding = sanitizeSpacing(style.padding);
  const borderRadiusCorners = sanitizeCorners(style.borderRadiusCorners);
  if (margin) out.margin = margin;
  if (padding) out.padding = padding;
  if (borderRadiusCorners) out.borderRadiusCorners = borderRadiusCorners;
  for (const key of ['marginAll', 'paddingAll', 'width', 'height', 'maxWidth', 'minHeight', 'fontSize', 'lineHeight', 'letterSpacing', 'borderRadius', 'borderWidth'] as const) {
    const cleaned = sanitizeCssLength(style[key]);
    if (cleaned !== undefined) out[key] = cleaned;
  }
  if (style.align === 'left' || style.align === 'center' || style.align === 'right') out.align = style.align;
  if (style.justify === 'start' || style.justify === 'center' || style.justify === 'end' || style.justify === 'space-between') {
    out.justify = style.justify;
  }
  if (typeof style.fontFamily === 'string' && style.fontFamily.trim()) {
    out.fontFamily = style.fontFamily.trim().slice(0, 128).replace(dangerousCss, '');
  }
  if (style.fontWeight === 'normal' || style.fontWeight === 'bold') out.fontWeight = style.fontWeight;
  else if (typeof style.fontWeight === 'number' && style.fontWeight >= 100 && style.fontWeight <= 900) {
    out.fontWeight = Math.round(style.fontWeight);
  }
  if (style.fontStyle === 'normal' || style.fontStyle === 'italic') out.fontStyle = style.fontStyle;
  if (style.textAlign === 'left' || style.textAlign === 'center' || style.textAlign === 'right' || style.textAlign === 'justify') {
    out.textAlign = style.textAlign;
  }
  const color = sanitizeColor(style.color);
  const backgroundColor = sanitizeColor(style.backgroundColor);
  const borderColor = sanitizeColor(style.borderColor);
  if (color) out.color = color;
  if (backgroundColor) out.backgroundColor = backgroundColor;
  if (borderColor) out.borderColor = borderColor;
  const backgroundImage = sanitizeHttpUrl(style.backgroundImage);
  if (backgroundImage) out.backgroundImage = backgroundImage;
  if (typeof style.opacity === 'number' && style.opacity >= 0 && style.opacity <= 1) out.opacity = style.opacity;
  if (style.boxShadow === 'none' || style.boxShadow === 'sm' || style.boxShadow === 'md' || style.boxShadow === 'lg') {
    out.boxShadow = style.boxShadow;
  }
  if (style.position === 'relative' || style.position === 'absolute' || style.position === 'sticky') {
    out.position = style.position;
  }
  for (const key of ['top', 'right', 'bottom', 'left'] as const) {
    const cleaned = sanitizeCssLength(style[key]);
    if (cleaned !== undefined) out[key] = cleaned;
  }
  if (
    style.overflow === 'visible'
    || style.overflow === 'hidden'
    || style.overflow === 'auto'
    || style.overflow === 'scroll'
  ) {
    out.overflow = style.overflow;
  }
  if (style.zIndex === 'auto') out.zIndex = 'auto';
  else if (typeof style.zIndex === 'number' && Number.isInteger(style.zIndex) && style.zIndex >= -20 && style.zIndex <= 100) {
    out.zIndex = style.zIndex;
  }
  return out;
}

function sanitizeStylePartial(value: unknown): PortalBlockStyle | undefined {
  if (!isObject(value)) return undefined;
  const next = sanitizePortalBlockStyle(value);
  return Object.keys(next).length ? next : undefined;
}

function normalizePositiveId(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return Math.floor(value);
  if (typeof value === 'string' && /^\d{1,18}$/.test(value.trim())) {
    const n = Number(value.trim());
    if (Number.isInteger(n) && n > 0) return n;
  }
  return undefined;
}

function normalizeEmbedProps(props: JsonObject): JsonObject {
  const out: JsonObject = {};
  if (typeof props.limit === 'number' && Number.isFinite(props.limit) && props.limit > 0) {
    out.limit = Math.min(500, Math.floor(props.limit));
  }
  const divisionId = normalizePositiveId(props.division_id) ?? normalizePositiveId(props.phase_id);
  if (divisionId !== undefined) out.division_id = divisionId;
  // Keep legacy phase_id only when no division_id was provided.
  if (out.division_id === undefined) {
    const phaseId = normalizePositiveId(props.phase_id);
    if (phaseId !== undefined) out.phase_id = phaseId;
  }
  const mappoolId = normalizePositiveId(props.mappool_id);
  if (mappoolId !== undefined) out.mappool_id = mappoolId;
  return out;
}

function normalizeModuleProps(props: JsonObject): JsonObject {
  const out: JsonObject = {};
  if (typeof props.limit === 'number' && Number.isFinite(props.limit) && props.limit > 0) {
    out.limit = Math.min(500, Math.floor(props.limit));
  }
  const divisionId = normalizePositiveId(props.division_id);
  if (divisionId !== undefined) out.division_id = divisionId;
  if (typeof props.view === 'string' && props.view.trim()) {
    out.view = sanitizePlainText(props.view, 64);
  }
  return out;
}

function normalizeBoxProps(props: JsonObject): JsonObject {
  const out: JsonObject = {
    layout: props.layout === 'row' || props.layout === 'grid' ? props.layout : 'stack',
  };
  const gap = sanitizeCssLength(props.gap);
  if (gap !== undefined) out.gap = gap;
  if (props.columns === 1 || props.columns === 2 || props.columns === 3 || props.columns === 4) {
    out.columns = props.columns;
  }
  if (typeof props.wrap === 'boolean') out.wrap = props.wrap;
  if (
    props.alignItems === 'start'
    || props.alignItems === 'center'
    || props.alignItems === 'end'
    || props.alignItems === 'stretch'
  ) {
    out.alignItems = props.alignItems;
  }
  if (
    props.justifyContent === 'start'
    || props.justifyContent === 'center'
    || props.justifyContent === 'end'
    || props.justifyContent === 'space-between'
  ) {
    out.justifyContent = props.justifyContent;
  }
  return out;
}

const PORTAL_DATA_SOURCES = new Set([
  'rounds',
  'matches',
  'matches_live',
  'teams',
  'players',
  'staff',
  'referees',
  'standings',
  'mappools',
  'mappool_maps',
  'media',
  'stats_mvp',
  'lobbies',
]);

const PORTAL_ACTIONS = new Set([
  'register_player',
  'register_team',
  'register_free_agent',
  'register_staff',
  'schedule_propose',
  'schedule_peer_accept',
  'lobby_join',
  'navigate',
]);

function normalizeCollectionProps(props: JsonObject): JsonObject {
  const out = normalizeBoxProps(props);
  out.source = typeof props.source === 'string' && PORTAL_DATA_SOURCES.has(props.source)
    ? props.source
    : 'matches';
  if (typeof props.limit === 'number' && Number.isFinite(props.limit) && props.limit > 0) {
    out.limit = Math.min(500, Math.floor(props.limit));
  }
  const divisionId = normalizePositiveId(props.division_id);
  if (divisionId !== undefined) out.division_id = divisionId;
  if (typeof props.live === 'boolean') out.live = props.live;
  if (typeof props.emptyText === 'string' && props.emptyText.trim()) {
    out.emptyText = sanitizePlainText(props.emptyText, 256);
  }
  if (
    props.sort === 'asc'
    || props.sort === 'desc'
    || props.sort === 'scheduled_at'
    || props.sort === 'scheduled_at_desc'
    || props.sort === 'name'
    || props.sort === 'name_desc'
  ) {
    out.sort = props.sort;
  }
  if (isObject(props.filter)) {
    const filter: JsonObject = {};
    if (typeof props.filter.status === 'string' && props.filter.status.trim()) {
      filter.status = sanitizePlainText(props.filter.status, 64);
    }
    if (typeof props.filter.role === 'string' && props.filter.role.trim()) {
      filter.role = sanitizePlainText(props.filter.role, 64);
    }
    const roundId = normalizePositiveId(props.filter.round_id);
    if (roundId !== undefined) filter.round_id = roundId;
    if (typeof props.filter.liveOnly === 'boolean') filter.liveOnly = props.filter.liveOnly;
    if (Object.keys(filter).length) out.filter = filter;
  }
  return out;
}

function normalizeFieldProps(props: JsonObject): JsonObject {
  const out: JsonObject = {
    path: typeof props.path === 'string' && props.path.trim()
      ? sanitizePlainText(props.path, 64)
      : 'label',
    variant:
      props.variant === 'image'
      || props.variant === 'avatar'
      || props.variant === 'chip'
      || props.variant === 'datetime'
      || props.variant === 'link'
      || props.variant === 'score'
        ? props.variant
        : 'text',
  };
  if (typeof props.fallback === 'string' && props.fallback.trim()) {
    out.fallback = sanitizePlainText(props.fallback, 128);
  }
  if (typeof props.hrefPath === 'string' && props.hrefPath.trim()) {
    out.hrefPath = sanitizePlainText(props.hrefPath, 64);
  }
  return out;
}

type NormalizeBudget = { nodes: number; maxNodes: number };

export function normalizePortalBlock(
  entry: unknown,
  index: number,
  depth = 1,
  budget: NormalizeBudget = { nodes: 0, maxNodes: PORTAL_MAX_NODES_PER_PAGE },
): PortalBlock | null {
  if (!isObject(entry)) return null;
  if (depth > PORTAL_MAX_DEPTH) return null;
  if (budget.nodes >= budget.maxNodes) return null;
  const type = typeof entry.type === 'string' ? entry.type : '';
  if (!PORTAL_BLOCK_TYPES.has(type)) return null;
  budget.nodes += 1;
  const id = typeof entry.id === 'string' && entry.id.trim()
    ? entry.id.trim().slice(0, 64)
    : typeof entry.id === 'number' && Number.isFinite(entry.id)
      ? String(entry.id)
      : `block-${index}`;
  const style = sanitizePortalBlockStyle(entry.style);
  const rawProps = isObject(entry.props) ? entry.props : {};
  let props: JsonObject = {};

  switch (type as PortalBlockType) {
    case 'box':
      props = normalizeBoxProps(rawProps);
      break;
    case 'collection':
      props = normalizeCollectionProps(rawProps);
      break;
    case 'field':
      props = normalizeFieldProps(rawProps);
      break;
    case 'spacer':
      props = {};
      break;
    case 'hero':
      props = {
        title: sanitizePlainText(rawProps.title, 256),
        subtitle: sanitizePlainText(rawProps.subtitle, 512),
        ...(typeof rawProps.i18nKey === 'string' && rawProps.i18nKey.trim()
          ? { i18nKey: sanitizePlainText(rawProps.i18nKey, 160) }
          : {}),
        ...(typeof rawProps.i18nSubtitleKey === 'string' && rawProps.i18nSubtitleKey.trim()
          ? { i18nSubtitleKey: sanitizePlainText(rawProps.i18nSubtitleKey, 160) }
          : {}),
        ...(typeof rawProps.i18nCtaKey === 'string' && rawProps.i18nCtaKey.trim()
          ? { i18nCtaKey: sanitizePlainText(rawProps.i18nCtaKey, 160) }
          : {}),
        imageUrl: sanitizeHttpUrl(rawProps.imageUrl),
        variant: rawProps.variant === 'panel' ? 'panel' : 'banner',
        useBrandBanner: rawProps.useBrandBanner !== false,
        ...(typeof rawProps.ctaLabel === 'string' ? { ctaLabel: sanitizePlainText(rawProps.ctaLabel, 64) } : {}),
        ctaUrl: sanitizePortalLinkUrl(rawProps.ctaUrl),
      };
      break;
    case 'form':
      props = {
        ...normalizeBoxProps(rawProps),
        ...(typeof rawProps.action === 'string' && PORTAL_ACTIONS.has(rawProps.action)
          ? { action: rawProps.action }
          : {}),
        ...(typeof rawProps.submitLabel === 'string'
          ? { submitLabel: sanitizePlainText(rawProps.submitLabel, 64) }
          : {}),
        ...(typeof rawProps.i18nSubmitKey === 'string' && rawProps.i18nSubmitKey.trim()
          ? { i18nSubmitKey: sanitizePlainText(rawProps.i18nSubmitKey, 160) }
          : {}),
      };
      break;
    case 'input':
      props = {
        name: typeof rawProps.name === 'string' && rawProps.name.trim()
          ? sanitizePlainText(rawProps.name, 64)
          : 'field',
        label: sanitizePlainText(rawProps.label, 128),
        ...(typeof rawProps.i18nLabelKey === 'string' && rawProps.i18nLabelKey.trim()
          ? { i18nLabelKey: sanitizePlainText(rawProps.i18nLabelKey, 160) }
          : {}),
        inputType:
          rawProps.inputType === 'datetime'
          || rawProps.inputType === 'select'
          || rawProps.inputType === 'hidden'
          || rawProps.inputType === 'textarea'
            ? rawProps.inputType
            : 'text',
        ...(typeof rawProps.placeholder === 'string'
          ? { placeholder: sanitizePlainText(rawProps.placeholder, 128) }
          : {}),
        required: rawProps.required === true,
        ...(Array.isArray(rawProps.options)
          ? {
              options: rawProps.options
                .filter(isObject)
                .slice(0, 32)
                .map((opt) => ({
                  value: sanitizePlainText(opt.value, 64),
                  label: sanitizePlainText(opt.label, 128),
                })),
            }
          : {}),
      };
      break;
    case 'action':
      props = {
        label: sanitizePlainText(rawProps.label, 64) || 'Submit',
        ...(typeof rawProps.i18nKey === 'string' && rawProps.i18nKey.trim()
          ? { i18nKey: sanitizePlainText(rawProps.i18nKey, 160) }
          : {}),
        action: typeof rawProps.action === 'string' && PORTAL_ACTIONS.has(rawProps.action)
          ? rawProps.action
          : 'navigate',
        variant:
          rawProps.variant === 'outline' || rawProps.variant === 'ghost'
            ? rawProps.variant
            : 'solid',
        ...(Array.isArray(rawProps.payloadFromItem)
          ? {
              payloadFromItem: rawProps.payloadFromItem
                .filter((p): p is string => typeof p === 'string' && Boolean(p.trim()))
                .slice(0, 16)
                .map((p) => sanitizePlainText(p, 64)),
            }
          : {}),
        url: sanitizePortalLinkUrl(rawProps.url),
      };
      break;
    case 'bracket':
      props = {
        ...(normalizePositiveId(rawProps.division_id) !== undefined
          ? { division_id: normalizePositiveId(rawProps.division_id) }
          : {}),
        ...(normalizePositiveId(rawProps.bracket_id) !== undefined
          ? { bracket_id: normalizePositiveId(rawProps.bracket_id) }
          : {}),
        ...(typeof rawProps.emptyText === 'string' && rawProps.emptyText.trim()
          ? { emptyText: sanitizePlainText(rawProps.emptyText, 256) }
          : {}),
      };
      break;
    case 'heading':
      props = {
        text: sanitizePlainText(rawProps.text, 256),
        ...(typeof rawProps.i18nKey === 'string' && rawProps.i18nKey.trim()
          ? { i18nKey: sanitizePlainText(rawProps.i18nKey, 160) }
          : {}),
        level: typeof rawProps.level === 'number' && rawProps.level >= 1 && rawProps.level <= 3
          ? Math.floor(rawProps.level) : 2,
      };
      break;
    case 'text':
      props = {
        text: sanitizePlainText(rawProps.text, 20_000),
        ...(typeof rawProps.i18nKey === 'string' && rawProps.i18nKey.trim()
          ? { i18nKey: sanitizePlainText(rawProps.i18nKey, 160) }
          : {}),
      };
      break;
    case 'image':
      props = {
        src: sanitizeHttpUrl(rawProps.src),
        ...(typeof rawProps.srcField === 'string' && rawProps.srcField.trim()
          ? { srcField: sanitizePlainText(rawProps.srcField, 64) }
          : {}),
        alt: sanitizePlainText(rawProps.alt, 256),
        objectFit: rawProps.objectFit === 'contain' ? 'contain' : 'cover',
        loading: rawProps.loading === 'eager' ? 'eager' : 'lazy',
        decoding: rawProps.decoding === 'sync' || rawProps.decoding === 'auto' ? rawProps.decoding : 'async',
        ...(rawProps.fetchPriority === 'high' || rawProps.fetchPriority === 'low' || rawProps.fetchPriority === 'auto'
          ? { fetchPriority: rawProps.fetchPriority }
          : {}),
      };
      break;
    case 'video': {
      const src = sanitizeHttpUrl(rawProps.src);
      const provider = detectVideoProvider(src, rawProps.provider);
      const autoplay = rawProps.autoplay === true;
      props = {
        provider,
        src,
        poster: sanitizeHttpUrl(rawProps.poster),
        ...(typeof rawProps.title === 'string' ? { title: sanitizePlainText(rawProps.title, 128) } : {}),
        autoplay,
        muted: rawProps.muted === false ? false : true,
        loop: rawProps.loop === true,
        controls: rawProps.controls === false ? false : true,
        preload: rawProps.preload === 'none' || rawProps.preload === 'auto' ? rawProps.preload : 'metadata',
        lazy: rawProps.lazy === false ? false : true,
        aspectRatio: rawProps.aspectRatio === '4:3' || rawProps.aspectRatio === '1:1' || rawProps.aspectRatio === '9:16'
          ? rawProps.aspectRatio
          : '16:9',
      };
      break;
    }
    case 'button':
      props = {
        label: sanitizePlainText(rawProps.label, 64),
        ...(typeof rawProps.i18nKey === 'string' && rawProps.i18nKey.trim()
          ? { i18nKey: sanitizePlainText(rawProps.i18nKey, 160) }
          : {}),
        url: sanitizePortalLinkUrl(rawProps.url),
        variant: rawProps.variant === 'outline' || rawProps.variant === 'ghost' ? rawProps.variant : 'solid',
      };
      break;
    case 'divider': {
      const thickness = sanitizeCssLength(rawProps.thickness);
      props = thickness !== undefined ? { thickness } : {};
      break;
    }
    case 'instance': {
      const componentId = typeof rawProps.componentId === 'string' && rawProps.componentId.trim()
        ? rawProps.componentId.trim().slice(0, 64)
        : '';
      if (!componentId) return null;
      props = {
        componentId,
        ...(typeof rawProps.variantId === 'string' && rawProps.variantId.trim()
          ? { variantId: rawProps.variantId.trim().slice(0, 64) }
          : {}),
      };
      break;
    }
    case 'embed_roster':
    case 'embed_schedule':
    case 'embed_standings':
    case 'embed_mappool':
      props = normalizeEmbedProps(rawProps);
      break;
    default:
      if (PORTAL_MODULE_TYPES.has(type)) {
        props = normalizeModuleProps(rawProps);
      } else {
        return null;
      }
  }

  const name = typeof entry.name === 'string' && entry.name.trim()
    ? sanitizePlainText(entry.name, 64)
    : undefined;
  const styleByBreakpoint = isObject(entry.styleByBreakpoint)
    ? {
        ...(sanitizeStylePartial(entry.styleByBreakpoint.tablet)
          ? { tablet: sanitizeStylePartial(entry.styleByBreakpoint.tablet) }
          : {}),
        ...(sanitizeStylePartial(entry.styleByBreakpoint.mobile)
          ? { mobile: sanitizeStylePartial(entry.styleByBreakpoint.mobile) }
          : {}),
      }
    : undefined;
  const styleStates = isObject(entry.styleStates)
    ? {
        ...(sanitizeStylePartial(entry.styleStates.hover)
          ? { hover: sanitizeStylePartial(entry.styleStates.hover) }
          : {}),
        ...(sanitizeStylePartial(entry.styleStates.focus)
          ? { focus: sanitizeStylePartial(entry.styleStates.focus) }
          : {}),
      }
    : undefined;
  const block: PortalBlock = {
    id,
    type: type as PortalBlockType,
    style,
    props,
    ...(name ? { name } : {}),
    ...(styleByBreakpoint && Object.keys(styleByBreakpoint).length
      ? { styleByBreakpoint }
      : {}),
    ...(styleStates && Object.keys(styleStates).length ? { styleStates } : {}),
  };
  if (type === 'box' || type === 'collection' || type === 'form') {
    const childrenSource = Array.isArray(entry.children) ? entry.children.slice(0, PORTAL_MAX_CHILDREN) : [];
    block.children = childrenSource
      .map((child, childIndex) => normalizePortalBlock(child, childIndex, depth + 1, budget))
      .filter((child): child is PortalBlock => child !== null);
  }
  return block;
}

function resolvePageKind(
  entry: JsonObject,
  slug: string,
): { kind: PortalPageKind; systemKey?: EditionPortalSystemKey } {
  const rawKey = typeof entry.systemKey === 'string' ? entry.systemKey : undefined;
  if (entry.kind === 'system') {
    const systemKey = (rawKey && EDITION_SYSTEM_KEYS.has(rawKey)
      ? rawKey
      : KNOWN_SYSTEM_SLUGS[slug]) as EditionPortalSystemKey | undefined;
    if (systemKey) return { kind: 'system', systemKey };
    return { kind: 'custom' };
  }
  if (entry.kind === 'custom') return { kind: 'custom' };
  // Legacy pages: promote known slugs to system pages.
  const legacyKey = KNOWN_SYSTEM_SLUGS[slug];
  if (legacyKey) return { kind: 'system', systemKey: legacyKey };
  return { kind: 'custom' };
}

function mergeDefaultSystemPages(pages: PortalPage[]): PortalPage[] {
  const defaults = defaultPortalPages();
  const byKey = new Map<string, PortalPage>();
  for (const page of pages) {
    const key = page.kind === 'system' && page.systemKey ? `system:${page.systemKey}` : `custom:${page.id}`;
    byKey.set(key, page);
  }
  for (const seed of defaults) {
    if (seed.kind !== 'system' || !seed.systemKey) continue;
    const key = `system:${seed.systemKey}`;
    if (!byKey.has(key)) byKey.set(key, seed);
  }
  return [...byKey.values()].sort((a, b) => a.order - b.order);
}

export function normalizePortalPages(
  pages: unknown,
  options: { seedSystemPages?: boolean } = {},
): PortalPage[] {
  const seedSystemPages = options.seedSystemPages !== false;
  const hasBlocks = Array.isArray(pages)
    && pages.some((page) => isObject(page) && Array.isArray(page.blocks) && page.blocks.length > 0);
  const source = hasBlocks ? pages : defaultPortalPages();
  const seenIds = new Set<string>();
  let portalNodeCount = 0;
  const normalized = source.flatMap((entry, index) => {
    if (!isObject(entry)) return [];
    if (portalNodeCount >= PORTAL_MAX_NODES_PER_PORTAL) return [];
    const id = typeof entry.id === 'string' && entry.id.trim()
      ? entry.id.trim()
      : typeof entry.id === 'number' && Number.isFinite(entry.id)
        ? String(entry.id)
        : `page-${index}`;
    const slugRaw = typeof entry.slug === 'string' && entry.slug.trim() ? entry.slug.trim() : id;
    const slug = slugRaw.toLowerCase();
    const title = typeof entry.title === 'string' && entry.title.trim() ? entry.title.trim() : id;
    const { kind, systemKey } = resolvePageKind(entry, slug);
    const blocksSource = Array.isArray(entry.blocks) ? entry.blocks : [];
    const budget: NormalizeBudget = {
      nodes: 0,
      maxNodes: Math.min(PORTAL_MAX_NODES_PER_PAGE, PORTAL_MAX_NODES_PER_PORTAL - portalNodeCount),
    };
    const blocks = blocksSource
      .map((block, blockIndex) => normalizePortalBlock(block, blockIndex, 1, budget))
      .filter((block): block is PortalBlock => block !== null);
    // Ensure unique block ids within the page.
    const pageIds = new Set<string>();
    const claimId = (rawId: string, blockIndex: number) => {
      let nextId = rawId;
      let n = 0;
      while (pageIds.has(nextId) || seenIds.has(`${id}:${nextId}`)) {
        nextId = `${rawId}-${blockIndex}-${n}`;
        n += 1;
      }
      pageIds.add(nextId);
      seenIds.add(`${id}:${nextId}`);
      return nextId;
    };
    const dedupe = (list: PortalBlock[]): PortalBlock[] => list.flatMap((block, blockIndex) => {
      const nextId = claimId(block.id, blockIndex);
      if (block.type === 'box' || block.type === 'collection' || block.type === 'form') {
        return [{ ...block, id: nextId, children: dedupe(block.children ?? []) }];
      }
      return [{ ...block, id: nextId }];
    });
    const uniqueBlocks = dedupe(blocks);
    portalNodeCount += budget.nodes;
    return [{
      id,
      slug,
      title,
      published: entry.published === true,
      order: typeof entry.order === 'number' && Number.isFinite(entry.order) ? entry.order : index,
      kind,
      ...(systemKey ? { systemKey } : {}),
      blocks: uniqueBlocks,
    }];
  });
  const sorted = normalized.sort((a, b) => a.order - b.order);
  return seedSystemPages ? mergeDefaultSystemPages(sorted) : sorted;
}

function normalizePortalComponents(value: unknown): PortalComponent[] {
  if (!Array.isArray(value)) return [];
  const budget: NormalizeBudget = { nodes: 0, maxNodes: PORTAL_MAX_NODES_PER_PORTAL };
  const out: PortalComponent[] = [];
  for (let index = 0; index < Math.min(value.length, 48); index += 1) {
    const entry = value[index];
    if (!isObject(entry)) continue;
    const id = typeof entry.id === 'string' && entry.id.trim()
      ? entry.id.trim().slice(0, 64)
      : `component-${index}`;
    const name = sanitizePlainText(entry.name, 64) || `Component ${index + 1}`;
    const master = normalizePortalBlock(entry.master, index, 1, budget);
    if (!master) continue;
    const variantsRaw = Array.isArray(entry.variants) ? entry.variants.slice(0, 24) : [];
    const variants = variantsRaw.flatMap((variant, variantIndex) => {
      if (!isObject(variant)) return [];
      const variantMaster = normalizePortalBlock(variant.master, variantIndex, 1, budget);
      if (!variantMaster) return [];
      return [{
        id: typeof variant.id === 'string' && variant.id.trim()
          ? variant.id.trim().slice(0, 64)
          : `variant-${variantIndex}`,
        name: sanitizePlainText(variant.name, 64) || `Variant ${variantIndex + 1}`,
        master: variantMaster,
      }];
    });
    out.push({
      id,
      name,
      ...(typeof entry.description === 'string' && entry.description.trim()
        ? { description: sanitizePlainText(entry.description, 256) }
        : {}),
      master,
      variants,
    });
  }
  return out;
}

export function normalizePortal(
  portal: unknown,
  options: { seedSystemPages?: boolean } = {},
): EditionPortal {
  const source = isObject(portal) ? portal : {};
  const {
    contentPages: _legacyContentPages,
    home: _legacyHome,
    theme: rawTheme,
    pages: _rawPages,
    components: _rawComponents,
    ...rest
  } = source;
  const pages = normalizePortalPages(source.pages, options);
  const theme = isObject(rawTheme) ? sanitizePortalTheme(rawTheme) : undefined;
  const components = normalizePortalComponents(source.components);
  return {
    ...rest,
    ...(theme ? { theme } : {}),
    pages,
    components,
  };
}

/** Tournament hub document stored under `tournaments.settings.portal`. */
export function normalizeTournamentPortal(portal: unknown): EditionPortal {
  const source = isObject(portal) ? portal : {};
  const hasBlocks = Array.isArray(source.pages)
    && source.pages.some((page) => isObject(page) && Array.isArray(page.blocks) && page.blocks.length > 0);
  const pages = normalizePortalPages(hasBlocks ? source.pages : defaultTournamentPortalPages(), {
    seedSystemPages: false,
  });
  // Ensure the home system page exists.
  const withHome = pages.some((page) => page.systemKey === 'home')
    ? pages
    : [...defaultTournamentPortalPages(), ...pages];
  const theme = isObject(source.theme) ? sanitizePortalTheme(source.theme) : undefined;
  const {
    contentPages: _legacyContentPages,
    home: _legacyHome,
    theme: _rawTheme,
    pages: _rawPages,
    components: _rawComponents,
    ...rest
  } = source;
  return {
    ...rest,
    ...(theme ? { theme } : {}),
    pages: withHome.sort((a, b) => a.order - b.order),
    components: normalizePortalComponents(source.components),
  };
}

export function portalPagesForViewer(pages: PortalPage[], publishedOnly: boolean): PortalPage[] {
  return publishedOnly ? pages.filter((page) => page.published) : pages;
}

export function recomputeStructureFromRows(
  phases: Array<Record<string, unknown>>,
  rounds: Array<Record<string, unknown>>,
): JsonObject {
  return {
    sections: phases
      .sort((a, b) => Number(a.index ?? 0) - Number(b.index ?? 0))
      .map((phase) => ({
        id: phase.id,
        name: phase.name,
        type: phase.type,
        status: phase.status,
        rounds: rounds
          .filter((round) => round.phase_id === phase.id)
          .sort((a, b) => Number(a.index ?? 0) - Number(b.index ?? 0))
          .map((round) => ({
            id: round.id, name: round.name, index: round.index,
            startsAt: round.startsAt, endsAt: round.endsAt,
          })),
      })),
  };
}

/** Public vs manager visibility for draft editions. */
export function isEditionVisibleToViewer(status: string, includeDrafts: boolean): boolean {
  if (status !== 'draft') return true;
  return includeDrafts;
}

export function resolveIncludeDrafts(requested: boolean | undefined, canViewDrafts: boolean): boolean {
  return Boolean(requested && canViewDrafts);
}

export function filterEditionsByVisibility<T extends { status: string }>(
  editions: T[], includeDrafts: boolean,
): T[] {
  return editions.filter((edition) => isEditionVisibleToViewer(edition.status, includeDrafts));
}

export type LifecycleRound = {
  id: string;
  settings?: Record<string, unknown> | null;
  startsAt?: Date | string | null;
  endsAt?: Date | string | null;
};

export type LifecycleEdition = {
  id: number;
  status: string;
  registrationClosesAt?: Date | string | null;
  startsAt?: Date | string | null;
  settings?: Record<string, unknown> | null;
};

export type LifecyclePlan = {
  /** Registration editions whose registration window has closed. */
  toScreening: number[];
};

export function isRoundEnabled(round: LifecycleRound): boolean {
  return round.settings?.enabled !== false;
}

export function isRoundFinished(round: LifecycleRound, now = new Date()): boolean {
  const status = String(round.settings?.status ?? '');
  if (status === 'finished' || status === 'completed') return true;
  if (!round.endsAt) return false;
  return new Date(round.endsAt).getTime() <= now.getTime();
}

export function editionPaceOf(edition: LifecycleEdition): 'scheduled' | 'live' {
  const structure = isObject(edition.settings?.structure) ? edition.settings?.structure as JsonObject : {};
  return structure.pace === 'live' ? 'live' : 'scheduled';
}

/**
 * Pure planner for cron/on-demand edition lifecycle refresh.
 * V1 never jumps registration → active: screening and assignment are explicit
 * host-controlled gates. The only automatic step is closing registration.
 */
export function planEditionLifecycle(
  editions: LifecycleEdition[],
  _roundsByEdition: Record<number, LifecycleRound[]> = {},
  now = new Date(),
): LifecyclePlan {
  const toScreening: number[] = [];

  for (const edition of editions) {
    if (edition.status !== 'registration') continue;
    const closesAt = edition.registrationClosesAt ? new Date(edition.registrationClosesAt) : null;
    const startsAt = edition.startsAt ? new Date(edition.startsAt) : null;
    const dueByRegistration = closesAt !== null && closesAt.getTime() <= now.getTime();
    const dueByStart = startsAt !== null && startsAt.getTime() <= now.getTime();
    if (dueByRegistration || dueByStart) toScreening.push(edition.id);
  }

  return { toScreening };
}

export type EligibilitySubject = {
  status?: string | null;
  rank?: number | null;
  pp?: number | null;
  performance?: number | null;
};

export type EligibilityCheckResult = {
  ok: boolean;
  reasons: string[];
  onFail: string;
  demoteLevels?: number;
};

export function normalizeEligibilityOnFail(value: unknown): string {
  if (value === 'demote' || value === 'demote_division') return 'demote';
  if (value === 'reject' || value === 'remove_from_league') return 'reject';
  if (typeof value === 'string' && value.trim()) return value;
  return 'mark_ineligible';
}

export function evaluateEligibilityRules(
  rules: Record<string, unknown>,
  subject: EligibilitySubject,
): EligibilityCheckResult {
  const reasons: string[] = [];
  const onFail = normalizeEligibilityOnFail(rules.onFail);
  const demoteLevels = typeof rules.demoteLevels === 'number' ? rules.demoteLevels : undefined;

  if (typeof rules.minRank === 'number' && typeof subject.rank === 'number' && subject.rank > rules.minRank) {
    reasons.push('rank_too_low');
  }
  if (typeof rules.maxRank === 'number' && typeof subject.rank === 'number' && subject.rank < rules.maxRank) {
    reasons.push('rank_too_high');
  }
  const pp = subject.pp ?? subject.performance;
  if (typeof rules.maxPerformance === 'number' && typeof pp === 'number' && pp > rules.maxPerformance) {
    reasons.push('pp_too_high');
  }

  return { ok: reasons.length === 0, reasons, onFail, demoteLevels };
}

export type EligibilityApplyPlan =
  | { action: 'none' }
  | { action: 'mark_ineligible' }
  | { action: 'reject' }
  | { action: 'demote'; from_division_id: number; to_division_id: number; demoteLevels: number }
  | { action: 'withdraw'; from_division_id?: number; reason: 'demote_target_missing' };

export function divisionLevelOf(settings: Record<string, unknown> | null | undefined): number {
  const level = Number(settings?.level ?? 0);
  return Number.isFinite(level) && level > 0 ? level : 1;
}

export function planEligibilityApply(
  check: EligibilityCheckResult,
  context: {
    current_division_id?: number | null;
    divisionsByLevel: Map<number, number>;
  },
): EligibilityApplyPlan {
  if (check.ok) return { action: 'none' };
  if (check.onFail === 'reject') return { action: 'reject' };
  if (check.onFail === 'demote') {
    const currentId = context.current_division_id ?? undefined;
    if (!currentId) return { action: 'withdraw', reason: 'demote_target_missing' };
    let currentLevel: number | undefined;
    for (const [level, id] of context.divisionsByLevel) {
      if (id === currentId) currentLevel = level;
    }
    if (currentLevel === undefined) return { action: 'withdraw', from_division_id: currentId, reason: 'demote_target_missing' };
    const demoteLevels = check.demoteLevels ?? 1;
    const targetId = context.divisionsByLevel.get(currentLevel + demoteLevels);
    if (!targetId) return { action: 'withdraw', from_division_id: currentId, reason: 'demote_target_missing' };
    return {
      action: 'demote',
      from_division_id: currentId,
      to_division_id: targetId,
      demoteLevels,
    };
  }
  return { action: 'mark_ineligible' };
}

export function compositionTemplateVisible(
  template: { visibility?: string | null; isDefault?: boolean },
  scope: 'private' | 'edition' | 'public' = 'edition',
): boolean {
  const visibility = template.visibility ?? (template.isDefault ? 'edition' : 'private');
  if (scope === 'public') return visibility === 'public';
  if (scope === 'edition') return visibility === 'public' || visibility === 'edition';
  return true;
}

export type CompositionGalleryScope = 'public' | 'mine' | 'all';

export function compositionGalleryVisible(
  template: { visibility?: string | null; owner_user_id?: number | null; isDefault?: boolean },
  scope: CompositionGalleryScope,
  viewer_user_id?: number,
): boolean {
  const visibility = template.visibility ?? (template.isDefault ? 'edition' : 'private');
  const owner = template.owner_user_id ?? undefined;
  if (scope === 'public') return visibility === 'public';
  if (scope === 'mine') return Boolean(viewer_user_id && owner === viewer_user_id);
  return visibility === 'public' || Boolean(viewer_user_id && owner === viewer_user_id);
}

function isObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
