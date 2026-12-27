/**
 * Pure generators for the referee-sheet helpers: `!mp` command blocks, stream title / announcement
 * text and the Discord results copypasta. No I/O, so web and workers can share them.
 */

import {
  DEFAULT_BROADCAST_TEMPLATES,
  broadcastTemplateVars,
  formatBroadcastSide,
  renderBroadcastTemplate,
  type BroadcastTemplates,
} from './broadcast-templates.js';

export type MpSettings = {
  /** 0 head-to-head, 1 tag coop, 2 team vs, 3 tag team vs. */
  teamMode?: number;
  /** 0 score, 1 accuracy, 2 combo, 3 score v2. */
  scoreMode?: number;
  /** Number of slots of the lobby. */
  size?: number;
  password?: string;
};

const clean = (value: string) => value.replace(/\s+/g, ' ').trim();
const username = (value: string) => clean(value).replace(/\s+/g, '_');

/**
 * Spodai / Bancho lobby room name:
 * `{Abbr}: ({Red}) vs ({Blue})`
 */
export function formatBanchoLobbyName(input: {
  abbreviation: string;
  home: string;
  away: string;
}): string {
  const abbr = clean(input.abbreviation) || 'OT';
  return `${abbr}: (${clean(input.home)}) vs (${clean(input.away)})`;
}

/** Ordinal wording Spodai uses for ban prompts (first / second / next). */
export function banOrdinalWord(ordinal: number): string {
  if (ordinal <= 1) return 'first';
  if (ordinal === 2) return 'second';
  return 'next';
}

export type DraftChatPromptInput = {
  kind: 'protect' | 'ban' | 'pick' | 'tiebreaker' | 'win';
  /** Team acting (protect/ban/pick) or the winner (win). */
  team: string;
  home: string;
  away: string;
  homeScore?: number;
  awayScore?: number;
  bestOf?: number;
  /** Pick timer length in seconds (Spodai Settings → Pick Timer Length). */
  pickSeconds?: number;
  /** 1-based ban index for that team (1 → "first ban"). */
  banOrdinal?: number;
};

/**
 * Chat lines referees paste between draft steps — wording from Spodai's Template sheet.
 */
export function draftChatPrompt(input: DraftChatPromptInput): string {
  const team = clean(input.team);
  const home = clean(input.home);
  const away = clean(input.away);
  const scoreLeft = input.homeScore ?? 0;
  const scoreRight = input.awayScore ?? 0;
  const bo = input.bestOf != null ? `Bo${input.bestOf}` : undefined;
  const scoreLine = `${home} | ${scoreLeft} - ${scoreRight} | ${away}`;

  if (input.kind === 'protect') {
    return `${team}, you may protect a map (this means it cannot be banned later)`;
  }
  if (input.kind === 'ban') {
    const word = banOrdinalWord(input.banOrdinal ?? 1);
    return `${team}, your ${word} ban please`;
  }
  if (input.kind === 'tiebreaker') {
    const mid = bo ? ` // ${bo}` : '';
    return `${scoreLine}${mid}, we are going to tiebreaker!`;
  }
  if (input.kind === 'win') {
    return `Congratulations to ${team} for winning the match! GGWP to both! You are now free to leave :)`;
  }
  // pick
  const secs = input.pickSeconds != null && input.pickSeconds > 0 ? input.pickSeconds : 90;
  const mid = bo ? ` // ${bo}` : '';
  return `${scoreLine}${mid}, ${team} you have ${secs} seconds to pick a map`;
}

