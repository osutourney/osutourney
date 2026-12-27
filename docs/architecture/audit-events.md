# Audit & domain events

## AuditLog

Persisted who/what/when for dashboard activity and ops.

- `actorKind`: staff | player | system
- `action`, `resourceType`, `resource_id`
- Optional `tournament_id`, `edition_id`
- `before` / `after` JSON snapshots
- `request_id`, `ip`, `userAgent`

The API opens an audit context per request (`runWithAuditContext`, `packages/features/audit`).
`recordAudit` and `emitDomainEvent` take the actor and the edition from it when the caller does
not pass them: the staff guard sets the edition it resolved. The edition page reads the edition
of an entry from its metadata, its snapshots or the resource itself, so older rows are listed too.

## DomainEvent

Business events for observers (WS, notify, jobs):

- Examples: `edition.status_changed`, `division.started`, `division.winner_confirmed`, `assignment.updated`, `lobby.scores_imported`
- Payload JSON; aggregate type + id

## JobRun

Worker execution history: job name, status, started/finished, error, region, correlation id.

## Rule

Mutating use cases must record audit and/or emit events. Side effects go through observers — not controllers.
