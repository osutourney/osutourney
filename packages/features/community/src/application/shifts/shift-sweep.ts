/**
 * Tells the staff of a match when it moves, and looks for someone when a place is left empty. It
 * compares the lobbies with what each person was last told, so it does not matter whether the
 * time or the staff changed on the website, the bot, a schedule request or the auto scheduler.
 */
import type { ShiftNoticeKind } from '@osutourney/contracts/staff-notices';
import type { CommunityStore, ShiftRow } from '../../stores.js';
import { runningEditions, runningLobbies, type RunningEdition } from './shift-editions.js';
import type { ShiftLobby, ShiftSources } from './shift-sources.js';

export type ShiftNotice = {
  kind: ShiftNoticeKind;
  /** `dm:<discordId>` or `channel:<id>`. */
  channel: string;
  userId?: number;
  shiftId: number;
  role: string;
  lobbyName: string;
  editionId: number;
  editionName: string;
  at: Date | null;
  /** Who the notice is about, when it is not the reader. */
  who?: string;
};

/** Someone asked about a new time and silent this close to it is asked again, and the host told. */
export const ANSWER_BY_MS = 2 * 60 * 60_000;
/** A new time is not asked about twice right away. */
const ASK_AGAIN_AFTER_MS = 15 * 60_000;
/** A lobby this late is still watched: a last minute change of time must reach its staff. */
const LATE_MS = 24 * 60 * 60_000;

const VACANT = ['open', 'posted', 'covered'];
const sameTime = (a: Date | null, b: Date | null) => a?.getTime() === b?.getTime();

type Context = {
  store: CommunityStore;
  sources: ShiftSources;
  send: (notice: ShiftNotice) => Promise<void>;
  now: Date;
};

export async function sweepShifts(
  store: CommunityStore, sources: ShiftSources, send: (notice: ShiftNotice) => Promise<void>, now = new Date(),
): Promise<{ sent: number }> {
  let sent = 0;
  const context = { store, sources, send: async (item: ShiftNotice) => { await send(item); sent += 1; }, now };
  const lobbies = await runningLobbies(sources, new Date(now.getTime() - LATE_MS));
  const rows = await store.shifts.allShifts();
  const byLobby = new Map<number, ShiftRow[]>();
  for (const row of rows) byLobby.set(row.lobby_id, [...(byLobby.get(row.lobby_id) ?? []), row]);

  const editions = new Map((await runningEditions(sources, [...new Set(lobbies.map((lobby) => lobby.editionId))]))
    .map((edition) => [edition.id, edition]));
  for (const lobby of lobbies) {
    const edition = editions.get(lobby.editionId);
    const known = byLobby.get(lobby.id) ?? [];
    byLobby.delete(lobby.id);
    if (edition && (known.length || lobby.staff.length)) await sweepLobby(context, edition, lobby, known);
  }
  // Played, cancelled or deleted: nothing left to say.
  for (const row of [...byLobby.values()].flat()) await store.shifts.deleteShift(row.id);
  return { sent };
}

async function sweepLobby(context: Context, edition: RunningEdition, lobby: ShiftLobby, known: ShiftRow[]) {
  const { store, now } = context;
  const at = lobby.scheduledAt;
  const wait = at ? at.getTime() - now.getTime() : null;

  for (const { userId, role } of lobby.staff) {
    const row = known.find((item) => item.user_id === userId && item.role === role);
    const key = { lobby_id: lobby.id, user_id: userId, role };
    if (!row || VACANT.includes(row.state)) {
      await coverVacancies(context, edition, lobby, known, role, userId);
      await store.shifts.saveShift(key, { state: 'assigned', scheduledAt: at });
    } else if (!sameTime(row.scheduledAt, at)) {
      await store.shifts.saveShift(key, { state: at ? 'asked' : 'assigned', scheduledAt: at, remindedFor: null });
      if (at && wait! > 0) await tell(context, edition, lobby, row, 'moved', [userId]);
    } else if (row.state === 'asked' && wait != null && wait > 0 && wait <= ANSWER_BY_MS && !sameTime(row.remindedFor, at)
      && now.getTime() - row.updatedAt.getTime() >= ASK_AGAIN_AFTER_MS) {
      await store.shifts.saveShift(key, { remindedFor: at });
      await tell(context, edition, lobby, row, 'reminder', [userId]);
      await tell(context, edition, lobby, row, 'unanswered', edition.hostUserIds, userId);
    }
  }

  const held = (row: ShiftRow) => lobby.staff.some((item) => item.userId === row.user_id && item.role === row.role);
  for (const row of known.filter((item) => !held(item))) {
    const roleCovered = lobby.staff.some((item) => item.role === row.role);
    // Taken, but the join did not go through: offer it again.
    const lost = row.state === 'covered' && !roleCovered;
    if (row.state === 'posted') continue;
    const upcoming = wait != null && wait > 0;
    // Left empty (given up, removed or left on the website): someone has to cover it.
    if (!roleCovered && (row.state === 'open' || lost || row.state !== 'covered') && upcoming) {
      await store.shifts.saveShift(
        { lobby_id: row.lobby_id, user_id: row.user_id, role: row.role }, { state: 'posted', scheduledAt: at },
      );
      if (edition.channelId) await context.send(notice(edition, lobby, row, 'vacancy', `channel:${edition.channelId}`));
      else await tell(context, edition, lobby, row, 'vacancy', edition.hostUserIds, row.user_id);
    } else {
      // Others still hold the role: they are the substitutes, and hear who is gone.
      if (roleCovered && row.state !== 'covered' && upcoming) {
        const substitutes = lobby.staff.filter((item) => item.role === row.role).map((item) => item.userId);
        await tell(context, edition, lobby, row, 'backup', substitutes, row.user_id);
      }
      await store.shifts.deleteShift(row.id);
    }
  }
}

/** Someone new holds the role: the search for it is over, and the host hears who it was. */
async function coverVacancies(
  context: Context, edition: RunningEdition, lobby: ShiftLobby, known: ShiftRow[], role: string, userId: number,
) {
  for (const row of known.filter((item) => item.role === role && VACANT.includes(item.state))) {
    known.splice(known.indexOf(row), 1);
    // The same row is about to be written again when its owner takes the place back.
    if (row.user_id !== userId) await context.store.shifts.deleteShift(row.id);
    await tell(context, edition, lobby, row, 'covered', edition.hostUserIds, userId);
  }
}

function notice(
  edition: RunningEdition, lobby: ShiftLobby, row: ShiftRow, kind: ShiftNoticeKind, channel: string,
): ShiftNotice {
  return {
    kind, channel, shiftId: row.id, role: row.role, lobbyName: lobby.name,
    editionId: edition.id, editionName: edition.name, at: lobby.scheduledAt,
  };
}

/** A DM to each of those who linked Discord. One that fails must not stop the others. */
async function tell(
  context: Context, edition: RunningEdition, lobby: ShiftLobby, row: ShiftRow, kind: ShiftNoticeKind,
  userIds: number[], aboutUserId?: number,
) {
  const people = await context.sources.people([...new Set([...userIds, ...(aboutUserId ? [aboutUserId] : [])])]);
  const who = people.find((person) => person.id === aboutUserId)?.username;
  for (const person of people) {
    if (!userIds.includes(person.id) || !person.discordId) continue;
    await context.send({ ...notice(edition, lobby, row, kind, `dm:${person.discordId}`), userId: person.id, who });
  }
}
