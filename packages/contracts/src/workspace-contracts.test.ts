import { describe, expect, it } from 'vitest';
import {
  presenceSnapshotSchema,
  wsRoomSubscriptionSchema,
} from './index.js';
import {
  importTeamSheetScoresSchema,
  patchTeamSheetFieldSchema,
  patchTeamWorkspaceSchema,
  updateTeamIconSchema,
} from './features.js';

describe('team workspace and sheet contracts', () => {
  it('accepts dedicated scores patches', () => {
    expect(patchTeamSheetFieldSchema.parse({ field: 'scores', value: [] }).field).toBe('scores');
  });

  it('requires at least one workspace field', () => {
    expect(() => patchTeamWorkspaceSchema.parse({})).toThrow();
    expect(patchTeamWorkspaceSchema.parse({ settings: { appearance: {} } })).toMatchObject({
      settings: { appearance: {} },
    });
  });

  it('accepts relative media urls and rejects javascript urls', () => {
    expect(updateTeamIconSchema.parse({ iconUrl: '/uploads/team/icon/a.webp' }).iconUrl)
      .toBe('/uploads/team/icon/a.webp');
    expect(() => updateTeamIconSchema.parse({ iconUrl: 'javascript:alert(1)' })).toThrow();
  });

  it('accepts match ids, raw events and normalized games for import', () => {
    expect(importTeamSheetScoresSchema.parse({ osuMatchId: '123' }).replace).toBe(false);
    expect(importTeamSheetScoresSchema.parse({ match: { id: 1 }, events: [] })).toMatchObject({
      match: { id: 1 },
    });
    expect(importTeamSheetScoresSchema.parse({
      match: { id: 1 },
      games: [{ id: 1, scores: [] }],
    })).toMatchObject({ games: [{ id: 1, scores: [] }] });
    expect(() => importTeamSheetScoresSchema.parse({})).toThrow();
  });

  it('validates presence snapshots emitted by team rooms', () => {
    const snapshot = presenceSnapshotSchema.parse({
      room: 'team-sheet:12',
      users: [{ userId: '7', name: 'Player', avatarUrl: null }],
    });
    expect(snapshot.users[0]?.userId).toBe('7');
  });

  it('accepts cosmetic presence on room subscriptions', () => {
    const subscription = wsRoomSubscriptionSchema.parse({
      room: 'team-sheet:12',
      presence: { name: 'Player', avatarUrl: '/uploads/avatar/a.webp' },
    });
    expect(subscription.presence?.name).toBe('Player');
    expect(() => wsRoomSubscriptionSchema.parse({ presence: { name: 'Player' } })).toThrow();
  });
});