export const mpCommands = {
  make: (name: string) => `!mp make ${clean(name)}`,
  set: (settings: MpSettings = {}) =>
    `!mp set ${settings.teamMode ?? 2} ${settings.scoreMode ?? 3} ${settings.size ?? 2}`,
  size: (size: number) => `!mp size ${Math.max(1, Math.floor(size))}`,
  password: (password?: string) => (password ? `!mp password ${clean(password)}` : '!mp password'),
  invite: (user: string) => `!mp invite ${username(user)}`,
  addref: (user: string) => `!mp addref ${username(user)}`,
  map: (beatmapId: number | string, mode = 0) => `!mp map ${beatmapId} ${mode}`,
  mods: (mods: readonly string[]) => `!mp mods ${mods.length ? mods.join(' ') : 'NF'}`,
  timer: (seconds: number) => `!mp timer ${Math.max(1, Math.floor(seconds))}`,
  aborttimer: () => '!mp aborttimer',
  start: (seconds?: number) => (seconds ? `!mp start ${Math.floor(seconds)}` : '!mp start'),
  abort: () => '!mp abort',
  settings: () => '!mp settings',
  lock: () => '!mp lock',
  unlock: () => '!mp unlock',
  host: (user: string) => `!mp host ${username(user)}`,
  clearhost: () => '!mp clearhost',
  move: (user: string, slot: number) => `!mp move ${username(user)} ${slot}`,
  team: (user: string, color: 'red' | 'blue') => `!mp team ${username(user)} ${color}`,
  kick: (user: string) => `!mp kick ${username(user)}`,
  close: () => '!mp close',
};

/** Mods a slot is played with (`NM1` → NF, `HD2` → HD NF, `FM3`/`TB1` → freemod). */
export function modsForSlot(slot?: string): string[] | 'freemod' {
  const code = (slot ?? '').replace(/\d+/g, '').toUpperCase();
  if (code === 'FM' || code === 'TB') return 'freemod';
  if (code === 'HD' || code === 'HR' || code === 'DT' || code === 'EZ' || code === 'FL') return [code, 'NF'];
  return ['NF'];
}

export type MpSetupInput = {
  lobbyName: string;
  settings?: MpSettings;
  referees?: readonly string[];
  players?: readonly string[];
};

/** Commands to open and prepare a lobby, ready to paste into the Bancho chat. */
export function mpSetupBlock(input: MpSetupInput): string {
  const lines = [mpCommands.make(input.lobbyName), mpCommands.set(input.settings)];
  lines.push(mpCommands.password(input.settings?.password));
  for (const referee of input.referees ?? []) lines.push(mpCommands.addref(referee));
  for (const player of input.players ?? []) lines.push(mpCommands.invite(player));
  return lines.join('\n');
}

/** Commands to load one map: map, mods and the pick timer. */
export function mpMapBlock(input: {
  beatmapId: number | string;
  slot?: string;
  timerSeconds?: number;
  /** Mode of the edition: 0 osu!, 1 taiko, 2 catch, 3 mania. */
  mode?: number;
}): string {
  const mods = modsForSlot(input.slot);
  const lines = [
    mpCommands.map(input.beatmapId, input.mode),
    mods === 'freemod' ? '!mp mods Freemod' : mpCommands.mods(mods),
  ];
  if (input.timerSeconds) lines.push(mpCommands.timer(input.timerSeconds));
  return lines.join('\n');
}

/** Win by default: close the lobby after announcing the forfeit. */
export function mpForfeitBlock(input: { winner: string; loser: string }): string {
  return [
    `${input.winner} wins by default (${input.loser} forfeited).`,
    mpCommands.close(),
  ].join('\n');
}

export type StreamTextInput = {
  tournament: string;
  stage?: string;
  /** Plain team name (seeds applied via `homeSeed` / templates). */
  home: string;
  away: string;
  /** Positive seed shown as `#N` in titles / announcements — not lobby names. */
  homeSeed?: number | null;
  awaySeed?: number | null;
  eventLabel?: string;
  streamUrl?: string;
  /** Preformatted date and time in the edition timezone, e.g. "Dec 5, 14:00 UTC". */
  when?: string;
  /** Resolved custom templates (edition → round → match). Empty = built-in defaults. */
  templates?: BroadcastTemplates;
};

function streamSides(input: StreamTextInput) {
  return {
    home: formatBroadcastSide(input.home, input.homeSeed),
    away: formatBroadcastSide(input.away, input.awaySeed),
  };
}

