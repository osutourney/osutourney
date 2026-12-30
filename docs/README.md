# Documentation

Platform docs for the [osutourney/osutourney](https://github.com/osutourney/osutourney)
monorepo. Product links (site, Discord, license): [root README](../README.md).

App / package how-to-run: each folder’s `README.md` (index under
[packages/README.md](../packages/README.md)).

## Architecture

- [Overview](architecture/overview.md) — API, WS, worker, bancho, web
- [Domain (V1)](architecture/domain.md) — Edition lifecycle, per-Edition Divisions, post-screening assignment
- [Screening appeals](architecture/screening-appeals.md) — player appeals with evidence files (tournament site)
- [Billing / donations](architecture/billing.md) — free core + $5/30d donor unlocks
- [Authentication](architecture/auth.md) — JWT cookies and OAuth flows
- [Inventory](architecture/inventory.md) — feature surface checklist
- [Decoupling plan](architecture/decoupling-plan.md) — what is still coupled and the phases to undo it
- [Miliastry redesign](architecture/miliastry-redesign.md) — phase 1 status and open decisions
- [Match draft](architecture/match-draft.md) · [Site pages (bbxlang)](architecture/site-pages-bbcode.md) · [bbx context](architecture/bbx-context.md) · [IRC session pool](architecture/irc-session-pool.md)
- [Audit & events](architecture/audit-events.md)
- [Operations admin](architecture/operations-admin.md)
- [Realtime](architecture/realtime.md)
- [Security baseline](operations/security.md)
- [Production](operations/production.md) · [Media / CDN](operations/media-storage.md)

## Web (Next.js)

- [i18n](web/architecture/i18n.md)
- [UI shells & design system](web/architecture/ui-shells.md)
- [Route map](web/architecture/route-map.md) · [Actions & modals](web/architecture/actions-modals.md)
- [Theme & branding](web/architecture/theme-branding.md) — palette, fonts and cascade
- [Realtime client](web/architecture/realtime.md)
- [UX / SSR feedback](web/architecture/ux-ssr-feedback.md)
- [Legal & donations UI](web/architecture/legal-billing.md)
- [Web update / deploy](web/operations/update-deploy.md)

## Development

- [Getting started](development/getting-started.md)
- [Commit messages](development/commits.md)
- [Add a feature](development/add-feature.md)

## AI instructions

Start at [AGENTS.md](../AGENTS.md) (summary, project tree, non-negotiables);
per-area detail in [docs/ai/](ai/README.md). No other agent rule files.

## Legal

- [License summary](legal/license.md) — OsuTourney Community License 1.0 (`LicenseRef-Osutourney-Community-1.0`)
- Repository [LICENSE](../LICENSE) · [NOTICE](../NOTICE) · [third-party notices](../THIRD_PARTY_NOTICES.md)

## Operations

- [Server from scratch](operations/server-from-scratch.md)
- [Release](operations/release.md) · [Update](operations/update-deploy.md) · [Rollback](operations/rollback.md)
- [Scale](operations/scale.md) · [Media / CDN](operations/media-storage.md)
- [Security baseline](operations/security.md)
- [Database](operations/database.md) · [Backup / restore](operations/backup-restore.md)
- [osu! API](operations/osu-api.md) · [Mappool pack storage](operations/mappool-pack-storage.md)
- [OAuth and web sessions](operations/oauth.md)
- [Bancho host](operations/bancho.md) · [Autoreferee package release](operations/autoreferee-release.md)
- [Referee desktop builds / GitHub Release](operations/referee-desktop.md)
- [Donaciones / Paddle](operations/paddle.md)
- [Bot commands](operations/bot-commands.md)
- [Troubleshooting](operations/troubleshooting.md)
