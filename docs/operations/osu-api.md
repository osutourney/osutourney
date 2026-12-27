# osu! API (match fetch)

Staff import-scores can resolve `{ osuMatchId }` by calling osu! API v2 when app credentials are set:

- `OSU_CLIENT_ID`
- `OSU_CLIENT_SECRET`

The competition package uses **client_credentials** (`scope=public`) — not the user’s linked `identify` OAuth tokens.

## Behavior

| Credentials | Match-id-only import |
| --- | --- |
| Set | `GET /api/v2/matches/{id}` → map events/games → scores |
| Missing | Explicit `linkOnly` or auto link-only (lobby external id only) |

Wired in:

- API `POST …/import-osu-scores` (sync)
- Worker `competition.import-osu-scores` (Discord enqueue)

Bancho IRC invite remains a separate optional port (still stubbed).

---

AI conventions: [AGENTS.md](../../AGENTS.md) · [docs/ai](../../docs/ai/README.md).
