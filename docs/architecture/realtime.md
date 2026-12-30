# Realtime domain events

Mutations write their audit or domain-event record before publishing a JSON envelope to Redis channel `ot:realtime`:

```json
{ "room": "edition:<id>", "event": "team.update", "data": { "entity_type": "team", "entity_id": "12" } }
```

`data` only says which entity changed, never its row: guests can join edition rooms and rows hold staff notes, appeals or unrevealed maps. Clients refetch through the API, which checks access. The one exception is `screening.auto_approve.*`, which also carries the counters of the job.

Who may join (`apps/ws/src/room-access.ts`):

| Room | Who |
| --- | --- |
| `edition`, `lobby`, `match`, `bracket-node`, `round`, `mappool` | anyone, guests included: the public site shows them live |
| `team`, `team-sheet`, `team-workspace` | the team's members, the staff of its edition and the admins of the host server; only these list who is viewing |
| `user` | that user |

API keys only follow editions.

The session cookie belongs to the API host, so it never reaches `ws`. The web asks `POST /auth/ws-ticket` for a ticket (60 s, not accepted by the API) on every connection and sends it in the socket's `auth.token`; signed out, it connects as a visitor. The desktop app sends its access token.

`apps/ws` is the only Socket.io process. Each instance subscribes to `ot:realtime`, validates the envelope, and emits the event to the named Socket.io room. The Socket.io Redis adapter continues to fan broadcasts across WS replicas.

Rooms are derived from `metadata.room`, `metadata.edition_id`, payload `edition_id` / `lobby_id`, or supported aggregate IDs. Producers should include `edition_id` metadata whenever the affected entity belongs to an edition.

When the primary room is not `edition:{id}` but the edition is known (metadata, payload or the staff request being served), publishers also fan out a copy to `edition:{id}` so public portal live collections (invalidate+refetch) stay fresh.

Public site viewers may join **edition rooms only** as anonymous/read-only guests (no presence). Lobby/match/staff rooms still require a signed JWT. Presence shows the account's name and avatar as stored; what the client sends is ignored.

Redis publication is a post-persistence notification. A temporary Redis failure is logged and does not roll back the successful database mutation; durable consumers must use the `domain_events` table rather than this channel. A write waits at most one second per command for Redis, and does not wait at all while the connection is known to be down.
# Realtime (Socket.io)

Process: `apps/ws` (separate from API).

## Rooms

- `edition:{edition_id}`
- `lobby:{lobby_id}`
- `team:{team_id}`
- `user:{user_id}`

## Events (examples)

- `edition.status_changed`
- `lobby.updated` / `lobby.scores_locked` / `lobby.scores_imported`
- `bracket.node_advanced`
- `team_sheet.updated`
- `invite.created` / `invite.accepted`

Multi-instance: Redis adapter. Sticky sessions at LB when required.
