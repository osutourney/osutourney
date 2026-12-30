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
