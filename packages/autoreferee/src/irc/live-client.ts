import net from 'node:net';
import { isMatchAbortedMessage, parsePlayerLeft } from './parse-match-abort.js';
import { isMatchFinishedMessage } from './parse-match-finished.js';
import { parseMpCreated } from './parse-mp-created.js';
import { parseMpSettingsReady } from './parse-settings.js';
import type {
  BanchoIrcClient,
  BanchoIrcClientOptions,
  LobbyReadyInspect,
  LobbyReadyPlayer,
} from './types.js';

type ChatHandler = (event: { channel: string; user: string; message: string }) => void | Promise<void>;
type MatchHandler = (event: {
  channel: string;
  mpId: string;
  scores: Array<{ osuId: string; username?: string; score: number; team?: string }>;
}) => void | Promise<void>;
type AbortHandler = (event: { channel: string; mpId: string }) => void | Promise<void>;
type JoinHandler = (event: {
  channel: string;
  mpId: string;
  osuId: string;
  username?: string;
  ready?: boolean;
}) => void | Promise<void>;
type LeftHandler = (event: {
  channel: string;
  mpId: string;
  osuId: string;
  username?: string;
}) => void | Promise<void>;

/** Bancho silences whoever sends more than 10 lines in 5 s; one place is kept for replies to PING. */
const SEND_LIMIT = 9;
const SEND_WINDOW_MS = 5_000;
/** Lines kept while the connection is down. */
const MAX_PENDING_LINES = 500;
const LOGIN_TIMEOUT_MS = 15_000;
/** Leaves room for the command to wait its turn to be sent. */
const INSPECT_TIMEOUT_MS = 10_000;
const KEEP_ALIVE_MS = 30_000;

/** Bancho takes `#id` or a name with underscores. Our ids are numeric. */
function playerTarget(target: string): string {
  const value = target.trim();
  return /^\d+$/.test(value) ? `#${value}` : value.replace(/ /g, '_');
}

/**
 * Minimal Bancho IRC client (no BanchoJS).
 * Supports multiparse of PRIVMSG + BanchoBot multiplayer lines enough for auto-ref.
 */
