/** Which images are still in use is a question for the database. Opt in with TEST_DATABASE_URL. */
import { createDb } from '@osutourney/database';
import { sitePages } from '@osutourney/database/edition';
import { tournaments } from '@osutourney/database/tournament';
import { sql } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import { ownedImageKey, releaseImages } from '@osutourney/media';
import { IMAGE_COLUMNS } from './media-sources.js';

const url = process.env.TEST_DATABASE_URL;
const uuid = (digit: string) => `${digit.repeat(8)}-${digit.repeat(4)}-${digit.repeat(4)}-${digit.repeat(4)}-${digit.repeat(12)}`;
const file = (digit: string) => `tournament/banner/${uuid(digit)}.webp`;
const store = () => ({ publicUrl: (path: string) => `/cdn/${path}`, delete: vi.fn(async () => {}) });

describe('images this store served', () => {
  it('never takes a foreign URL or another kind of file for its own', () => {
    expect(ownedImageKey(`/cdn/${file('a')}`, store())).toBe(file('a'));
    expect(ownedImageKey(`https://elsewhere.test/${file('a')}`, store())).toBeNull();
    expect(ownedImageKey(`/cdn/replays/1/${uuid('a')}.osr`, store())).toBeNull();
    expect(ownedImageKey(null, store())).toBeNull();
  });
});

describe.skipIf(!url)('releasing replaced images (real Postgres)', () => {
  it('keeps a file any page still mentions and deletes the rest', async () => {
    if (!/_test(\?|$)/.test(url!)) throw new Error('TEST_DATABASE_URL must point to a *_test database');
    const db = createDb(`${url!}?client_min_messages=warning`);
    await db.execute(sql`truncate tournaments restart identity cascade`);
    const [tournament] = await db.insert(tournaments)
      .values({ main_guild_id: '1', name: 'Cup', shortName: 'CUP', settings: { banner: `/cdn/${file('b')}` } }).returning();
    // Copied into a page, with another host.
    await db.insert(sitePages).values({
      tournament_id: tournament!.id, slug: 'info', title: 'Info', bbcode: `[img]https://site.test/u/${file('c')}[/img]`,
    });
    const storage = store();
    await releaseImages(db, storage, IMAGE_COLUMNS, [`/cdn/${file('a')}`, `/cdn/${file('b')}`, `/cdn/${file('c')}`, 'https://x.test/a.png']);
    expect(storage.delete.mock.calls).toEqual([[file('a')]]);
  });
});