function streamVars(input: StreamTextInput) {
  const sides = streamSides(input);
  return broadcastTemplateVars({
    tournament: input.tournament,
    stage: input.stage,
    event: input.eventLabel,
    home: sides.home,
    away: sides.away,
    homeName: input.home,
    awayName: input.away,
    homeSeed:
      typeof input.homeSeed === 'number' && input.homeSeed > 0
        ? String(Math.floor(input.homeSeed))
        : '',
    awaySeed:
      typeof input.awaySeed === 'number' && input.awaySeed > 0
        ? String(Math.floor(input.awaySeed))
        : '',
    streamUrl: input.streamUrl,
    when: input.when,
  });
}

/**
 * Stream title (Spodai J48): `{Tournament}` + optional stage, then
 * `{Event}: ({Home}) vs ({Away})` on the next line when an event label exists.
 * Seeds appear as `#N Name` when provided. Custom `templates.streamTitle` wins.
 */
export function streamTitle(input: StreamTextInput): string {
  const vars = streamVars(input);
  const custom = input.templates?.streamTitle?.trim();
  if (custom) return renderBroadcastTemplate(custom, vars);
  return renderBroadcastTemplate(DEFAULT_BROADCAST_TEMPLATES.streamTitle, vars);
}

/** Discord livestream announce (Spodai J49). Custom `templates.announcement` wins. */
export function announcementText(input: StreamTextInput): string {
  const vars = streamVars(input);
  const custom = input.templates?.announcement?.trim();
  if (custom) return renderBroadcastTemplate(custom, vars);
  const lines = [
    `Currently livestreaming match from ${vars.roundLabel}`,
    `**${vars.home} vs ${vars.away}**`,
  ];
  if (vars.when) lines.push(`When: ${vars.when}`);
  if (vars.streamUrl) lines.push(vars.streamUrl);
  return lines.join('\n');
}

export type StartingSoonInput = StreamTextInput & {
  /** e.g. "15 minutes". */
  inLabel?: string;
  /** Extra line when Discord accounts are missing. */
  inviteHint?: string;
};

/** Discord ping / starting-soon paste for refs (separate from stream announcement). */
export function startingSoonText(input: StartingSoonInput): string {
  const whenLabel = input.inLabel ? `starting in ${clean(input.inLabel)}` : 'starting soon';
  const custom = input.templates?.startingSoon?.trim();
  if (custom) {
    const vars = {
      ...streamVars(input),
      streamTitleBody: streamTitle(input),
      whenLabel,
      inviteHint: input.inviteHint ? clean(input.inviteHint) : '',
    };
    return renderBroadcastTemplate(custom, vars);
  }
  const lines = [`:bell: ${streamTitle(input)} is ${whenLabel}.`];
  if (input.when) lines.push(`Scheduled: ${clean(input.when)}`);
  if (input.inviteHint) lines.push(clean(input.inviteHint));
  if (input.streamUrl) lines.push(`Watch: ${clean(input.streamUrl)}`);
  return lines.join('\n');
}

export type MatchLiveStateInput = {
  home: string;
  away: string;
  homeScore: number;
  awayScore: number;
  /** Team that picks next, if known. */
  nextPick?: string | null;
  /** Best-of for the Spodai score line (`Bo5`). */
  bestOf?: number;
  /** Pick timer seconds when prompting for a pick. */
  pickSeconds?: number;
  /** Remaining pool slots (e.g. NM1, HD2, TB). */
  availableSlots?: readonly string[];
  /** When true, score line says we are going to TB. */
  tiebreaker?: boolean;
  /** Winner team name — emits the Spodai congrats line. */
  winner?: string | null;
};

/**
 * Mid-match clipboard dump for MP chat (Spodai Template D4 style):
 * `Red | 1 - 1 | Blue // Bo5, Team you have 120 seconds to pick a map`
 */
