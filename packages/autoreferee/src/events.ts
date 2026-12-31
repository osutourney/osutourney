import type { DraftSide, MapGame, RefereePhase, RefereeStateSnapshot } from './referee/types.js';

export type LobbyCreatedEvent = {
  mpId: string;
  channel: string;
  url: string;
  lobbyName: string;
};

export type RefereeEventMap = {
  state: RefereeStateSnapshot;
  phase: { phase: RefereePhase; detail?: string };
  chat: { channel: string; user: string; message: string };
  lobby_created: LobbyCreatedEvent;
  /** `!panic`: the bot stopped and waits for staff. */
  hold: { by: string };
  /** The room was given back to the bot. */
  release: { by: string };
  announce: { message: string };
  /** Bancho map ended — host should fetch osu API and `score.apply`. */
  map_finished: {
    mpId: string;
    channel?: string;
    slot?: string;
    beatmapId?: string;
    disconnectedOsuIds: string[];
    /** IRC-provided scores when available (usually empty on live Bancho). */
    ircScores: Array<{
      osuId: string;
      score: number;
      team?: string;
      username?: string;
      mods?: string[];
    }>;
  };
  score: {
    red: number;
    blue: number;
    mapScores?: Array<{
      osuId: string;
      /** Adjusted score (multipliers applied). */
      score: number;
      rawScore?: number;
      mods?: string[];
      team?: string;
      username?: string;
      disconnected?: boolean;
      accuracy?: number;
      maxCombo?: number;
      statistics?: Record<string, unknown>;
    }>;
    slot?: string;
    beatmapId?: string;
    game?: MapGame;
  };
  forfeit: { side?: DraftSide; both?: boolean; reason: string };
  abort: {
    reason: string;
    abortsThisMap: number;
    maxAbortsPerMap: number;
    byBot: boolean;
  };
  /** Team called a between-map timeout. */
  timeout: {
    side: DraftSide;
    remaining: number;
    durationSec: number;
  };
  finished: {
    winner?: DraftSide;
    score: { red: number; blue: number };
    reason: string;
  };
  error: { message: string; cause?: unknown };
};

export type RefereeEventName = keyof RefereeEventMap;

export type RefereeListener<K extends RefereeEventName> = (payload: RefereeEventMap[K]) => void | Promise<void>;

export class RefereeEmitter {
  private listeners = new Map<RefereeEventName, Set<RefereeListener<RefereeEventName>>>();

  on<K extends RefereeEventName>(event: K, listener: RefereeListener<K>) {
    const set = this.listeners.get(event) ?? new Set();
    set.add(listener as RefereeListener<RefereeEventName>);
    this.listeners.set(event, set);
    return () => this.off(event, listener);
  }

  off<K extends RefereeEventName>(event: K, listener: RefereeListener<K>) {
    this.listeners.get(event)?.delete(listener as RefereeListener<RefereeEventName>);
  }

  /** Listeners are not awaited; one that fails is reported as `error` and never stops the match. */
  emit<K extends RefereeEventName>(event: K, payload: RefereeEventMap[K]) {
    const failed = (cause: unknown) => {
      if (event !== 'error') this.emit('error', { message: `${event}_listener_failed`, cause });
    };
    for (const listener of this.listeners.get(event) ?? []) {
      try {
        void Promise.resolve(listener(payload)).catch(failed);
      } catch (cause) {
        failed(cause);
      }
    }
  }
}
