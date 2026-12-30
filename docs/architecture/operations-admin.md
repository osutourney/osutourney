# Operations admin

Platform collaborators (not edition staff) access `/ops/*`.

Roles: `owner` | `operations` | `reviewer` | `technician` | `billing` (purchases) | `support`.

Surfaces: overview, directory, members, tournaments/editions, requests, licenses, purchases, users, staging-access.

`GET /ops/overview` returns aggregate counts (tournaments, editions, open requests, members,
users, purchases).

`GET /ops/directory?q=` searches tournaments, editions, and users in one payload.

`GET /ops/tournaments?q=` lists tournament directory rows (`id`, `name`, `short_name`, `main_guild_id`, `is_verified`).

`GET /ops/licenses` lists tournaments with edition credits or licenses; platform billing gives
credits with `POST /dashboard/billing/ops/grant`.

`GET /ops/payments` lists billing actions with the tournament they were for.

Authz is separate from edition staff capabilities.
