/** Who may sit in which room. The gateway only translates sockets to this. */
export type RoomSubject<Key> =
  | { kind: 'api-key'; key: Key }
  | { kind: 'guest' }
  | { kind: 'user' }
  | { kind: 'unknown' };

export type RoomAccess<Key> = {
  /** Whether the guild of the key hosts the edition and the key covers its tournament. */
  apiKeyMayJoinEdition(key: Key, editionId: number): Promise<boolean>;
};

const isEditionRoom = (room: string) => /^edition:\d+$/i.test(room);

export async function mayJoin<Key>(access: RoomAccess<Key>, subject: RoomSubject<Key>, room: string): Promise<boolean> {
  if (subject.kind === 'user') return true;
  // Keys and guests only follow editions (portal live invalidate and refetch).
  if (subject.kind === 'unknown' || !isEditionRoom(room)) return false;
  if (subject.kind === 'guest') return true;
  return access.apiKeyMayJoinEdition(subject.key, Number(room.split(':')[1]));
}

export function mayLeave<Key>(subject: RoomSubject<Key>, room: string): boolean {
  if (subject.kind === 'user') return true;
  return subject.kind !== 'unknown' && isEditionRoom(room);
}
