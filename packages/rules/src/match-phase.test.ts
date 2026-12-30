import { describe, expect, it } from 'vitest';
import { matchPhase } from './match-phase.js';

const now = new Date('2030-01-10T12:00:00Z');
const at = (hours: number) => new Date(now.getTime() + hours * 3_600_000).toISOString();
const phase = (status: string, hours: number | null, hasTeams = true) =>
  matchPhase({ status, scheduledAt: hours === null ? null : at(hours), hasTeams, now });

describe('matchPhase', () => {
  it('trusts a status that says what happened', () => {
    expect([phase('in_progress', -1), phase('forfeit', 5), phase('canceled', 5), phase('lobby_open', 90)]).toEqual(
      ['live', 'finished', 'cancelled', 'soon'],
    );
  });
  it('reads a scheduled match by its time', () => {
    expect([phase('scheduled', 2), phase('scheduled', 48), phase('scheduled', -2)]).toEqual(['soon', 'upcoming', 'overdue']);
  });
  it('is pending without a time, without both sides or postponed', () => {
    expect([phase('scheduled', null), phase('scheduled', 2, false), phase('postponed', 2)]).toEqual(['pending', 'pending', 'pending']);
  });
});
