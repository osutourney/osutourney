# Billing (licenses)

Licenses belong to a tournament. Everything needed to run one is free; paid **edition credits**
add more editions per year, more simultaneous lobbies and custom looks.

| | Free edition | Licensed edition |
| --- | --- | --- |
| How many | 2 new per tournament per calendar year (UTC) | one per credit |
| Autoreferee lobbies at once | 2 | 4 (both within `BANCHO_MAX_CONCURRENT_LOBBIES`) |
| Custom mappool covers | no | yes |
| Auto-schedule, map packs, Discord setup, portal | yes | yes |

Credit packs are one-time payments that never expire: 1 = US$6, 3 = US$15, 10 = US$40.

## Data

- `license_credits`: ledger of a tournament; the balance is the sum of `delta`
  (`purchase`, `grant`, `migration`, `edition`). One payment grants once
  (`billing_action_id` is unique).
- `edition_licenses`: one row per opened edition (`free`, `full`, `legacy`) with the year it
  counts for. The row stays when the edition is deleted.
- `billing_actions`: purchases and Paddle events.
- `entitlements`: guild donations of before. Nothing writes it; a later migration drops it.

## Rules

- `updateEdition` calls the license opener when an edition leaves `draft` (not to `archived`).
  Without a free slot or a credit it fails with `LICENSE_REQUIRED`. Slots and credits of a
  tournament are decided under an advisory lock.
- Editions are created as drafts, also from the Discord bot.
- A credit can be applied to an open edition (`POST /dashboard/editions/:id/license`), which
  frees its free slot.

## API

| Route | Who |
| --- | --- |
| `GET /dashboard/tournaments/:id/license` | staff |
| `POST /dashboard/tournaments/:id/license/checkout` | manages the tournament |
| `POST /dashboard/editions/:id/license` | manages the edition |
| `POST /dashboard/billing/ops/grant` | platform billing / owner / operations |
| `GET /ops/licenses` | platform members |
| `POST /webhooks/paddle` | Paddle |

## Before licenses

Migration `0037` kept running editions working: editions past draft got a `legacy` row (no
free slot used), the unfinished ones of a donating server got `full`, and the donated time
left became credits (one per started 30 days; three when the donation had no end).

See [Paddle](../operations/paddle.md).
