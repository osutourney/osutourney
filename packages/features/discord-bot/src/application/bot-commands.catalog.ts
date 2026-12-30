import { botCommandsEs } from './bot-commands.es.js';
export type DiscordOptionType = 'string' | 'integer' | 'boolean' | 'user';

export type BotCommandOption = {
  name: string;
  description: string;
  type?: DiscordOptionType;
  required?: boolean;
  choices?: Array<{ name: string; value: string }>;
};

export type BotCommand = {
  name: string;
  description: string;
  permission?: string;
  ephemeral?: boolean;
  options?: BotCommandOption[];
};

export type BotCommandGroup = {
  name: string;
  description: string;
  commands: BotCommand[];
};

const STRING = 3;
const INTEGER = 4;
const BOOLEAN = 5;
const USER = 6;
const SUB_COMMAND = 1;

const optionTypeId: Record<DiscordOptionType, number> = {
  string: STRING,
  integer: INTEGER,
  boolean: BOOLEAN,
  user: USER,
};

const command = (
  name: string,
  description: string,
  permission?: string,
  options: BotCommandOption[] = [],
): BotCommand => ({
  name, description, permission, ephemeral: true, options,
});

const opt = (
  name: string,
  description: string,
  required = false,
  type: DiscordOptionType = 'string',
): BotCommandOption => ({ name, description, required, type });

