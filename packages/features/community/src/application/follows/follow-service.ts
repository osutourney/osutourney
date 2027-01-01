/** Following a team, a player or a match. */
import type { CommunitySources } from '../../domain/sources.js';
import type { CommunityStore, FollowStore } from '../../stores.js';
import type { FollowTarget } from '@osutourney/contracts/community';
import { DomainError } from '@osutourney/domain-kit';
import { eventItems, itemsFor } from './follow-items.js';

export class FollowService {
  private readonly store: FollowStore;

  constructor(
    private readonly stores: Pick<CommunityStore, 'follows' | 'events'>, private readonly sources: CommunitySources,
  ) {
    this.store = stores.follows;
  }

  list(userId: number): Promise<FollowTarget[]> {
    return this.store.targetsOf(userId);
  }

  private async teamsFollowedThrough(target: FollowTarget): Promise<number[]> {
    if (target.type === 'team') return [target.id];
    if (target.type !== 'player') return [];
    return (await this.sources.teamsOfUsers([target.id])).get(target.id) ?? [];
  }

  /** What is already set or played is noted as known: a new follower is only told what changes. */
  async follow(userId: number, target: FollowTarget) {
    await this.assertExists(target);
    if (!await this.store.addFollow(userId, target)) return target;
    if (target.type === 'event') {
      for (const item of await eventItems(this.sources, await this.stores.events.byIds([target.id]))) {
        const started = item.finished || item.scheduledAt! <= new Date();
        await this.store.saveState(userId, item.key, { scheduledAt: item.scheduledAt, resultSent: started });
      }
      return target;
    }
    const teamIds = await this.teamsFollowedThrough(target);
    for (const item of await itemsFor(this.sources, teamIds, target.type === 'match' ? [target.id] : [])) {
      await this.store.saveState(userId, item.key, { scheduledAt: item.scheduledAt, resultSent: item.finished });
    }
    return target;
  }

  async unfollow(userId: number, target: FollowTarget) {
    await this.store.removeFollow(userId, target);
    return target;
  }

  private async assertExists(target: FollowTarget) {
    if (target.type === 'player') {
      const [user] = await this.sources.people([target.id]);
      if (!user) throw DomainError.notFound('Player not found');
      return;
    }
    if (target.type === 'event') {
      const [event] = await this.stores.events.byIds([target.id]);
      const shown = event && (await eventItems(this.sources, [event])).length > 0;
      if (!shown) throw DomainError.notFound('Event not found');
      return;
    }
    const editionId = target.type === 'team'
      ? await this.sources.teamEdition(target.id) : await this.sources.matchEdition(target.id);
    const edition = editionId == null ? undefined : await this.sources.edition(editionId);
    if (!edition || edition.status === 'draft') {
      throw DomainError.notFound(`${target.type === 'team' ? 'Team' : 'Match'} not found`);
    }
  }
}
