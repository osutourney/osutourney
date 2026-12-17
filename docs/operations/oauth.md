# OAuth and web sessions

The API authenticates web sessions with two HTTP-only cookies:

- `auth_access_token`: 15-minute access JWT by default
- `auth_refresh_token`: 30-day refresh JWT by default

Both cookies use `SameSite=Lax`, `Path=/`, and `Secure` in production. Bearer access
tokens remain supported for non-browser clients.

## Configuration

Set `JWT_SECRET` to a strong shared secret on every API replica. Configure
`FRONTEND_URL`, the Discord and osu! client credentials, and their callback URLs.
`JWT_ACCESS_TTL` and `JWT_REFRESH_TTL` accept integer durations with `s`, `m`, `h`,
or `d` suffixes.

Provider callback URLs:

- Discord: `/auth/discord/callback`
- osu!: `/auth/osu/callback`

### Discord `invalid_client`

If the browser ends on JSON `Discord rejected the authorization` (or the web
toast `auth.errorDiscordRejected`), Discord’s token endpoint returned
`invalid_client`. That means `DISCORD_CLIENT_ID` / `DISCORD_CLIENT_SECRET` in the
API env do **not** match the Discord Developer Portal application (rotated secret
not redeployed, wrong app, or copy/paste error). Reset the Client Secret in the
portal, update `deploy/env/*.env` (and Swarm secrets), and redeploy the API.
Authorize URL can still look fine while token exchange fails.

Failed Discord callbacks redirect to `FRONTEND_URL` (or a trusted `returnTo`)
with `?authError=discord_rejected` (and related codes) instead of raw API JSON.

## Flow

Start Discord login at `/auth/discord` or `/auth/discord/authorize`. Start account
linking at `/auth/osu` or `/auth/osu/authorize`; osu! authorization requires an
existing access session. OAuth state is HMAC-signed and expires after ten minutes.

Refresh a browser session with `POST /auth/discord/refresh` and end it with
`POST /auth/discord/logout`. Provider OAuth tokens are stored in the user's JSONB
profile under `discordTokens` and `osuTokens`; never return that profile to
untrusted clients without filtering those fields.

---

AI conventions: [AGENTS.md](../../AGENTS.md) · [docs/ai](../../docs/ai/README.md).
