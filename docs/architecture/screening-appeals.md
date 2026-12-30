# Screening appeals

A screened player whose screening was rejected can appeal, with evidence files,
from the **tournament site** (there is no Discord command for appeals). Staff
answer in the same thread.

## Flow

1. Staff reject a screening (`POST dashboard/screenings/:id/finalize`). The
   `appealable` flag controls whether the player may appeal. **Non-appealable mode:**
   rejecting with `appealable = false` makes the decision final for the player (the dashboard
   offers *Reject (player can appeal)* and *Reject (no appeal)* in the row menu and a checkbox in
   the inspect sheet; omitting the flag stores `false`).
2. The player files the appeal at
   `/tournaments/:tournament_id/editions/:edition_id/screening`
   (`GET user/editions/:editionId/screening`, then
   `POST user/editions/:editionId/screening/appeals`, multipart `message` + `files`).
3. Staff review in the dashboard Screenings sheet
   (`POST dashboard/screenings/:id/appeals/review`, capability `manageScreenings`):
   reply, accept or deny. Hosts and co-hosts (`manageAll`) and screeners hold the
   capability; regional hosts hold it too, limited to their scope.
4. **Accepting** an appeal approves the screening (`status = approved`, reviewer and
   time recorded) and sets the player to `accepted`, so they can play. **Denying**
   keeps the rejection. A decision can only be taken while the appeal is `pending`.

## Rules

| Rule | Value |
|------|-------|
| Files per message | 3 |
| Size per file | 10 MB |
| Messages per thread | 30 |
| Message length | 4000 characters |
| Extensions | png, jpg, jpeg, webp, gif, pdf, mp4, webm, txt, osr |

Constants and validation live in `packages/contracts/src/screening-appeal.ts`
(`checkAppealFile`, `canFileAppeal`).

## Storage and safety

- Messages are appended atomically to `screenings.appeal_messages` (jsonb, SQL
  `appeal_messages || $json`); no migration. Each message holds author, role,
  channel (`web` / `dashboard`), text and attachments.
- Files go to the BlobStore at `appeals/{screeningId}/{uuid}{ext}` through
  `MediaService.saveAppealAttachment`. URLs are unguessable but public.
- Mutations write AuditLog entries `screening.appeal.submit`,
  `screening.appeal.decide` (with `playerApproved`) and `screening.appeal.reply`.
- Domain failures are `RosterError` (`NOT_FOUND`, `INVALID_STATE`, `FILE_INVALID`),
  mapped to HTTP by `withAppealErrors`.

Code: `packages/features/roster/src/application/screening-appeals.ts`
(`ScreeningAppealService`), `apps/api/src/modules/roster/screening-appeals.module.ts`,
`apps/web/src/features/screening/`.

## Edition start guard

An edition cannot leave `assignment` for `active` while any screening appeal is
still `pending`. `updateEditionStatus` (`packages/features/edition`) and the
division-assignment finalize use case (`packages/features/tournament`) throw
`PendingAppealsError` (`@osutourney/domain-kit`) with the pending count; the API
maps it to an HTTP error (`apps/api/src/modules/edition/start-http-errors.ts`) and the
dashboard (`edition-status-select`, divisions page) blocks the start and shows the pending count.

## Appeal window

Appeals can only be filed and **decided** (accept/deny) while the edition status is `draft`,
`registration`, `screening` or `assignment` (`appealsOpenForEdition`, `APPEAL_OPEN_EDITION_STATUSES`
in `packages/contracts/src/screening-appeal.ts`). From `active` on, `submitAsPlayer` and
`review` with a decision fail with `INVALID_STATE`; staff can still reply in the thread.
`PlayerScreeningView.appealsOpen` / `canAppeal` drive the player page and the dashboard disables
the accept/deny buttons with a notice.
