import { describe, expect, it } from 'vitest';
import { isUnexpandedTemplate, resolveBanchoWorkerId } from './worker-id.js';

describe('isUnexpandedTemplate', () => {
  it('detects go-template braces', () => {
    expect(isUnexpandedTemplate('bancho-worker-{{.Task.Slot}}')).toBe(true);
    expect(isUnexpandedTemplate('plain')).toBe(false);
  });
});

describe('resolveBanchoWorkerId', () => {
  it('uses explicit env when valid', () => {
    expect(resolveBanchoWorkerId({ BANCHO_WORKER_ID: 'w1' })).toEqual({
      workerId: 'w1',
      source: 'env',
    });
  });

  it('rejects unexpanded BANCHO_WORKER_ID and falls back to HOSTNAME', () => {
    const resolved = resolveBanchoWorkerId({
      BANCHO_WORKER_ID: 'bancho-worker-{{.Task.Slot}}',
      HOSTNAME: 'bancho-worker-2',
    });
    expect(resolved).toEqual({ workerId: 'host-bancho-worker-2', source: 'hostname' });
  });

  it('uses HOSTNAME when env unset', () => {
    expect(resolveBanchoWorkerId({ HOSTNAME: 'bancho-worker-1' })).toEqual({
      workerId: 'host-bancho-worker-1',
      source: 'hostname',
    });
  });

  it('falls back to random when nothing set', () => {
    const resolved = resolveBanchoWorkerId({});
    expect(resolved.source).toBe('random');
    expect(resolved.workerId).toMatch(/^bancho-/);
  });
});
