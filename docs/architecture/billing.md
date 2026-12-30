# Billing (Donaciones)

Core tournament hosting is **free**. Optional **Donaciones** ($5 USD) grant
**30 days** of automation unlocks on a selected Discord guild via Paddle.

## Donaciones

| Concept | Value |
| --- | --- |
| Product | **Donaciones** — support + automation unlock |
| Amount / duration | **$5 USD**, **30 days** on one selected guild |
| Effect | Active donor entitlement unlocks Autoreferee capacity (>1 lobby), generate map pack, auto-schedule / qualifier grids, Discord setup apply, custom tournament fonts, custom mappool cover uploads |
| Still free | Edition lifecycle, roster, brackets, lobbies, matches, manual scores, mappool CRUD/publish, portal, Autoreferee with **1** concurrent lobby |

Checkout: `POST /user/billing/subscribe` → Paddle transaction →
`POST /webhooks/paddle` activates/stacks entitlement. Renew = new checkout. Cancelling requires access to the guild; a billing action is only readable by its owner or platform members.
See [Donaciones / Paddle](../operations/paddle.md).

## Feature package

`packages/features/billing` — subscribe, webhook activation, donor helpers,
reconcile grace/expiry.

The worker runs the reconcile every hour (`billing.reconcile`). Paid time that ran out enters a
3-day grace counted from the expiry, with a Discord DM, and then expires, with another one. What
lapsed more than 3 days before the run is expired without notice.

## Gates

| Surface | Free | Donor |
| --- | --- | --- |
| Autoreferee concurrent lobbies | 1 | `BANCHO_MAX_CONCURRENT_LOBBIES` (default 4) |
| Generate map pack | blocked | allowed |
| Custom tournament fonts | blocked | allowed |
| Custom mappool cover upload | blocked | allowed |
| Auto-schedule / qualifier grids | blocked | allowed |
| Discord setup apply | blocked | allowed |

See also [AI conventions — donations](../ai/06-billing.md).