export class LiveBanchoIrcClient implements BanchoIrcClient {
  connected = false;
  readonly fake = false;
  get closed() { return this.intentionalDisconnect; }
  private socket: net.Socket | undefined;
  private buffer = '';
  private username: string;
  private password: string;
  private host: string;
  private port: number;
  private chatHandlers: ChatHandler[] = [];
  private matchHandlers: MatchHandler[] = [];
  private abortHandlers: AbortHandler[] = [];
  private joinHandlers: JoinHandler[] = [];
  private leftHandlers: LeftHandler[] = [];
  private readyCache = new Map<string, Map<string, LobbyReadyPlayer>>();
  private pendingCreate: {
    resolve: (value: { mpId: string; channel: string; url: string }) => void;
    reject: (err: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  } | undefined;
  /** Shared sessions can receive concurrent `!mp make`; serialize them. */
  private createQueue: Array<{
    name: string;
    resolve: (value: { mpId: string; channel: string; url: string }) => void;
    reject: (err: Error) => void;
  }> = [];
  private pendingSettings = new Map<string, {
    chunks: string[];
    resolve: (value: LobbyReadyInspect) => void;
    reject: (err: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }>();
  private trackedChannels = new Set<string>();
  private pendingLogin?: { accept: () => void; refuse: () => void };
  private reconnectAttempts = 0;
  private reconnectTimer?: ReturnType<typeof setTimeout>;
  private intentionalDisconnect = false;
  private outbox: string[] = [];
  private sentAt: number[] = [];
  private flushTimer?: ReturnType<typeof setTimeout>;

  constructor(options: BanchoIrcClientOptions) {
    this.username = options.username?.trim() ?? '';
    this.password = options.password?.trim() ?? '';
    this.host = options.host ?? 'irc.ppy.sh';
    this.port = options.port ?? 6667;
  }

  onChat(handler: ChatHandler) { this.chatHandlers.push(handler); }
  onMatchFinished(handler: MatchHandler) { this.matchHandlers.push(handler); }
  onMatchAborted(handler: AbortHandler) { this.abortHandlers.push(handler); }
  onPlayerJoined(handler: JoinHandler) { this.joinHandlers.push(handler); }
  onPlayerLeft(handler: LeftHandler) { this.leftHandlers.push(handler); }

  async connect() {
    if (!this.username || !this.password) {
      throw new Error('BANCHO_USERNAME and BANCHO_PASSWORD required for live IRC');
    }
    this.intentionalDisconnect = false;
    try {
      await this.openSocket();
    } catch (error) {
      // Nobody keeps a client that never connected: it must not go on trying by itself.
      await this.disconnect();
      throw error;
    }
  }

  /** Resolves once Bancho accepts the login (001), not when the socket opens. */
  private openSocket(): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const socket = net.createConnection({ host: this.host, port: this.port }, () => {
        this.socket = socket;
        this.buffer = '';
        this.writeRaw(`PASS ${this.password}`);
        this.writeRaw(`NICK ${this.username}`);
        this.writeRaw(`USER ${this.username} 0 * :${this.username}`);
      });
      const timer = setTimeout(() => {
        reject(new Error('bancho_login_timeout'));
        socket.destroy();
      }, LOGIN_TIMEOUT_MS);
      this.pendingLogin = {
        accept: () => {
          clearTimeout(timer);
          this.connected = true;
          this.reconnectAttempts = 0;
          this.rejoinTrackedChannels();
          this.flush();
          this.pumpCreateQueue();
          resolve();
        },
        refuse: () => {
          clearTimeout(timer);
          // The same password will not work the next time either.
          this.intentionalDisconnect = true;
          reject(new Error('bancho_auth_failed'));
          socket.destroy();
        },
      };
      socket.setKeepAlive(true, KEEP_ALIVE_MS);
      socket.setEncoding('utf8');
      socket.on('data', (chunk) => this.onData(String(chunk)));
      socket.on('error', reject);
      socket.on('close', () => {
        clearTimeout(timer);
        reject(new Error('bancho_connection_closed'));
        if (this.socket && this.socket !== socket) return;
        this.connected = false;
        this.socket = undefined;
        this.pendingLogin = undefined;
        if (!this.intentionalDisconnect) this.scheduleReconnect();
      });
    });
  }

  private scheduleReconnect() {
    if (this.reconnectTimer || this.intentionalDisconnect) return;
    const attempt = this.reconnectAttempts++;
    const delayMs = Math.min(30_000, 1_000 * 2 ** Math.min(attempt, 5));
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = undefined;
      // A failed attempt closes its socket, which schedules the next one.
      this.openSocket().catch(() => undefined);
    }, delayMs);
  }

  private rejoinTrackedChannels() {
    for (const channel of this.trackedChannels) {
      this.writeRaw(`JOIN ${channel}`);
    }
  }

  async joinChannel(channel: string) {
    const key = channel.startsWith('#') ? channel : `#${channel}`;
    this.trackedChannels.add(key);
    if (this.connected) this.writeRaw(`JOIN ${key}`);
  }

  async disconnect() {
    this.intentionalDisconnect = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = undefined;
    }
    clearTimeout(this.flushTimer);
    this.flushTimer = undefined;
    if (this.socket) {
      // Whatever was waiting its turn (a last `!mp close`) goes out before leaving.
      if (this.connected) for (const line of this.outbox.slice(0, SEND_LIMIT)) this.writeRaw(line);
      this.writeRaw('QUIT :bye');
      this.socket.destroySoon();
    }
    this.outbox = [];
    if (this.pendingCreate) {
      clearTimeout(this.pendingCreate.timer);
      this.pendingCreate.reject(new Error('create_lobby_disconnected'));
      this.pendingCreate = undefined;
    }
    for (const pending of this.createQueue.splice(0)) {
      pending.reject(new Error('create_lobby_disconnected'));
    }
    this.connected = false;
    this.socket = undefined;
  }

  /** One command per line: a line break in a name or a message would start another one. */
  private writeRaw(line: string) {
    this.socket?.write(`${line.replace(/[\r\n]+/g, ' ')}\r\n`);
  }

  /** Messages leave in order and within the limit of Bancho; during a reconnection they wait. */
  private channelSend(channel: string, content: string) {
    if (this.intentionalDisconnect) throw new Error('bancho_not_connected');
    if (this.outbox.length >= MAX_PENDING_LINES) throw new Error('bancho_outbox_full');
    this.outbox.push(`PRIVMSG ${channel} :${content}`);
    this.flush();
  }

  private flush() {
    if (this.flushTimer || !this.connected) return;
    const now = Date.now();
    this.sentAt = this.sentAt.filter((at) => now - at < SEND_WINDOW_MS);
    while (this.outbox.length && this.sentAt.length < SEND_LIMIT) {
      this.writeRaw(this.outbox.shift()!);
      this.sentAt.push(now);
    }
    if (!this.outbox.length) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = undefined;
      this.flush();
    }, this.sentAt[0]! + SEND_WINDOW_MS - now + 50);
  }

  private onData(chunk: string) {
    this.buffer += chunk;
    const parts = this.buffer.split(/\r?\n/);
    this.buffer = parts.pop() ?? '';
    for (const line of parts) {
      if (!line) continue;
      if (line.startsWith('PING ')) {
        this.writeRaw(`PONG ${line.slice(5)}`);
        continue;
      }
      this.handleLine(line);
    }
  }

  /** BanchoBot confirms `!mp make` via PM/NOTICE (body or full IRC line). */
  private tryResolveCreate(text: string) {
    if (!this.pendingCreate) return false;
    const created = parseMpCreated(text);
    if (!created) return false;
    clearTimeout(this.pendingCreate.timer);
    const resolve = this.pendingCreate.resolve;
    this.pendingCreate = undefined;
    // Ensure we are in the lobby channel for later !mp * / events.
    this.trackedChannels.add(created.channel);
    this.writeRaw(`JOIN ${created.channel}`);
    resolve(created);
    this.pumpCreateQueue();
    return true;
  }

  private handleLine(line: string) {
    const numeric = line.match(/^:\S+ (\d{3}) /)?.[1];
    if (numeric === '001' || numeric === '464') {
      const login = this.pendingLogin;
      this.pendingLogin = undefined;
      if (numeric === '001') login?.accept();
      else login?.refuse();
      return;
    }

    // NOTICE (BanchoBot sometimes uses this for match created)
    const notice = line.match(/^:(\S+?)(?:!\S+)? NOTICE (\S+) :(.+)$/i);
    if (notice) {
      this.tryResolveCreate(notice[3]!);
      return;
    }

    // :BanchoBot!cho@ppy.sh PRIVMSG #mp_1 :...  OR  PRIVMSG lehenna :Created ... mp/123
    const priv = line.match(/^:(\S+?)(?:!(\S+))? PRIVMSG (\S+) :(.+)$/i);
    if (!priv) return;
    const nick = priv[1]!.split('!')[0]!;
    const channel = priv[3]!;
    const message = priv[4]!;

    // Players can write any of the lines below: only BanchoBot's are news about the lobby.
    if (nick.toLowerCase() === 'banchobot') this.handleBanchoBot(channel, message);

    void Promise.all(this.chatHandlers.map((handler) => handler({ channel, user: nick, message })));
  }

  private handleBanchoBot(channel: string, message: string) {
    // `!mp make` ack is a PM to the IRC nick with the osu.ppy.sh/mp/ URL.
    if (!channel.startsWith('#') && this.tryResolveCreate(message)) return;

    const pending = this.pendingSettings.get(channel);
    if (pending) {
      pending.chunks.push(message);
      clearTimeout(pending.timer);
      pending.timer = setTimeout(() => {
        const joined = pending.chunks.join('\n');
        const players = parseMpSettingsReady(joined);
        this.pendingSettings.delete(channel);
        pending.resolve({
          players: players.length ? players : [...(this.readyCache.get(channel)?.values() ?? [])],
          raw: joined,
        });
      }, 300);
    }

    if (/joined in slot/i.test(message)) {
      const join = message.match(/(.+?)\s+joined in slot\s+(\d+)/i);
      if (join) {
        const username = join[1]!.trim();
        const slot = Number(join[2]);
        const mpId = channel.replace(/^#mp_/, '');
        void Promise.all(this.joinHandlers.map((handler) => handler({
          channel,
          mpId,
          osuId: username,
          username,
          ready: false,
        })));
        const map = this.readyCache.get(channel) ?? new Map();
        map.set(username, { osuId: username, username, ready: false, slot });
        this.readyCache.set(channel, map);
      }
    }

    // `Name changed to Ready` / `Not Ready`
    const readyChange = message.match(/^(.+?)\s+changed to\s+(Ready|Not Ready)\b/i);
    if (readyChange) {
      const username = readyChange[1]!.trim();
      const ready = readyChange[2]!.toLowerCase() === 'ready';
      const map = this.readyCache.get(channel) ?? new Map();
      const prev = [...map.values()].find((row) =>
        row.username?.toLowerCase() === username.toLowerCase()
        || row.osuId.toLowerCase() === username.toLowerCase());
      const key = prev?.osuId ?? username;
      map.set(key, {
        osuId: key,
        username: prev?.username ?? username,
        ready,
        slot: prev?.slot,
        team: prev?.team,
      });
      this.readyCache.set(channel, map);
    }

    const leftName = parsePlayerLeft(message);
    if (leftName) {
      const mpId = channel.replace(/^#mp_/, '');
      const map = this.readyCache.get(channel);
      map?.delete(leftName);
      for (const [key, row] of map ?? []) {
        if (row.username?.toLowerCase() === leftName.toLowerCase()) map?.delete(key);
      }
      void Promise.all(this.leftHandlers.map((handler) => handler({
        channel,
        mpId,
        osuId: leftName,
        username: leftName,
      })));
    }

    if (isMatchAbortedMessage(message)) {
      const mpId = channel.replace(/^#mp_/, '');
      void Promise.all(this.abortHandlers.map((handler) => handler({ channel, mpId })));
    } else if (isMatchFinishedMessage(message)) {
      const mpId = channel.replace(/^#mp_/, '');
      void Promise.all(this.matchHandlers.map((handler) => handler({
        channel,
        mpId,
        scores: [],
      })));
    }
  }

  private pumpCreateQueue() {
    if (this.pendingCreate || this.createQueue.length === 0 || !this.connected) return;
    const next = this.createQueue.shift()!;
    const timer = setTimeout(() => {
      if (this.pendingCreate?.resolve === next.resolve) this.pendingCreate = undefined;
      next.reject(new Error('create_lobby_timeout'));
      this.pumpCreateQueue();
    }, 20_000);
    this.pendingCreate = { resolve: next.resolve, reject: next.reject, timer };
    // Prefer `!mp make` via BanchoBot PM; response is also a PM with the mp link.
    this.channelSend('BanchoBot', `!mp make ${next.name}`);
  }

  async createMultiLobby(name: string) {
    if (this.intentionalDisconnect) throw new Error('bancho_not_connected');
    return new Promise<{ mpId: string; channel: string; url: string }>((resolve, reject) => {
      this.createQueue.push({ name, resolve, reject });
      this.pumpCreateQueue();
    });
  }

  async invitePlayer(channel: string, target: string) {
    this.channelSend(channel, `!mp invite ${playerTarget(target)}`);
  }

  async addref(channel: string, target: string) {
    this.channelSend(channel, `!mp addref ${playerTarget(target)}`);
  }

  async setMap(channel: string, beatmapId: string, mods: string[] = [], mode?: number) {
    // Bancho: map id and mods are separate commands (`!mp map` mode arg ≠ mods).
    this.channelSend(channel, mode ? `!mp map ${beatmapId} ${mode}` : `!mp map ${beatmapId}`);
    const normalized = mods
      .map((mod) => mod.replace(/^\+/, '').trim())
      .filter(Boolean);
    const freemod = normalized.some((mod) => /^freemod$/i.test(mod) || /^fm$/i.test(mod));
    if (freemod) {
      this.channelSend(channel, '!mp mods Freemod');
    } else if (normalized.length) {
      this.channelSend(channel, `!mp mods ${normalized.join(' ')}`);
    } else {
      this.channelSend(channel, '!mp mods None');
    }
  }

  async startMatch(channel: string, _countdownSec = 5) {
    // Always `!mp start 5` — Bancho countdown before map.
    this.channelSend(channel, '!mp start 5');
  }

  async mpAbort(channel: string) {
    this.channelSend(channel, '!mp abort');
  }

  async closeLobby(channel: string) {
    this.channelSend(channel, '!mp close');
    this.readyCache.delete(channel);
    this.trackedChannels.delete(channel);
  }

  async sendMessage(channel: string, content: string) {
    this.channelSend(channel, content);
  }

  async setSize(channel: string, size: number) {
    this.channelSend(channel, `!mp size ${size}`);
  }

  async mpSet(channel: string, args: string) {
    this.channelSend(channel, `!mp set ${args}`);
  }

  async mpTimer(channel: string, seconds: number) {
    this.channelSend(channel, `!mp timer ${seconds}`);
  }

  async mpAbortTimer(channel: string) {
    this.channelSend(channel, '!mp aborttimer');
  }

  async mpHost(channel: string, username: string) {
    this.channelSend(channel, `!mp host ${playerTarget(username)}`);
  }

  async mpClearHost(channel: string) {
    this.channelSend(channel, '!mp clearhost');
  }

  async inspectLobbyReady(channel: string): Promise<LobbyReadyInspect> {
    const existing = this.pendingSettings.get(channel);
    if (existing) {
      clearTimeout(existing.timer);
      existing.reject(new Error('inspect_superseded'));
      this.pendingSettings.delete(channel);
    }
    const result = new Promise<LobbyReadyInspect>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingSettings.delete(channel);
        const cached = [...(this.readyCache.get(channel)?.values() ?? [])];
        if (cached.length) resolve({ players: cached, raw: '' });
        else reject(new Error('inspect_ready_timeout'));
      }, INSPECT_TIMEOUT_MS);
      this.pendingSettings.set(channel, { chunks: [], resolve, reject, timer });
    });
    this.channelSend(channel, '!mp settings');
    return result;
  }
}
