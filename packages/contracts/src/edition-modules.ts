/**
 * Edition modules and public site sections: one model shared by settings, dashboard, portal
 * (apps/web) and the bbx context (apps/api). Pure.
 */

import type { SitePageDto } from './site-pages.js';
import { readEditionSettings } from './stored-edition-settings.js';
import { readTournamentSettings } from './stored-tournament-settings.js';

/** Module visibility is configured per tournament and frozen per edition. */
export const EDITION_MODULE_KEYS = ['stats', 'screenings', 'multiDivision', 'schedule', 'community'] as const;
export type EditionModuleKey = (typeof EDITION_MODULE_KEYS)[number];
export type EditionModules = Record<EditionModuleKey, boolean>;

export const DEFAULT_MODULE_VISIBILITY: EditionModules = {
  stats: true,
  screenings: true,
  multiDivision: true,
  schedule: true,
  community: true,
};

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

/**
 * Resolve module flags from every place the app has stored them.
 * Canonical tournament/edition settings win over legacy portal-theme flags, so
 * a module disabled in Settings cannot be re-enabled by the portal editor.
 */
export function resolveEditionModules(edition: Record<string, unknown> | null | undefined): EditionModules {
  const settings = readEditionSettings(edition?.settings);
  const themeSettings = asObject(asObject(asObject(edition?.portal).theme).settings);
  const tournamentSettings = readTournamentSettings(asObject(edition?.tournament).settings);
  const merged: EditionModules = { ...DEFAULT_MODULE_VISIBILITY };
  const candidateBags = [
    asObject(settings.modules),
    asObject(tournamentSettings.modules),
    asObject(themeSettings.modules),
  ];
  for (const key of EDITION_MODULE_KEYS) {
    for (const bag of candidateBags) {
      const candidate = bag[key];
      if (typeof candidate === 'boolean') {
        merged[key] = candidate;
        break;
      }
    }
  }
  return merged;
}

const PORTAL_ROUTE_MODULES: Record<string, EditionModuleKey> = {
  schedule: 'schedule',
  brackets: 'multiDivision',
  groups: 'multiDivision',
  stats: 'stats',
  screenings: 'screenings',
};

export function isPortalRouteEnabled(key: string, modules: EditionModules): boolean {
  const moduleKey = PORTAL_ROUTE_MODULES[key];
  return moduleKey ? modules[moduleKey] !== false : true;
}

/**
 * Static edition sections of the public site, in nav order. `module` gates the section;
 * `whenPublished` leaves it out of the nav until staff publish their sheet for that view
 * (the default template says little by itself, but its URL always works).
 */
export const EDITION_SITE_SECTIONS = [
  { key: 'home', segment: '', labelKey: 'edition.overview' },
  { key: 'about', segment: 'about', labelKey: 'edition.about', whenPublished: true },
  { key: 'rules', segment: 'rules', labelKey: 'edition.rules' },
  { key: 'schedule', segment: 'schedule', labelKey: 'edition.schedule', module: 'schedule' },
  { key: 'lobbies', segment: 'lobbies', labelKey: 'edition.lobbies', module: 'lobbies' },
  { key: 'rounds', segment: 'rounds', labelKey: 'edition.rounds' },
  { key: 'standings', segment: 'standings', labelKey: 'edition.standings' },
  { key: 'brackets', segment: 'brackets', labelKey: 'edition.brackets', module: 'brackets' },
  { key: 'groups', segment: 'groups', labelKey: 'edition.groups', module: 'brackets' },
  { key: 'teams', segment: 'teams', labelKey: 'edition.teams' },
  { key: 'players', segment: 'players', labelKey: 'edition.players' },
  { key: 'staff', segment: 'staff', labelKey: 'edition.staff' },
  { key: 'mappools', segment: 'mappools', labelKey: 'edition.mappools' },
  { key: 'stats', segment: 'stats', labelKey: 'edition.stats', module: 'stats' },
  { key: 'free_agents', segment: 'free-agents', labelKey: 'edition.freeAgents' },
] as const;

/** The static sections to list for an edition's modules and site pages. */
export function enabledEditionSections(
  modules: EditionModules,
  pages: ReadonlyArray<Pick<SitePageDto, 'viewKey' | 'published' | 'bbcode'>> = [],
) {
  return EDITION_SITE_SECTIONS.filter((section) => {
    if ('module' in section) return isPortalRouteEnabled(section.module, modules);
    if ('whenPublished' in section) {
      return pages.some((page) => page.viewKey === section.key && page.published && page.bbcode);
    }
    return true;
  });
}
