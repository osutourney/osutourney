import { QUEUE_NAMES } from '@osutourney/contracts';
import { describe, expect, it } from 'vitest';
import { consumersOf } from './roles.js';

const queuesOf = (role: Parameters<typeof consumersOf>[0]) => consumersOf(role).flatMap((row) => row.queues);

describe('worker roles', () => {
  it('splits the queues between the services, each in exactly one', () => {
    const split = [...queuesOf('jobs'), ...queuesOf('discord'), ...queuesOf('ratings')];
    expect(new Set(split).size).toBe(split.length);
    expect([...split].sort()).toEqual([...queuesOf('all')].sort());
  });

  it('leaves Discord and the heavy queues out of the jobs service', () => {
    expect(queuesOf('jobs')).not.toContain(QUEUE_NAMES.outboxEffects);
    expect(queuesOf('jobs')).not.toContain(QUEUE_NAMES.mappoolGeneratePack);
  });
});
