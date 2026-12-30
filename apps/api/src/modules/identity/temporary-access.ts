/**
 * TEMPORARY: signs in as one account to check a release in production. Remove this file and
 * `POST /auth/temporary-access` right after; it stops working by itself at `EXPIRES_AT`.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Database } from '@osutourney/database';
import { findUser } from '@osutourney/identity';

const SECRET_SHA256 = '2914ce375085d476c3dbd2abb8feff78a904be7925b7f3412d15a7d1a7f2ae48';
const EXPIRES_AT = Date.parse('2026-12-31T08:00:00Z');
const USERNAME = 'lehenna';

export async function temporaryAccessUser(db: Database, secret: unknown, now = Date.now()) {
  if (now >= EXPIRES_AT || typeof secret !== 'string') return null;
  const given = createHash('sha256').update(secret).digest();
  if (!timingSafeEqual(given, Buffer.from(SECRET_SHA256, 'hex'))) return null;
  return await findUser(db, 'username', USERNAME) ?? await findUser(db, 'osuUsername', USERNAME) ?? null;
}
