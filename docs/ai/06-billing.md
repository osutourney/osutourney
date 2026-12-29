# 06 — Donations & donor unlocks

Canonical detail: [docs/architecture/billing.md](../architecture/billing.md)
and [docs/operations/paddle.md](../operations/paddle.md).

- **Core tournament features stay free** for every guild (lifecycle, roster,
  brackets, lobbies, matches, manual scores, mappool CRUD, basic portal).
- **Donaciones** are a **$5 USD / 30-day** Paddle checkout on a **selected
  Discord guild**. They unlock automation — they do not replace the free core.
- Every month paid gives at least 30 days (`addPaidMonths`), also when it starts at the end of January.
- **Donor unlocks (30 days):** Autoreferee concurrency above 1 lobby,
  generate map pack, auto-schedule / qualifier grids, Discord setup apply,
  custom tournament fonts, custom mappool cover uploads.
- **Free Autoreferee cap:** `1` simultaneous IRC lobby per sticky account.
  With an active donation the cap is `BANCHO_MAX_CONCURRENT_LOBBIES` (default 4).
- Entitlements live in `entitlements` (`plan = donor`); helpers are
  `guildHasDonorAccess` / `assertGuildDonor` / `banchoConcurrentLimit`.
- Paddle webhooks **activate or stack** `+30d` on `transaction.completed`.
  Ops can still `forceExtend`. Never trust client-supplied donor flags.
- This repository's license is independent of donations: commercial use of the
  software still requires written authorization under
  [09 — Legal](./09-legal.md).
