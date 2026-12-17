# Donaciones — Paddle

Donaciones are a **$5 USD / 30-day** one-shot checkout per selected Discord
guild. Core tournament features stay free; an active donation unlocks
automation (Autoreferee concurrency, map packs, auto-schedule, Discord apply).

## Env

| Variable | Purpose |
| --- | --- |
| `PADDLE_API_KEY` | Create checkout transactions |
| `PADDLE_WEBHOOK_SECRET` | Verify webhook signatures |
| `PADDLE_API_URL` | API host (sandbox default) |
| `BILLING_PRICE_DONATION` | Preferred Paddle price id for $5 donation |
| `BILLING_PRICE_GUILD_PRO` | Fallback 1-month price id if donation id unset |

## Flow

1. Web `/checkout` — user picks guild → `POST /user/billing/subscribe`
2. Billing creates a pending `billing_actions` row and a Paddle transaction with
   `custom_data.guild_id` / `guild_ids` / `months` / `user_id`
3. User pays on Paddle
4. `POST /webhooks/paddle` on `transaction.completed` stacks **+30 days** on
   the guild entitlement (`plan = donor`, `status = active`)

## Ops

- `POST /dashboard/billing/ops/extend` can force-extend months
- `GET /dashboard/billing/guilds/:id` returns `donorActive`, `expiresAt`,
  `banchoConcurrentLimit`

There is no automatic recurring renewal; “renew” is another checkout.

---

AI conventions: [AGENTS.md](../../AGENTS.md) · [docs/ai](../../docs/ai/README.md).