export const botCommandCatalog: BotCommandGroup[] = [
  { name: 'help', description: 'Command discovery', commands: [command('help', 'Show available commands')] },
  { name: 'bot', description: 'Bot operations', commands: [command('ping', 'Check bot health'), command('about', 'Show bot information')] },
  { name: 'verify', description: 'Account verification', commands: [command('verify', 'Link your Discord and osu! accounts')] },
  { name: 'account', description: 'Account management', commands: [command('me', 'Show your linked account'), command('unlink', 'Unlink your account')] },
  {
    name: 'tournament', description: 'Tournament management',
    commands: [
      command('list', 'List tournaments'),
      command('get', 'Show a tournament'),
      command('create', 'Create a tournament', 'tournament.manage', [
        opt('name', 'Tournament name', true),
        opt('short_name', 'Short name'),
      ]),
      command('update', 'Update a tournament', 'tournament.manage', [
        opt('name', 'Tournament name'),
        opt('short_name', 'Short name'),
      ]),
    ],
  },
  {
    name: 'edition', description: 'Edition management',
    commands: [
      command('list', 'List editions'),
      command('get', 'Show an edition', undefined, [opt('id', 'Edition id')]),
      command('set-status', 'Set edition status', 'edition.manage', [
        opt('status', 'registration|screening|assignment|active|completed|archived', true),
      ]),
      command('create', 'Create an edition', 'edition.manage', [opt('name', 'Edition name', true)]),
      command('open', 'Open an edition', 'edition.manage'),
      command('close', 'Close an edition', 'edition.manage'),
    ],
  },
  {
    name: 'follow', description: 'Hear about teams, players and matches',
    commands: [
      command('team', 'Follow a team of the active edition', undefined, [opt('name', 'Team name', true)]),
      command('player', 'Follow a player', undefined, [opt('user', 'Player', true, 'user')]),
      command('match', 'Get reminded of a match', undefined, [opt('id', 'Match id', true)]),
      command('list', 'List what you follow'),
      command('stop', 'Stop following', undefined, [
        opt('type', 'team|player|match', true), opt('id', 'Id from /follow list', true),
      ]),
    ],
  },
  {
    name: 'team', description: 'Team management',
    commands: [
      command('list', 'List teams'),
      command('get', 'Show a team', undefined, [opt('id', 'Team id', true)]),
      command('create', 'Create a team', undefined, [
        opt('name', 'Team name', true),
        opt('members', 'osu! usernames separated by commas'),
      ]),
      command('join', 'Ask to join a team (free agents)', undefined, [opt('id', 'Team id', true)]),
      command('invite', 'Invite a player to the team you lead', undefined, [
        opt('player', 'osu! username or id', true),
      ]),
    ],
  },
  {
    name: 'player', description: 'Player management',
    commands: [
      command('list', 'List players'),
      command('get', 'Show a player', undefined, [opt('id', 'Player or user id', true)]),
      command('register', 'Register for the active edition'),
    ],
  },
  {
    name: 'staff', description: 'Staff management',
    commands: [
      command('list', 'List staff'),
      command('add', 'Add staff', 'staff.manage', [
        opt('user_id', 'User id', true),
        opt('role', 'Staff role', true),
      ]),
      command('remove', 'Remove staff', 'staff.manage', [opt('user_id', 'User id', true)]),
    ],
  },
  {
    name: 'round', description: 'Round management',
    commands: [
      command('list', 'List rounds'),
      command('get', 'Show a round', undefined, [opt('id', 'Round id', true)]),
    ],
  },
  {
    name: 'mappool', description: 'Mappool management',
    commands: [
      command('list', 'List mappools'),
      command('get', 'Show a mappool', undefined, [opt('id', 'Mappool id', true)]),
      command('publish', 'Publish a mappool', 'mappool.manage', [opt('id', 'Mappool id', true)]),
      command('generate-pack', 'Generate a mappool pack', 'mappool.manage', [opt('id', 'Mappool id', true)]),
    ],
  },
  {
    name: 'bracket', description: 'Bracket management',
    commands: [
      command('list', 'List brackets'),
      command('get', 'Show a bracket', undefined, [opt('id', 'Bracket id', true)]),
    ],
  },
  {
    name: 'bracket-node', description: 'Bracket node management',
    commands: [
      command('get', 'Show a bracket node', undefined, [opt('id', 'Node id', true)]),
      command('advance', 'Advance a bracket node', 'competition.manage', [
        opt('id', 'Node id', true),
        opt('winner_team_id', 'Winner team id', true),
      ]),
    ],
  },
  {
    name: 'lobby', description: 'Lobby management',
    commands: [
      command('list', 'List lobbies'),
      command('show', 'Show a lobby', undefined, [opt('id', 'Lobby id', true)]),
      command('create', 'Create a lobby', 'competition.manage', [
        opt('name', 'Lobby name'),
        opt('round_id', 'Round id'),
      ]),
      command('schedule', 'Schedule a lobby', 'competition.manage', [
        opt('id', 'Lobby id', true),
        opt('schedule_at', 'ISO datetime', true),
      ]),
      command('lock-scores', 'Lock or unlock lobby scores', 'competition.manage', [
        opt('id', 'Lobby id', true),
        opt('locked', 'true to lock, false to unlock', true, 'boolean'),
      ]),
      command('set-referee', 'Assign a referee', 'competition.manage', [
        opt('id', 'Lobby id', true),
        opt('user_id', 'Referee user id', true),
      ]),
      command('claim-referee', 'Claim referee on a lobby', 'competition.manage', [
        opt('id', 'Lobby id', true),
      ]),
      command('leave-referee', 'Leave referee on a lobby', 'competition.manage', [
        opt('id', 'Lobby id', true),
      ]),
      command('set-osu-lobby', 'Link an osu! mp lobby id', 'competition.manage', [
        opt('id', 'Lobby id', true),
        opt('osu_lobby_id', 'osu! multiplayer match id', true),
      ]),
      command('import-scores', 'Import osu! scores', 'competition.manage', [
        opt('lobby_id', 'Lobby id', true),
        opt('osu_match_id', 'osu! match id to fetch/link'),
        opt('payload', 'JSON osu match payload (games or events)'),
      ]),
    ],
  },
  {
    name: 'match', description: 'Match management',
    commands: [
      command('list', 'List matches'),
      command('show', 'Show a match', undefined, [opt('id', 'Match id', true)]),
      command('forfeit', 'Record a forfeit', 'competition.manage', [
        opt('id', 'Match id', true),
        opt('winner_team_id', 'Winner team id', true),
      ]),
    ],
  },
  {
    name: 'schedule', description: 'Scheduling',
    commands: [
      command('list', 'List scheduled matches'),
      command('propose-lobby', 'Propose a qualifier lobby', undefined, [
        opt('round_id', 'Round id', true),
        opt('schedule_at', 'ISO datetime', true),
        opt('team_id', 'Team id'),
        opt('name', 'Lobby name'),
      ]),
      command('join-lobby', 'Join a qualifier lobby (instant)', undefined, [
        opt('lobby_id', 'Lobby id', true),
        opt('team_id', 'Team id (defaults to your edition team)'),
      ]),
      command('switch-lobby', 'Move to another qualifier lobby (instant)', undefined, [
        opt('lobby_id', 'Target lobby id', true),
        opt('from_lobby_id', 'Source lobby id (optional)'),
        opt('team_id', 'Team id (defaults to your edition team)'),
      ]),
      command('request', 'Propose a time for your match', undefined, [
        opt('schedule_at', 'ISO datetime', true),
        opt('match_id', 'Match id (defaults to your next match)'),
      ]),
      command('confirm', 'Confirm a schedule', 'competition.manage', [opt('id', 'Request id', true)]),
    ],
  },
  { name: 'roster', description: 'Roster information', commands: [command('list', 'List active roster players')] },
];

const spanish = (text: string) => botCommandsEs[text] ?? text;

const localized = (group: BotCommandGroup): BotCommandGroup => ({
  ...group,
  description: spanish(group.description),
  commands: group.commands.map((entry) => ({
    ...entry,
    description: spanish(entry.description),
    options: entry.options?.map((option) => ({ ...option, description: spanish(option.description) })),
  })),
});

export function getBotCommandCatalog(lang = 'en') {
  return { lang, groups: lang.startsWith('es') ? botCommandCatalog.map(localized) : botCommandCatalog };
}

function commandRole(permission?: string): 'anyone' | 'staff' | 'admin' {
  if (!permission) return 'anyone';
  if (permission.startsWith('platform') || permission.includes('admin')) return 'admin';
  return 'staff';
}

