/**
 * One-shot: refresh system portal page layouts for all editions and tournament hubs.
 *
 * Keeps theme, components, custom pages, and per-system title/slug/published/order.
 * Replaces system page **blocks** with current defaults.
 *
 * Prerequisites:
 *   pnpm --filter @osutourney/edition build
 *   pnpm --filter @osutourney/database build
 *
 * Usage:
 *   DATABASE_URL=postgres://... bun scripts/reseed-portal-defaults.ts [--dry-run]
 */
import { eq } from 'drizzle-orm'
import { createDb, editions, tournaments } from '../packages/database/dist/index.js'
import {
  reseedEditionPortalSystemPages,
  reseedTournamentPortalSystemPages,
} from '../packages/features/edition/dist/index.js'

const dryRun = process.argv.includes('--dry-run')
const url = process.env.DATABASE_URL
if (!url) {
  console.error('DATABASE_URL is required')
  process.exit(1)
}

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

async function main() {
  const db = createDb(url)

  const editionRows = await db.select({ id: editions.id, portal: editions.portal }).from(editions)
  let editionUpdated = 0
  for (const row of editionRows) {
    const next = reseedEditionPortalSystemPages(row.portal)
    if (dryRun) {
      console.log(`[dry-run] edition ${row.id}: ${next.pages.length} pages`)
      editionUpdated += 1
      continue
    }
    await db
      .update(editions)
      .set({ portal: next, updatedAt: new Date() })
      .where(eq(editions.id, row.id))
    editionUpdated += 1
  }

  const tournamentRows = await db
    .select({ id: tournaments.id, settings: tournaments.settings })
    .from(tournaments)
  let tournamentUpdated = 0
  for (const row of tournamentRows) {
    const settings = asObject(row.settings)
    const nextPortal = reseedTournamentPortalSystemPages(settings.portal)
    const nextSettings = { ...settings, portal: nextPortal }
    if (dryRun) {
      console.log(`[dry-run] tournament ${row.id}: hub home reseeded`)
      tournamentUpdated += 1
      continue
    }
    await db
      .update(tournaments)
      .set({ settings: nextSettings, updatedAt: new Date() })
      .where(eq(tournaments.id, row.id))
    tournamentUpdated += 1
  }

  console.log(
    `${dryRun ? 'Dry-run' : 'Updated'}: ${editionUpdated} editions, ${tournamentUpdated} tournaments`,
  )
  process.exit(0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
