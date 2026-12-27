# Donaciones — Paddle

Donaciones are a **$5 USD / 30-day** one-shot checkout per selected Discord
guild. Core tournament features stay free; an active donation unlocks
automation (Autoreferee concurrency, map packs, auto-schedule, Discord apply).

## Env

| Variable | Purpose |
| --- | --- |
| `PADDLE_API_KEY` | Create checkout transactions |
| `PADDLE_WEBHOOK_SECRET` | Verify webhook signatures. Without it production rejects every webhook |
| `PADDLE_CLIENT_TOKEN` | Public client-side token (`live_…` / `test_…`); the web opens the payment form with it |
| `PADDLE_API_URL` | API host (sandbox default) |
| `BILLING_PRICE_DONATION` | Preferred Paddle price id for $5 donation |
| `BILLING_PRICE_GUILD_PRO` | Fallback 1-month price id if donation id unset |
| `BILLING_PRICE_GUILD_PRO_3M` / `_6M` / `_12M` | Optional prices for longer donations |

In the Paddle dashboard: approve the web domain (Checkout → Website approval), set
`https://osutourney.com/checkout` as the default payment link and point a notification
destination with `transaction.completed` to `https://api.osutourney.com/webhooks/paddle`.

## Flow

1. Web `/checkout` — user picks guild → `POST /user/billing/subscribe`
2. Billing creates a pending `billing_actions` row and a Paddle transaction with
   `custom_data.guild_id` / `guild_ids` / `months` / `user_id`
   The quantity charged is months × servers in units of the chosen price
3. The API answers `paddle.{clientToken,transactionId,successUrl}`; the web opens Paddle.js
   over `/checkout` and, after paying, Paddle sends the user to `successUrl`
4. `POST /webhooks/paddle` on `transaction.completed` stacks **+30 days** on
   the guild entitlement (`plan = donor`, `status = active`)

## Ops

- `POST /dashboard/billing/ops/extend` can force-extend months
- `GET /dashboard/billing/guilds/:id` returns `donorActive`, `expiresAt`,
  `banchoConcurrentLimit`

The webhook counts each `event_id` once. Months and servers come from our own
`billing_actions` record; `custom_data` alone (it can be written from the browser) only grants
what the price says, for one server.

There is no automatic recurring renewal; “renew” is another checkout.

---

AI conventions: [AGENTS.md](../../AGENTS.md) · [docs/ai](../../docs/ai/README.md).
