import type { TournamentLanguage } from '@osutourney/contracts/tournament-language';

/** One rejected screening row ready for Discord announce copy. */
export type ScreeningAnnounceRow = {
  player_id: number
  mention: string
  team_name: string | null
}

export type ScreeningAnnounceSummary = {
  accepted_count: number
  screened_count: number
  team_count: number
  player_total: number
  team_size: number
  appealable: ScreeningAnnounceRow[]
  non_appealable: ScreeningAnnounceRow[]
  appealable_mentions: string[]
  non_appealable_mentions: string[]
  appealable_names: string[]
  non_appealable_names: string[]
}

export type ScreeningAnnounceBuildInput = {
  editionName: string
  editionLink: string
  teamSize: number
  players: Array<{
    id: number
    user_id: number
    status: string
    team_id: number | null
  }>
  teams: Array<{ id: number; name: string | null }>
  screenings: Array<{
    player_id: number | null
    status: string
    appealable: boolean | null
  }>
  usersById: Map<number, { username?: string | null; discordId?: string | null }>
  freeAgentLabel?: string
}

const HEADINGS: Record<TournamentLanguage, { title: string; accepted: string; appealable: string; final: string }> = {
  en: { title: 'screening results', accepted: 'Accepted', appealable: 'Appealable', final: 'Non-appealable' },
  es: { title: 'resultados del screening', accepted: 'Aceptados', appealable: 'Pueden apelar', final: 'Sin apelación' },
}

export function defaultScreeningAnnounceTemplate(language: TournamentLanguage = 'en'): string {
  const text = HEADINGS[language]
  return [
    `**{edition.name}** — ${text.title}`,
    `${text.accepted}: {accepted.count}`,
    '',
    `**${text.appealable}**`,
    '{appealable.mentions}',
    '',
    `**${text.final}**`,
    '{non_appealable.mentions}',
    '',
    'Portal: {edition.link}',
  ].join('\n')
}

/** Resolve Discord channel id from flat keys or nested setup.channels[]. */
export function resolveAnnounceChannelId(
  discordSetup: Record<string, unknown>,
  override?: string | null,
): string {
  if (typeof override === 'string' && override.trim()) return override.trim()
  const flat = [
    discordSetup.screeningChannelId,
    discordSetup.announcementsChannelId,
    discordSetup.channelId,
  ]
  for (const value of flat) {
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  const channels = Array.isArray(discordSetup.channels) ? discordSetup.channels : []
  const byKey = (key: string) => {
    for (const raw of channels) {
      if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) continue
      const row = raw as Record<string, unknown>
      if (String(row.key ?? '') !== key) continue
      const id = row.discordChannelId ?? row.discord_channel_id
      if (typeof id === 'string' && id.trim()) return id.trim()
    }
    return ''
  }
  return byKey('screening') || byKey('announcements') || byKey('results') || byKey('mini_announcements') || ''
}

function mentionFor(
  playerId: number,
  players: ScreeningAnnounceBuildInput['players'],
  usersById: ScreeningAnnounceBuildInput['usersById'],
): { mention: string; name: string } {
  const player = players.find((p) => p.id === playerId)
  const user = player ? usersById.get(player.user_id) : undefined
  const name = user?.username ?? String(playerId)
  const mention = user?.discordId ? `<@${user.discordId}>` : name
  return { mention, name }
}

function formatRowLine(row: ScreeningAnnounceRow, teamSize: number): string {
  if (teamSize <= 1) return row.mention
  const team = row.team_name?.trim() || 'Free Agent'
  return `${team} — ${row.mention}`
}

function formatSection(rows: ScreeningAnnounceRow[], teamSize: number): string {
  if (rows.length === 0) return '—'
  if (teamSize <= 1) return rows.map((r) => r.mention).join(' ')
  return rows.map((r) => formatRowLine(r, teamSize)).join('\n')
}

/** Build announce summary from roster rows. Only rejected screenings appear in lists. */
export function buildScreeningAnnounceSummary(input: ScreeningAnnounceBuildInput): ScreeningAnnounceSummary {
  const teamById = new Map(input.teams.map((t) => [t.id, t.name?.trim() || null]))
  const accepted = input.players.filter((p) => p.status === 'accepted')
  const screened = input.players.filter((p) => p.status === 'screened' || p.status === 'rejected')
  const rejected = input.screenings.filter((s) => s.status === 'rejected' && s.player_id != null)

  const toRow = (playerId: number): ScreeningAnnounceRow => {
    const player = input.players.find((p) => p.id === playerId)
    const { mention, name: _name } = mentionFor(playerId, input.players, input.usersById)
    const teamName = player?.team_id != null
      ? (teamById.get(player.team_id) ?? null)
      : (input.freeAgentLabel ?? null)
    return {
      player_id: playerId,
      mention,
      team_name: teamName,
    }
  }

  const appealable = rejected.filter((s) => s.appealable === true).map((s) => toRow(s.player_id as number))
  const nonAppealable = rejected.filter((s) => s.appealable !== true).map((s) => toRow(s.player_id as number))

  return {
    accepted_count: accepted.length,
    screened_count: screened.length,
    team_count: input.teams.length,
    player_total: input.players.length,
    team_size: Math.max(1, input.teamSize),
    appealable,
    non_appealable: nonAppealable,
    appealable_mentions: appealable.map((r) => r.mention),
    non_appealable_mentions: nonAppealable.map((r) => r.mention),
    appealable_names: appealable.map((r) => {
      const player = input.players.find((p) => p.id === r.player_id)
      const user = player ? input.usersById.get(player.user_id) : undefined
      return user?.username ?? String(r.player_id)
    }),
    non_appealable_names: nonAppealable.map((r) => {
      const player = input.players.find((p) => p.id === r.player_id)
      const user = player ? input.usersById.get(player.user_id) : undefined
      return user?.username ?? String(r.player_id)
    }),
  }
}

/** Expand template placeholders; team-aware mention sections when using default vars. */
export function expandScreeningAnnounceTemplate(
  template: string,
  summary: ScreeningAnnounceSummary,
  vars: { editionName: string; editionLink: string },
): string {
  const teamSize = summary.team_size
  const appealableBlock = formatSection(summary.appealable, teamSize)
  const nonAppealableBlock = formatSection(summary.non_appealable, teamSize)
  return template
    .replaceAll('{edition.name}', vars.editionName)
    .replaceAll('{accepted.count}', String(summary.accepted_count))
    .replaceAll('{screened.count}', String(summary.screened_count))
    .replaceAll('{team.count}', String(summary.team_count))
    .replaceAll('{player.total}', String(summary.player_total))
    .replaceAll('{edition.link}', vars.editionLink)
    .replaceAll('{appealable.list}', summary.appealable_names.join(', '))
    .replaceAll('{non_appealable.list}', summary.non_appealable_names.join(', '))
    .replaceAll('{appealable.mentions}', appealableBlock)
    .replaceAll('{non_appealable.mentions}', nonAppealableBlock)
}

/** Build the default expanded Discord body for an edition announce. */
export function buildDefaultScreeningAnnouncePreview(
  input: ScreeningAnnounceBuildInput,
  template?: string,
): { summary: ScreeningAnnounceSummary; preview: string } {
  const summary = buildScreeningAnnounceSummary(input)
  const preview = expandScreeningAnnounceTemplate(
    template?.trim() ? template : defaultScreeningAnnounceTemplate(),
    summary,
    { editionName: input.editionName, editionLink: input.editionLink },
  )
  return { summary, preview }
}