/** Paged command rows for the public commands list. Unpaged callers keep the catalog. */
export function pageBotCommandCatalog(
  lang: string,
  query: { page?: string; limit?: string; q?: string; role?: string; category?: string },
) {
  const catalog = getBotCommandCatalog(lang);
  if (query.page == null || String(query.page).trim() === '') return catalog;
  const limit = Math.min(Math.max(Math.trunc(Number(query.limit)) || 20, 1), 100);
  const requested = Math.max(Math.trunc(Number(query.page)) || 1, 1);
  const needle = (query.q ?? '').trim().toLowerCase();
  const rows = catalog.groups.flatMap((group) =>
    group.commands.map((command) => ({
      group: group.name,
      groupDescription: group.description,
      name: command.name,
      description: command.description,
      permission: command.permission,
      min_role: commandRole(command.permission),
    })),
  );
  const filtered = rows.filter((row) => {
    if (query.role && row.min_role !== query.role) return false;
    if (query.category && row.group !== query.category) return false;
    if (!needle) return true;
    return `${row.group} ${row.groupDescription} ${row.name} ${row.description}`.toLowerCase().includes(needle);
  });
  const total = filtered.length;
  const pages = Math.max(1, Math.ceil(total / limit) || 1);
  const page = Math.min(requested, pages);
  const start = (page - 1) * limit;
  return {
    lang,
    items: filtered.slice(start, start + limit),
    meta: {
      page,
      limit,
      total,
      pages,
      catalogTotal: rows.length,
      facets: { categories: catalog.groups.map((group) => group.name) },
    },
  };
}

export function hasBotCommand(path: string): boolean {
  const [group, name = group] = path.split('.');
  return botCommandCatalog.some((entry) =>
    entry.name === group && entry.commands.some((item) => item.name === name));
}

/** Fully-qualified `group.command` paths (single-command groups use `group` only when name matches). */
export function listCatalogCommandPaths(): string[] {
  return botCommandCatalog.flatMap((group) =>
    group.commands.map((entry) =>
      group.name === entry.name ? group.name : `${group.name}.${entry.name}`));
}

function toApiOption(option: BotCommandOption) {
  return {
    type: optionTypeId[option.type ?? 'string'],
    name: option.name,
    description: option.description,
    required: Boolean(option.required),
    ...(option.choices?.length
      ? { choices: option.choices.map((choice) => ({ name: choice.name, value: choice.value })) }
      : {}),
  };
}

export type DiscordRegistrationCommand = {
  name: string;
  description: string;
  type: number;
  options?: Array<Record<string, unknown>>;
};

/**
 * Discord Application Command registration payloads matching the catalog.
 * Suitable for PUT `/applications/{id}/commands` (or guild commands).
 */
export function toDiscordRegistrationPayloads(): DiscordRegistrationCommand[] {
  return botCommandCatalog.map((group) => {
    const isSingle = group.commands.length === 1 && group.commands[0]?.name === group.name;
    if (isSingle) {
      const entry = group.commands[0]!;
      return {
        name: group.name,
        description: entry.description || group.description,
        type: 1,
        options: (entry.options ?? []).map(toApiOption),
      };
    }
    return {
      name: group.name,
      description: group.description,
      type: 1,
      options: group.commands.map((entry) => ({
        type: SUB_COMMAND,
        name: entry.name,
        description: entry.description,
        options: (entry.options ?? []).map(toApiOption),
      })),
    };
  });
}

export type RegisterDiscordCommandsInput = {
  /** Bot token (`Bot …` Authorization). */
  botToken: string;
  /** Discord application / client id. */
  applicationId: string;
  /** When set, registers guild commands (instant); otherwise global. */
  guildId?: string;
  /** Override payloads; defaults to catalog. */
  commands?: DiscordRegistrationCommand[];
  fetchImpl?: typeof fetch;
};

/**
 * PUT slash commands to Discord so option schemas match the catalog.
 * Uses guild scope when `guildId` is provided (faster propagation for ops).
 */
export async function registerDiscordApplicationCommands(input: RegisterDiscordCommandsInput) {
  const token = input.botToken.trim();
  const applicationId = input.applicationId.trim();
  if (!token) throw new Error('discord_bot_token_not_configured');
  if (!applicationId) throw new Error('discord_application_id_not_configured');

  const commands = input.commands ?? toDiscordRegistrationPayloads();
  const path = input.guildId
    ? `/applications/${applicationId}/guilds/${input.guildId}/commands`
    : `/applications/${applicationId}/commands`;
  const fetchImpl = input.fetchImpl ?? fetch;
  const response = await fetchImpl(`https://discord.com/api/v10${path}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bot ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(commands),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`discord_register_commands_failed:${response.status}${detail ? `:${detail}` : ''}`);
  }
  const registered = await response.json() as unknown;
  return {
    scope: input.guildId ? 'guild' as const : 'global' as const,
    guildId: input.guildId ?? null,
    count: Array.isArray(registered) ? registered.length : commands.length,
    commands: registered,
  };
}
