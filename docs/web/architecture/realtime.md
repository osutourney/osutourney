# Realtime (web)

Socket.IO client → Nest `apps/ws` (`NEXT_PUBLIC_WS_URL`).

## Provider

`RealtimeProvider` (root layout) owns one socket. Pages call `useRealtimeRoom` / `useEditionRealtime` with ref-counted room subscriptions.

Auth: cookies via `withCredentials`. Cross-subdomain needs API cookie `Domain=.osutourney.com` (not set today) or a future JWT on `createRealtimeClient({ token })`.

## Wired screens

| Screen | Room | Events filtered |
|--------|------|-----------------|
| Edition hub | `edition:{id}` | edition / player / team / division |
| Competition | `edition:{id}` | lobby / bracket / match / round |
| Lobby detail | `lobby:{id}` | all (invalidate lobby + draft) |
| Players / teams / staff / screenings / eligibility | `edition:{id}` | domain prefixes |
| Structure / divisions | `edition:{id}` | division / round / placement |
| Mappools | `edition:{id}` + `mappool:{id}` | mappool / beatmap |
| Reveals | `edition:{id}` + `reveal:{id}` | reveal |
| Team sheet editor | `team-sheet:{id}` | `team_sheet.*` + `team-sheet.updated` |
| Sheets home | `team-workspace:{id}` | workspace updates |
| Public brackets | `edition:{id}` | bracket / match / lobby / round |
| Public matches / lobbies list | `edition:{id}` | match / lobby (`site-matches`, `site-lobbies`, `site-rounds`) |
| Public match detail | `edition:{id}` | match / lobby (`site-match*`) |
| Public edition home | `edition:{id}` | match / lobby / round → `site-matches`, `site-stats`, `site-rounds`, `site-mvp` (Live now + MVP strips, score flash) |
| Public rounds | `edition:{id}` | round / mappool / beatmap |
| Public stats | `edition:{id}` | match / round / score → `site-stats*`, `site-mvp` |

## Not wired (and why)

| Area | Should add? |
|------|-------------|
| Discord setup | No — `discord.setup.apply.requested` is not published on Redis realtime |
| Portal editor | Optional — portal patches are infrequent; poll/save toast is enough |
| Audit log page | Optional — could listen to edition room for live feed |
| Availability / schedule-requests | Yes later — when those UIs need multi-user live sync |
| Ops / donations / settings | No — no edition/lobby rooms |
| `user:{id}` rooms | No producers on API yet |
| Identity / tournament / division CRUD | Often no room (no `edition_id`) — audit only |

See API `docs/architecture/realtime.md` for room derivation rules.

---

AI conventions: [AGENTS.md](../../../AGENTS.md) · [docs/ai](../../../docs/ai/README.md).
