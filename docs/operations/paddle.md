# Paddle

Edition credit packs are one-time Paddle checkouts, one per tournament purchase. See
[billing](../architecture/billing.md).

## Env

| Variable | Purpose |
| --- | --- |
| `PADDLE_API_KEY` | Create checkout transactions |
| `PADDLE_WEBHOOK_SECRET` | Verify webhook signatures. Without it production rejects every webhook |
| `PADDLE_CLIENT_TOKEN` | Public client-side token (`live_…` / `test_…`); the web opens the payment form with it |
| `PADDLE_API_URL` | API host (sandbox default) |
| `BILLING_PRICE_EDITION_1` | One-time price id, US$6 |
| `BILLING_PRICE_EDITION_3` | One-time price id, US$15 |
| `BILLING_PRICE_EDITION_10` | One-time price id, US$40 |

In the Paddle dashboard: create the three one-time prices, approve the web domain
(Checkout → Website approval), set `https://osutourney.com/checkout` as the default payment
link and point a notification destination with `transaction.completed` to
`https://api.osutourney.com/webhooks/paddle`. A pack without its price id cannot be bought.

## Flow

1. Tournament **License** page → `POST /dashboard/tournaments/:id/license/checkout`
2. A pending `billing_actions` row and a Paddle transaction with
   `custom_data.tournament_id` / `billing_action_id` / `user_id`
3. The API answers `paddle.{clientToken,transactionId,successUrl}`; the web opens Paddle.js
4. `transaction.completed` adds the credits to the ledger

The webhook counts each `event_id` once, and a checkout grants once. Editions and tournament
come from our own `billing_actions` record; `custom_data` alone (it can be written from the
browser) only grants what the paid price says.

Refunds are done in Paddle and do not remove credits by themselves: take them away with a
negative ledger row when needed.

---

AI conventions: [AGENTS.md](../../AGENTS.md) · [docs/ai](../../docs/ai/README.md).
