import type { PoolerView } from '../domain/poolers.js';

/** What mappool asks the modules that own people and editions. */
export type MappoolDirectory = {
  profiles(userIds: number[]): Promise<PoolerView[]>;
  editionGamemodes(editionIds: number[]): Promise<Map<number, string>>;
  staffMember(editionId: number, userId: number): Promise<{ active: boolean; roles: unknown } | undefined>;
};
