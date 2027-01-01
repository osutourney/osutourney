import { invoke } from "@tauri-apps/api/core"
import { listen, type UnlistenFn } from "@tauri-apps/api/event"

export type IrcLineEvent = {
  raw: string
  prefix: string | null
  command: string
  channel: string | null
  sender: string | null
  text: string | null
}

export type IrcStatusEvent = {
  connected: boolean
  username: string | null
  error: string | null
}

export type IrcCredentials = {
  username: string
  password: string
}

type ChatMessage = {
  id: string
  timestamp: string
  channel: string
  sender: string
  text: string
  isBancho: boolean
}

/** Bancho `!mp settings` per-slot readiness (includes "No Map"). */
export type LobbySlotReadyStatus = "ready" | "not_ready" | "no_map"

export type LobbySlotState = {
  slot: number
  osuId?: string
  username: string
  team: "red" | "blue" | "none"
  /** Derived from `status === "ready"` for existing call sites. */
  ready: boolean
  /** Full Bancho slot status — use this when distinguishing No Map. */
  status: LobbySlotReadyStatus
  host: boolean
  mods: string[]
}

type LobbyTelemetry = {
  roomName: string | null
  mpUrl: string | null
  beatmapText: string | null
  teamMode: string | null
  winCondition: string | null
  activeMods: string | null
  playersCount: number | null
}

export type ChannelIrcState = {
  channel: string
  messages: ChatMessage[]
  slots: LobbySlotState[]
  telemetry: LobbyTelemetry
  allReady: boolean
  matchInProgress: boolean
}

export type CreatedMpAck = {
  mpId: string
  channel: string
  url: string
  roomName: string
  receivedAt: string
}

export type IrcStoreState = {
  connected: boolean
  username: string | null
  error: string | null
  channels: Record<string, ChannelIrcState>
  lastCreatedMp: CreatedMpAck | null
}

const EMPTY_TELEMETRY: LobbyTelemetry = {
  roomName: null,
  mpUrl: null,
  beatmapText: null,
  teamMode: null,
  winCondition: null,
  activeMods: null,
  playersCount: null,
}

export const INITIAL_IRC_STATE: IrcStoreState = {
  connected: false,
  username: null,
  error: null,
  channels: {},
  lastCreatedMp: null,
}

const SLOT_LINE_RE =
  /^Slot\s+(\d+)\s+(Not Ready|Ready|No Map)\s+https?:\/\/osu\.ppy\.sh\/u\/(\d+)\s+(.+?)(?:\s+\[(.+)\])?$/i

function slotTeam(meta: string): LobbySlotState["team"] {
  if (meta.includes("team red")) return "red"
  return meta.includes("team blue") ? "blue" : "none"
}

export function parseSlotLine(text: string): LobbySlotState | null {
  const match = SLOT_LINE_RE.exec(text.trim())
  if (!match) return null
  const slot = Number(match[1])
  const status = (match[2] ?? "").toLowerCase()
  const osuId = match[3]
  const username = (match[4] ?? "").trim()
  const rawBracket = match[5] ?? ""
  const metaLower = rawBracket.toLowerCase()

  const team = slotTeam(metaLower)

  const mods = rawBracket
    .split(/[/,|]+/)
    .map((part) => part.trim())
    .filter(
      (part) =>
        part.length > 0 &&
        !/^host$/i.test(part) &&
        !/^team\s+(red|blue)$/i.test(part) &&
        !/^none$/i.test(part),
    )

  const readyStatuses: Partial<Record<string, LobbySlotReadyStatus>> = { ready: "ready", "no map": "no_map" }
  const readyStatus = readyStatuses[status] ?? "not_ready"

  return {
    slot,
    osuId,
    username,
    team,
    ready: readyStatus === "ready",
    status: readyStatus,
    host: metaLower.includes("host"),
    mods,
  }
}

export function parseCreatedMpLine(text: string): Omit<CreatedMpAck, "receivedAt"> | null {
  const match = text.match(
    /Created the tournament match\s+(https:\/\/osu\.ppy\.sh\/mp\/(\d+))\s*(.*)$/i,
  )
  if (!match?.[2]) return null
  return {
    url: match[1]!,
    mpId: match[2],
    channel: `#mp_${match[2]}`,
    roomName: (match[3] ?? "").trim(),
  }
}