export function matchLiveStateText(input: MatchLiveStateInput): string {
  if (input.winner) {
    return draftChatPrompt({
      kind: 'win',
      team: input.winner,
      home: input.home,
      away: input.away,
    });
  }
  if (input.tiebreaker) {
    return draftChatPrompt({
      kind: 'tiebreaker',
      team: input.nextPick ?? input.home,
      home: input.home,
      away: input.away,
      homeScore: input.homeScore,
      awayScore: input.awayScore,
      bestOf: input.bestOf,
    });
  }
  if (input.nextPick) {
    return draftChatPrompt({
      kind: 'pick',
      team: input.nextPick,
      home: input.home,
      away: input.away,
      homeScore: input.homeScore,
      awayScore: input.awayScore,
      bestOf: input.bestOf,
      pickSeconds: input.pickSeconds,
    });
  }
  const home = clean(input.home);
  const away = clean(input.away);
  const bo = input.bestOf != null ? ` // Bo${input.bestOf}` : '';
  const line = `${home} | ${input.homeScore} - ${input.awayScore} | ${away}${bo}`;
  const slots = (input.availableSlots ?? []).map((s) => clean(s)).filter(Boolean);
  if (slots.length > 0) return `${line} // Available maps: ${slots.join(', ')}`;
  return line;
}

/** Pool slots still free after protects, bans and picks (by slot label when known). */
export function availableMapSlots(input: {
  poolSlots: readonly string[];
  usedSlots?: readonly (string | null | undefined)[];
  usedBeatmapIds?: readonly (number | null | undefined)[];
  poolBySlot?: ReadonlyMap<string, number>;
}): string[] {
  const usedSlotSet = new Set(
    (input.usedSlots ?? []).map((s) => (s ? clean(s).toUpperCase() : '')).filter(Boolean),
  );
  const usedIds = new Set(
    (input.usedBeatmapIds ?? []).filter((id): id is number => typeof id === 'number'),
  );
  return input.poolSlots.filter((slot) => {
    const key = clean(slot).toUpperCase();
    if (usedSlotSet.has(key)) return false;
    const id = input.poolBySlot?.get(key) ?? input.poolBySlot?.get(slot);
    if (id != null && usedIds.has(id)) return false;
    return true;
  });
}

export type ResultsMap = {
  slot?: string;
  title?: string;
  pickedBy?: string;
  winner?: string;
  scores?: { home?: number; away?: number };
  /** Informative maps (not needed for the match) are tagged but still listed. */
  informative?: boolean;
};

export type ResultsInput = {
  home: string;
  away: string;
  /** Seeds for the results header line only (`#N Name`). */
  homeSeed?: number | null;
  awaySeed?: number | null;
  homeScore: number;
  awayScore: number;
  winner?: string;
  protects?: { team: string; map: string }[];
  bans?: { team: string; map: string }[];
  maps?: ResultsMap[];
  mpLink?: string;
  eventLabel?: string;
  /** Stage / round label (Spodai: `**RO16:** Match 12`). */
  stage?: string;
  /** Edition match index (bracket `#N`), never a DB id. */
  matchId?: string | number;
};

export type ResultsLabels = {
  protects: string;
  bans: string;
  rundown: string;
  winner: string;
  mpLink: string;
  informative: string;
  pickedBy: string;
};

export const DEFAULT_RESULTS_LABELS: ResultsLabels = {
  protects: 'Protects',
  bans: 'Bans',
  rundown: 'Rundown',
  winner: 'Winner',
  mpLink: 'MP link',
  informative: 'informative',
  pickedBy: 'picked by',
};

export const mpLinkFor = (mpId: string | number) => `https://osu.ppy.sh/community/matches/${mpId}`;

