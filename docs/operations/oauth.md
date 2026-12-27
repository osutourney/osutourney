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

If linking ends with `?authError=discord_rejected` (web toast
`auth.errorDiscordRejected`), Discord’s token endpoint returned
`invalid_client`. That means `DISCORD_CLIENT_ID` / `DISCORD_CLIENT_SECRET` in the
API env do **not** match the Discord Developer Portal application (rotated secret
not redeployed, wrong app, or copy/paste error). Reset the Client Secret in the
portal, update `deploy/env/*.env` (and Swarm secrets), and redeploy the API.
Authorize URL can still look fine while token exchange fails.

Failed osu! and Discord callbacks redirect to `FRONTEND_URL` (or a trusted `returnTo`)
with `?authError=osu_rejected`, `discord_rejected` (and related codes) instead of raw API JSON.

## Flow

Start login at `/auth/osu` (or `/auth/osu/authorize`), so `OSU_CLIENT_ID`,
`OSU_CLIENT_SECRET` and `OSU_REDIRECT_URI` are required for anyone to sign in.
Start Discord linking at `/auth/discord/link`, which requires an access session.
OAuth state is HMAC-signed, expires after ten minutes, and is bound to the browser
with the `auth_oauth_nonce` cookie. See
[Authentication](../architecture/auth.md#linked-discord) for what needs Discord.

Refresh a browser session with `POST /auth/discord/refresh` and end it with
`POST /auth/discord/logout`. Provider OAuth tokens are stored in the user's JSONB
profile under `discordTokens` and `osuTokens`; never return that profile to
untrusted clients without filtering those fields.

---

AI conventions: [AGENTS.md](../../AGENTS.md) · [docs/ai](../../docs/ai/README.md).
