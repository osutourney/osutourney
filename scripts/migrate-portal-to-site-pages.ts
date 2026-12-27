/**
 * One-shot data migration: block-based portal -> BBCode `site_pages` + reduced theme.
 *
 *  - Custom pages of `editions.portal` / `tournaments.settings.portal` become `site_pages`
 *    rows (lossy: only content blocks survive; system pages are static views now).
 *  - The saved theme (`portal.theme`, plus `settings.theme`) is cut down to colors + images
 *    and written to `settings.theme` (existing non-empty `settings.theme` values win).
 *  - The old portal JSON is NOT cleared here: it is written to a backup file first, and the
 *    column is dropped by a later migration once readers no longer use it.
 *  - Idempotent: pages whose slug already exists in the scope are skipped.
 *
 * Prerequisites:
 *   pnpm --filter @osutourney/database build && pnpm --filter @osutourney/edition build
 *
 * Usage:
 *   DATABASE_URL=postgres://... bun scripts/migrate-portal-to-site-pages.ts [--dry-run] [--backup=path.json]
 */
import { writeFileSync } from 'node:fs'
import { eq } from 'drizzle-orm'
import { createDb, editions, tournaments } from '../packages/database/dist/index.js'
import {
  DrizzleSitePageRepository,
  portalToSitePages,
  slimSiteTheme,
} from '../packages/features/edition/dist/index.js'

const dryRun = process.argv.includes('--dry-run')
const backupArg = process.argv.find((arg) => arg.startsWith('--backup='))
const backupPath = backupArg?.slice('--backup='.length) ?? `portal-backup-${Date.now()}.json`
const url = process.env.DATABASE_URL
if (!url) {
  console.error('DATABASE_URL is required')
  process.exit(1)
}

const asObject = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
const isEmpty = (value: unknown) => Object.keys(asObject(value)).length === 0

async function main() {
  const db = createDb(url!)
  const repo = new DrizzleSitePageRepository(db, db)
  const backup: Array<{ scope: string; id: number; portal: unknown; theme: unknown }> = []
  const totals = { pagesCreated: 0, pagesExisting: 0, skippedSystem: 0, skippedEmpty: 0, themes: 0 }

  async function importPages(scope: { tournamentId: number; editionId: number | null }, portal: unknown) {
    const converted = portalToSitePages(portal)
    totals.skippedSystem += converted.skippedSystem
    totals.skippedEmpty += converted.skippedEmpty
    for (const page of converted.pages) {
      if (await repo.findBySlug(scope, page.slug)) {
        totals.pagesExisting += 1
        continue
      }
      totals.pagesCreated += 1
      if (dryRun) continue
      const position = (await repo.list(scope)).length
      await repo.insert(scope, page, position)
    }
  }

  const editionRows = await db.select({
    id: editions.id, tournament_id: editions.tournament_id, portal: editions.portal, settings: editions.settings,
  }).from(editions)
  for (const row of editionRows) {
    const portal = asObject(row.portal)
    const settings = asObject(row.settings)
    backup.push({ scope: 'edition', id: row.id, portal, theme: settings.theme })
    await importPages({ tournamentId: row.tournament_id, editionId: row.id }, portal)
    const slim = slimSiteTheme({ ...asObject(portal.theme), ...asObject(settings.theme) })
    if (!isEmpty(slim) && JSON.stringify(slim) !== JSON.stringify(settings.theme ?? null)) {
      totals.themes += 1
      if (!dryRun) {
        await db.update(editions).set({ settings: { ...settings, theme: slim } }).where(eq(editions.id, row.id))
      }
    }
  }

  const tournamentRows = await db.select({ id: tournaments.id, settings: tournaments.settings }).from(tournaments)
  for (const row of tournamentRows) {
    const settings = asObject(row.settings)
    const portal = asObject(settings.portal)
    backup.push({ scope: 'tournament', id: row.id, portal, theme: settings.theme })
    await importPages({ tournamentId: row.id, editionId: null }, portal)
    const slim = slimSiteTheme({ ...asObject(portal.theme), ...asObject(settings.theme) })
    if (!isEmpty(slim) && JSON.stringify(slim) !== JSON.stringify(settings.theme ?? null)) {
      totals.themes += 1
      if (!dryRun) {
        await db.update(tournaments).set({ settings: { ...settings, theme: slim } }).where(eq(tournaments.id, row.id))
      }
    }
  }

  writeFileSync(backupPath, JSON.stringify(backup, null, 2))
  console.log(`${dryRun ? '[dry-run] ' : ''}editions=${editionRows.length} tournaments=${tournamentRows.length}`, totals)
  console.log(`Backup of the old portal/theme JSON: ${backupPath}`)
  process.exit(0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
