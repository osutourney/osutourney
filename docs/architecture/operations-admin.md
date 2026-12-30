# Operations admin

Platform collaborators (not edition staff) access `/ops/*`.

Roles: `owner` | `operations` | `reviewer` | `technician` | `billing` (donation records) | `support`.

Surfaces: overview, directory, members, tournaments/editions, requests, servers/guilds, donation records, users, staging-access.

`GET /ops/overview` returns aggregate counts (tournaments, editions, open requests, members,
users, donation records).

`GET /ops/directory?q=` searches tournaments, editions, and users in one payload.

`GET /ops/tournaments?q=` lists tournament directory rows (`id`, `name`, `short_name`, `main_guild_id`, `is_verified`).

`GET /ops/servers` and `GET /ops/guilds` list guild directory rows. Any plan/status
fields shown are read-only legacy compatibility data and never gate access: all
guilds are free.

`GET /ops/payments` lists billing actions / donation records (no separate payments table/API).
Donaciones are $5 USD / 30-day unlocks that create or extend guild entitlements.

Authz is separate from edition staff capabilities.
