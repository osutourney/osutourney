# Legal & pricing (web)

Legal pages live in `features/legal/content.ts` (es/en). Change their text when what is sold
or stored changes.

## Licenses and pricing

Everything needed to run a tournament is free: two new editions a year per tournament. Paid
edition credits are one-time purchases (see [billing](../../architecture/billing.md)).

- `/pricing` compares the free and licensed editions and lists the packs.
- `/dashboard/:tournament_id/license` shows free slots and credits, buys packs (Paddle.js over
  the page), applies a credit to an edition and lists purchases.
- `/checkout` only redirects to `/pricing`; it is the payment link Paddle asks for.

Never trust client-supplied license flags.