function parseTelemetryLine(
  prev: LobbyTelemetry,
  text: string,
): LobbyTelemetry {
  const trimmed = text.trim()

  const roomMatch = trimmed.match(
    /^Room name:\s*(.+?),\s*History:\s*(https:\/\/osu\.ppy\.sh\/mp\/\d+)/i,
  )
  if (roomMatch) {
    return {
      ...prev,
      roomName: roomMatch[1]?.trim() ?? prev.roomName,
      mpUrl: roomMatch[2]?.trim() ?? prev.mpUrl,
    }
  }

  const mapMatch = trimmed.match(/^Beatmap(?:\s+changed\s+to)?:\s*(.+)$/i)
  if (mapMatch) {
    return { ...prev, beatmapText: mapMatch[1]?.trim() ?? prev.beatmapText }
  }

  const modeMatch = trimmed.match(/^Team mode:\s*([^,]+),\s*Win condition:\s*(.+)$/i)
  if (modeMatch) {
    return {
      ...prev,
      teamMode: modeMatch[1]?.trim() ?? prev.teamMode,
      winCondition: modeMatch[2]?.trim() ?? prev.winCondition,
    }
  }

  const modsMatch = trimmed.match(/^Active mods:\s*(.+)$/i)
  if (modsMatch) {
    return { ...prev, activeMods: modsMatch[1]?.trim() ?? prev.activeMods }
  }

  const playersMatch = trimmed.match(/^Players:\s*(\d+)/i)
  if (playersMatch) {
    return { ...prev, playersCount: Number(playersMatch[1]) }
  }

  return prev
}

export function reduceIrcLine(
  state: IrcStoreState,
  event: IrcLineEvent,
  nowIso = new Date().toISOString(),
): IrcStoreState {
  if (event.command !== "PRIVMSG" || !event.channel || !event.text) {
    return state
  }

  const sender = event.sender ?? "system"
  const isBancho = sender.toLowerCase() === "banchobot"
  // BanchoBot PMs arrive with channel = our nick; group them under BanchoBot
  const targetChannel =
    isBancho && !event.channel.startsWith("#") ? "BanchoBot" : event.channel
  const channelKey = targetChannel.toLowerCase()

  const prev: ChannelIrcState = state.channels[channelKey] ?? {
    channel: targetChannel,
    messages: [],
    slots: [],
    telemetry: EMPTY_TELEMETRY,
    allReady: false,
    matchInProgress: false,
  }

  const nextMsg: ChatMessage = {
    id: `${nowIso}-${prev.messages.length}`,
    timestamp: nowIso.slice(11, 19),
    channel: targetChannel,
    sender,
    text: event.text,
    isBancho,
  }

  let slots = prev.slots
  let telemetry = prev.telemetry
  let allReady = prev.allReady
  let matchInProgress = prev.matchInProgress
  let lastCreatedMp = state.lastCreatedMp

  if (isBancho) {
    const created = parseCreatedMpLine(event.text)
    if (created) {
      lastCreatedMp = { ...created, receivedAt: nowIso }
    }

    telemetry = parseTelemetryLine(telemetry, event.text)

    if (/^Room name:/i.test(event.text)) {
      // Fresh !mp settings dump resets slots
      slots = []
    }

    const parsedSlot = parseSlotLine(event.text)
    if (parsedSlot) {
      const filtered = slots.filter((s) => s.slot !== parsedSlot.slot)
      slots = [...filtered, parsedSlot].sort((a, b) => a.slot - b.slot)
    } else if (/^All players are ready/i.test(event.text)) {
      allReady = true
    } else if (/^The match has started!/i.test(event.text)) {
      matchInProgress = true
      allReady = false
    } else if (
      /^The match has finished!/i.test(event.text) ||
      /^Aborted the match/i.test(event.text)
    ) {
      matchInProgress = false
    }
  }

  const messages = [...prev.messages.slice(-299), nextMsg]
  return {
    ...state,
    lastCreatedMp,
    channels: {
      ...state.channels,
      [channelKey]: {
        ...prev,
        messages,
        slots,
        telemetry,
        allReady,
        matchInProgress,
      },
    },
  }
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window
}

export const ircBridge = {
  connect: (username: string, password: string) =>
    invoke<void>("irc_connect", { username, password }),
  disconnect: () => invoke<void>("irc_disconnect"),
  join: (channel: string) => invoke<void>("irc_join", { channel }),
  part: (channel: string) => invoke<void>("irc_part", { channel }),
  send: (channel: string, message: string) =>
    invoke<void>("irc_send", { channel, message }),
  saveCredentials: (username: string, password: string) =>
    invoke<void>("irc_save_credentials", { username, password }),
  loadCredentials: () => invoke<IrcCredentials | null>("irc_load_credentials"),
  clearCredentials: () => invoke<void>("irc_clear_credentials"),
  onLine: (cb: (event: IrcLineEvent) => void): Promise<UnlistenFn> =>
    listen<IrcLineEvent>("irc:line", (ev) => cb(ev.payload)),
  onStatus: (cb: (event: IrcStatusEvent) => void): Promise<UnlistenFn> =>
    listen<IrcStatusEvent>("irc:status", (ev) => cb(ev.payload)),
}