/** Discord copypasta: header, protects, bans, per-map rundown, winner and MP link. */
export function resultsCopypasta(input: ResultsInput, labels: ResultsLabels = DEFAULT_RESULTS_LABELS): string {
  const lines: string[] = [];
  const stage = input.stage ? clean(input.stage) : input.eventLabel ? clean(input.eventLabel) : '';
  if (stage && input.matchId != null && String(input.matchId).trim()) {
    lines.push(`**${stage}:** Match ${clean(String(input.matchId))}`);
  }
  const label = !stage && input.eventLabel ? ` (${clean(input.eventLabel)})` : '';
  const home = formatBroadcastSide(input.home, input.homeSeed);
  const away = formatBroadcastSide(input.away, input.awaySeed);
  lines.push(
    `**${home}** :red_circle: | ${input.homeScore} - ${input.awayScore} | :blue_circle: **${away}**${label}`,
  );
  const list = (title: string, rows?: { team: string; map: string }[]) => {
    if (!rows || rows.length === 0) return;
    lines.push('', `**${title}**`, ...rows.map((row) => `- ${clean(row.team)}: ${clean(row.map)}`));
  };
  list(labels.protects, input.protects);
  list(labels.bans, input.bans);
  if (input.maps && input.maps.length > 0) {
    lines.push('', `**${labels.rundown}**`);
    input.maps.forEach((map, index) => {
      const name = [map.slot, map.title].filter(Boolean).join(' ') || `#${index + 1}`;
      const score = map.scores && map.scores.home !== undefined && map.scores.away !== undefined
        ? ` (${map.scores.home.toLocaleString('en-US')} - ${map.scores.away.toLocaleString('en-US')})`
        : '';
      const picked = map.pickedBy ? ` [${labels.pickedBy} ${clean(map.pickedBy)}]` : '';
      const tag = map.informative ? ` _(${labels.informative})_` : '';
      lines.push(`${index + 1}. ${name}${picked} - ${map.winner ? clean(map.winner) : '?'}${score}${tag}`);
    });
  }
  if (input.winner) lines.push('', `**${labels.winner}:** ${clean(input.winner)}`);
  if (input.mpLink) lines.push(`${labels.mpLink}: <${input.mpLink}>`);
  return lines.join('\n');
}

export type ScheduleTextRow = {
  /** Already formatted in the edition timezone (e.g. "18:30"). */
  time: string;
  home: string;
  away: string;
  referee?: string;
  stream?: string;
};

export type ScheduleTextGroup = { label: string; rows: ScheduleTextRow[] };

export type ScheduleTextInput = {
  title?: string;
  /** E.g. "Times in America/Bogota". */
  footer?: string;
  groups: ScheduleTextGroup[];
};

/** Discord-ready schedule: optional title, one bold heading per day, one line per match. */
export function scheduleText(input: ScheduleTextInput): string {
  const lines: string[] = [];
  if (input.title) lines.push(`**${clean(input.title)}**`);
  for (const group of input.groups) {
    if (group.rows.length === 0) continue;
    if (lines.length > 0) lines.push('');
    lines.push(`**${clean(group.label)}**`);
    for (const row of group.rows) {
      const refs = row.referee ? ` - ref: ${clean(row.referee)}` : '';
      const stream = row.stream ? ` - <${row.stream}>` : '';
      lines.push(`${clean(row.time)} | ${clean(row.home)} vs ${clean(row.away)}${refs}${stream}`);
    }
  }
  if (input.footer && lines.length > 0) lines.push('', `_${clean(input.footer)}_`);
  return lines.join('\n');
}

/**
 * Winner of every played map by osu! beatmap id, from the saved map scores (`match-scores`).
 * Home is red. A tie has no winner, and when a map was played twice the last one counts.
 */
export function mapWinnersFromScores(
  rows: readonly unknown[],
  homeTeamId: unknown,
  awayTeamId: unknown,
): Map<number, "red" | "blue"> {
  const winners = new Map<number, "red" | "blue">()
  const byIndex = new Map<number, Record<string, unknown>[]>()
  for (const raw of rows) {
    if (!raw || typeof raw !== "object") continue
    const row = raw as Record<string, unknown>
    if (row.won !== true || row.team_id == null) continue
    const index = Number(row.index ?? 0)
    byIndex.set(index, [...(byIndex.get(index) ?? []), row])
  }
  for (const [, won] of [...byIndex].sort(([a], [b]) => a - b)) {
    const [row] = won
    if (!row || won.length > 1) continue
    const details = row.details as Record<string, unknown> | null | undefined
    const osuId = Number(row.osuBeatmapId ?? details?.osuBeatmapId ?? 0)
    if (!osuId) continue
    if (String(row.team_id) === String(homeTeamId)) winners.set(osuId, "red")
    else if (String(row.team_id) === String(awayTeamId)) winners.set(osuId, "blue")
  }
  return winners
}
