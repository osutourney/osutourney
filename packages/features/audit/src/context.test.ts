import { describe, expect, it } from 'vitest';
import { auditActorId, auditEditionId, runWithAuditContext } from './context.js';

describe('auditEditionId', () => {
  it('reads the edition named by the entry', () => {
    expect(auditEditionId({ entityType: 'match', metadata: { edition_id: 3 }, after: { edition_id: 4 } })).toBe(3);
    expect(auditEditionId({ entityType: 'match', after: { edition_id: 4 } })).toBe(4);
    expect(auditEditionId({ entityType: 'match', before: { edition_id: '5' } })).toBe(5);
  });

  it('is the entity itself for edition entries', () => {
    expect(auditEditionId({ entityType: 'edition', entityId: '7', after: { status: 'active' } })).toBe(7);
  });

  it('falls back to the edition of the request, never over the entry', () => {
    runWithAuditContext({ editionId: () => 9 }, () => {
      expect(auditEditionId({ entityType: 'site_page', entityId: '1' })).toBe(9);
      expect(auditEditionId({ entityType: 'match', after: { edition_id: 4 } })).toBe(4);
    });
    expect(auditEditionId({ entityType: 'site_page', entityId: '1' })).toBeNull();
  });
});

describe('auditActorId', () => {
  it('uses the signed-in user when the use case names nobody', async () => {
    const request: { userId?: string } = {};
    await runWithAuditContext({ actorId: () => request.userId }, async () => {
      await Promise.resolve();
      request.userId = '12';
      expect(auditActorId(undefined)).toBe('12');
      expect(auditActorId(3)).toBe(3);
    });
    expect(auditActorId(undefined)).toBeNull();
  });
});
