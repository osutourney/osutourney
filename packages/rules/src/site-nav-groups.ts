/**
 * How the public sidebar groups and colours its links, for the sheet context and for the
 * shell's own menu. Colours are accent names, so they follow the theme.
 */
const GROUPS = [
  { key: 'overview', labelKey: 'edition.navOverview', color: 'teal', keys: ['home', 'rules', 'about', 'register', 'screening'] },
  { key: 'compete', labelKey: 'edition.navCompete', color: 'sky', keys: ['schedule', 'events', 'matches', 'lobbies', 'rounds', 'standings', 'brackets', 'groups', 'draft', 'mappools', 'stats'] },
  { key: 'people', labelKey: 'edition.navPeople', color: 'violet', keys: ['teams', 'players', 'free_agents', 'staff', 'my_team'] },
  { key: 'pages', labelKey: 'edition.navPages', color: 'rose', keys: [] },
] as const;

/** Links that stand out from their group. */
const LINK_COLORS: Record<string, string> = { mappools: 'rose', stats: 'teal', register: 'amber' };

/** Non-empty groups in display order; a key no group lists is a page of the tournament. */
export function groupSiteNav<T extends { key: string }>(links: readonly T[]) {
  const groupOf = (key: string) =>
    GROUPS.find((group) => (group.keys as readonly string[]).includes(key))?.key ?? 'pages';
  return GROUPS.map(({ key, labelKey, color, keys }) => ({
    key,
    labelKey,
    color,
    links: links
      .filter((link) => groupOf(link.key) === key)
      .sort((a, b) => (keys as readonly string[]).indexOf(a.key) - (keys as readonly string[]).indexOf(b.key))
      .map((link) => ({ ...link, color: LINK_COLORS[link.key] ?? color })),
  })).filter((group) => group.links.length > 0);
}
