/** Who may sit in which room. The gateway only translates sockets to this. */
export type RoomSubject<Key> =
  | { kind: 'api-key'; key: Key }
  | { kind: 'guest' }
  | { kind: 'user'; userId: number }
  | { kind: 'unknown' };

/** What a team room is about: the id in its name is of this. */
export type TeamRoomKind = 'team' | 'sheet' | 'workspace';

export type RoomAccess<Key> = {
  /** Whether the guild of the key hosts the edition and the key covers its tournament. */
  apiKeyMayJoinEdition(key: Key, editionId: number): Promise<boolean>;
  /** Members of the team, and the staff of its edition. */
  userMayFollowTeam(userId: number, kind: TeamRoomKind, id: number): Promise<boolean>;
};

/** What the public site shows live. Their events only say which entity changed. */
const PUBLIC_ROOM = /^(edition|lobby|bracket-node|match|round|mappool):\d+$/i;
const TEAM_ROOM = /^(team|team-sheet|team-workspace):(\d+)$/i;
const USER_ROOM = /^user:(\d+)$/i;
const EDITION_ROOM = /^edition:(\d+)$/i;

const TEAM_ROOM_KIND: Record<string, TeamRoomKind> = {
  team: 'team', 'team-sheet': 'sheet', 'team-workspace': 'workspace',
};

/** Only team rooms list who is looking: everyone in them belongs to the team or runs it. */
export const showsViewers = (room: string) => TEAM_ROOM.test(room);

export async function mayJoin<Key>(access: RoomAccess<Key>, subject: RoomSubject<Key>, room: string): Promise<boolean> {
  if (subject.kind === 'unknown') return false;
  // Keys only follow editions (portal live invalidate and refetch).
  if (subject.kind === 'api-key') {
    const edition = EDITION_ROOM.exec(room);
    return edition ? access.apiKeyMayJoinEdition(subject.key, Number(edition[1])) : false;
  }
  if (PUBLIC_ROOM.test(room)) return true;
  if (subject.kind === 'guest') return false;
  const own = USER_ROOM.exec(room);
  if (own) return Number(own[1]) === subject.userId;
  const team = TEAM_ROOM.exec(room);
  return team
    ? access.userMayFollowTeam(subject.userId, TEAM_ROOM_KIND[team[1]!.toLowerCase()]!, Number(team[2]))
    : false;
}

/** Leaving only changes what the socket itself receives. */
export function mayLeave<Key>(subject: RoomSubject<Key>): boolean {
  return subject.kind !== 'unknown';
}
