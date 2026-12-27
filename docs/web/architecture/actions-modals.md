# Actions: modals vs dedicated views

Product rule for `apps/web` (and shared UI consumers):

| Situation | Pattern |
|-----------|---------|
| Short action (add, create key, invite, confirm revoke, rename, …) | `Button` → `Dialog` with the form |
| Large form (many fields / sections) | Dedicated route/view |
| Very large / onboarding-like form | Same view with **steps** |

Sensitive or irreversible actions (approve/reject/revert, accept/deny appeal, announce,
delete, reset) open `useFeedback().confirm` before calling the API. The button that
starts a request shows `loading`; the outcome is a toast (`useNotify`).

**Screening announce:** the Screenings toolbar opens a `Dialog` (never `window.prompt`)
with a Discord markdown editor, channel `EntitySelect`, preview, and two deliveries —
bot post (`delivery: "bot"` + `channel_id`) or copy-and-mark-announced (`delivery: "manual"`).
Resend after a prior announce asks for confirm first.

Conventions: [AGENTS.md](../../../AGENTS.md) · [04 — Web, UI & i18n](../../ai/04-web-ui-i18n.md).
