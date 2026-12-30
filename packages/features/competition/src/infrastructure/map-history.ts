import type { Database } from '@osutourney/database';
import { bracketNodes, matches, matchScores } from '@osutourney/database/competition';
import { eq, sql } from 'drizzle-orm';

/** A draft that banned or picked it, or a score on it: part of the history of a match. */
export async function wasMapPlayed(db: Pick<Database, 'select'>, beatmapId: number): Promise<boolean> {
  const [score] = await db.select({ id: matchScores.match_id }).from(matchScores)
    .where(eq(matchScores.beatmap_id, beatmapId)).limit(1);
  if (score) return true;
  const named = sql`'$.**.beatmap_id ? (@ == $id || @ == $text)'::jsonpath`;
  const vars = sql`jsonb_build_object('id', ${beatmapId}::bigint, 'text', ${String(beatmapId)}::text)`;
  const [drafted] = await db.select({ id: matches.id }).from(matches)
    .where(sql`jsonb_path_exists(${matches.result}, ${named}, ${vars})`).limit(1);
  if (drafted) return true;
  const [series] = await db.select({ id: bracketNodes.id }).from(bracketNodes)
    .where(sql`jsonb_path_exists(${bracketNodes.state}, ${named}, ${vars})`).limit(1);
  return series != null;
}
