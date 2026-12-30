# 06 — Licenses

Canonical detail: [docs/architecture/billing.md](../architecture/billing.md)
and [docs/operations/paddle.md](../operations/paddle.md).

- Licenses belong to a **tournament**, not to a Discord server. There are no subscriptions.
- **Free:** every tournament opens **2 new editions per calendar year** (UTC) with the whole
  automation: auto-schedule, map packs, Discord setup, portal, Autoreferee with **2** lobbies.
- **Edition credits** (one-time, never expire): 1 = US$6, 3 = US$15, 10 = US$40. A licensed
  edition gets **4** lobbies and custom mappool covers. Prices and limits are constants in
  `@osutourney/contracts` (`licensing.ts`).
- An edition takes its license when it **leaves draft** (free slot first, then a credit);
  drafts are free. Deleting an edition does not give the slot back.
- Gate on the server: `BillingService.openEdition` / `isLicensed` / `lobbyLimit`. Never trust
  client flags, and never gate a basic tournament feature.
- This repository's license is independent of edition licenses: commercial use of the
  software still requires written authorization under
  [09 — Legal](./09-legal.md).

## Donation perks

Operators define them in `/ops/perks` (`license_perks`) and switch each one on or off; new ones
start off. Audience is every tournament or only the supporter tournaments (`license_supporters`,
marked by hand until there is a donation channel).

| Kind | Effect |
| --- | --- |
| `free_editions` | Adds free editions per year |
| `extra_lobbies` | Adds simultaneous autorefereed lobbies, capped by the installation |
| `pack_discount` | Sends its Paddle `discount_id` with the checkout; the largest wins |
| `bonus_credits` | Adds credits to a purchase, fixed when the checkout starts |
| `premium_features` | Free editions get licensed features |
| `custom` | Text shown to the host; no automatic effect |

A new automatic effect needs code (`billing/src/domain/perks.ts`).
