import { describe, expect, it } from 'vitest';
import { STATUS_LABELS, statusToneFor, type StatusKind } from './status-tone';

describe('statusToneFor', () => {
  it('gives every labelled status a colour, leaving neutral to what is over', () => {
    for (const [kind, statuses] of Object.entries(STATUS_LABELS)) {
      for (const status of statuses) {
        if (status === 'completed' || status === 'finalized' || status === 'refunded') continue;
        expect(statusToneFor(kind as StatusKind, status), `${kind}.${status}`).not.toBe('neutral');
      }
    }
  });

  it('reads aliases as their canonical status', () => {
    expect(statusToneFor('match', 'in_progress')).toBe('success');
    expect(statusToneFor('division', 'running')).toBe('success');
    expect(statusToneFor('match', 'canceled')).toBe('danger');
  });

  it('keeps unknown statuses neutral', () => {
    expect(statusToneFor('team', 'whatever')).toBe('neutral');
  });
});
