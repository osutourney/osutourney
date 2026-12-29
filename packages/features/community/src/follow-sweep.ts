/**
 * Compares the matches followers care about with what each was last told. What is told is stored
 * before it is sent, so a run that repeats or fails says nothing twice.
 */
import { followStates, follows, users, type DbPair } from '@osutourney/database';
import { eq, inArray } from 'drizzle-orm';
import { existingItems, itemsFor, teamsOfUsers, type FollowItem } from './infrastructure/follow-items.js';

export type FollowEvent = 'scheduled' | 'rescheduled' | 'unscheduled' | 'cancelled' | 'reminder' | 'result';

export type FollowNotice = {
  event: FollowEvent;
  discordId: string;
  userId: number;
  /** `null` when the match is gone. */
  item: FollowItem | null;
  itemKey: string;
};

export const REMINDER_MS = 15 * 60_000;
/** A result this old is history, not news. */
const RESULT_NEWS_MS = 24 * 60 * 60_000;

type State = typeof followStates.$inferSelect;
type Known = Pick<State, 'scheduledAt' | 'remindedFor' | 'resultSent'>;

const sameTime = (a: Date | null, b: Date | null) => a?.getTime() === b?.getTime();

/** What to say about one item, and what is then known. `teamFollower` also hears results. */
export function nextNotice(
  item: FollowItem, known: Known | undefined, teamFollower: boolean, now: Date,
): { event?: FollowEvent; known: Known } {
  const state: Known = known ?? { scheduledAt: null, remindedFor: null, resultSent: false };
  if (item.finished) {
    const news = known ? !known.resultSent : item.endedAt != null && now.getTime() - item.endedAt.getTime() < RESULT_NEWS_MS;
    return {
      event: teamFollower && news ? 'result' : undefined,
      known: { ...state, scheduledAt: item.scheduledAt, resultSent: true },
    };
  }
  if (item.cancelled) {
    return { event: state.scheduledAt ? 'cancelled' : undefined, known: { ...state, scheduledAt: null } };
  }
  const at = item.scheduledAt;
  const wait = at ? at.getTime() - now.getTime() : null;
  const due = wait != null && wait > 0 && wait <= REMINDER_MS && !sameTime(state.remindedFor, at);
  if (due) return { event: 'reminder', known: { ...state, scheduledAt: at, remindedFor: at } };
  if (sameTime(state.scheduledAt, at)) return { known: state };
  const event = !at ? 'unscheduled' as const
    : wait! <= 0 ? undefined
    : state.scheduledAt ? 'rescheduled' as const : 'scheduled' as const;
  return { event, known: { ...state, scheduledAt: at } };
}

export async function sweepFollows(
  db: DbPair, send: (notice: FollowNotice) => Promise<void>, now = new Date(),
): Promise<{ sent: number }> {
  const rows = await db.dbWrite.select().from(follows);
  const playerIds = rows.filter((row) => row.targetType === 'player').map((row) => row.target_id);
  const teamsByPlayer = await teamsOfUsers(db.dbWrite, playerIds);
  const teamFollowers = new Map<number, Set<number>>();
  const matchFollowers = new Map<string, Set<number>>();
  const add = <K>(map: Map<K, Set<number>>, key: K, userId: number) => map.set(key, (map.get(key) ?? new Set()).add(userId));
  for (const row of rows) {
    if (row.targetType === 'match') add(matchFollowers, `match:${row.target_id}`, row.user_id);
    else for (const team of row.targetType === 'team' ? [row.target_id] : teamsByPlayer.get(row.target_id) ?? []) {
      add(teamFollowers, team, row.user_id);
    }
  }
  const items = await itemsFor(
    db.dbWrite, [...teamFollowers.keys()], [...matchFollowers.keys()].map((key) => Number(key.slice(6))),
  );

  const states = await db.dbWrite.select().from(followStates);
  const byUserItem = new Map(states.map((state) => [`${state.user_id}/${state.itemKey}`, state]));
  const notices: Array<Omit<FollowNotice, 'discordId'>> = [];
  const seen = new Set<string>();

  for (const item of items) {
    const viaTeam = new Set(item.teamIds.flatMap((team) => [...(teamFollowers.get(team) ?? [])]));
    for (const userId of new Set([...viaTeam, ...(matchFollowers.get(item.key) ?? [])])) {
      const id = `${userId}/${item.key}`;
      seen.add(id);
      const current = byUserItem.get(id);
      const { event, known } = nextNotice(item, current, viaTeam.has(userId), now);
      if (!current || !sameTime(current.scheduledAt, known.scheduledAt)
        || !sameTime(current.remindedFor, known.remindedFor) || current.resultSent !== known.resultSent) {
        const values = {
          scheduledAt: known.scheduledAt, remindedFor: known.remindedFor,
          resultSent: known.resultSent, updatedAt: now,
        };
        await db.dbWrite.insert(followStates).values({ user_id: userId, itemKey: item.key, ...values })
          .onConflictDoUpdate({ target: [followStates.user_id, followStates.itemKey], set: values });
      }
      if (event) notices.push({ event, userId, item, itemKey: item.key });
    }
  }

  // Left over: the match was deleted (say so) or nobody follows it any more (forget it).
  const stale = states.filter((state) => !seen.has(`${state.user_id}/${state.itemKey}`));
  const stillThere = await existingItems(db.dbWrite, [...new Set(stale.map((state) => state.itemKey))]);
  for (const state of stale) {
    await db.dbWrite.delete(followStates).where(eq(followStates.id, state.id));
    if (!stillThere.has(state.itemKey) && !state.resultSent && state.scheduledAt && state.scheduledAt > now) {
      notices.push({ event: 'cancelled', userId: state.user_id, item: null, itemKey: state.itemKey });
    }
  }

  return { sent: await deliver(db, notices, send) };
}

async function deliver(
  db: DbPair, notices: Array<Omit<FollowNotice, 'discordId'>>, send: (notice: FollowNotice) => Promise<void>,
) {
  if (!notices.length) return 0;
  const rows = await db.dbRead.select({ id: users.id, discordId: users.discordId }).from(users)
    .where(inArray(users.id, [...new Set(notices.map((notice) => notice.userId))]));
  const discord = new Map(rows.map((row) => [row.id, row.discordId]));
  let sent = 0;
  for (const notice of notices) {
    const discordId = discord.get(notice.userId);
    if (!discordId) continue;
    try {
      await send({ ...notice, discordId });
      sent += 1;
    } catch (error) {
      console.warn(JSON.stringify({
        service: 'community', level: 'warn', message: 'follow notice failed', user_id: notice.userId,
        item: notice.itemKey, error: error instanceof Error ? error.message : String(error),
      }));
    }
  }
  return sent;
}
