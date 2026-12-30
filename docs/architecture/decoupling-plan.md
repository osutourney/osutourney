# Inventario de acoplamiento y plan por fases

Medido sobre el código el 2026-12-29 (archivos `.ts`/`.tsx` sin tests). Es un análisis estático:
las lecturas entre módulos se cuentan por las tablas que cada módulo importa, y las claves dentro
de JSON se muestrearon, no se enumeraron todas.

## Dónde estamos

Lo que ya está bien: no hay ciclos entre paquetes, las apps no se importan entre sí, `domain/` y
`application/` no importan infraestructura y cada tabla tiene un solo módulo que la escribe.
Antes de la fase 0, `pnpm boundaries:check` solo vigilaba eso y su deuda registrada era cero.

Esto es lo que no vigilaba, medido entonces:

| # | Acoplamiento | Medida |
| --- | --- | --- |
| A1 | Módulos que leen tablas de otro módulo | 178 pares módulo–tabla; detalle en el anexo |
| A2 | Casos de uso y servicios que reciben `Database` en vez de un puerto | 97 firmas en 47 archivos |
| A3 | Features sin capas `domain/application/infrastructure` | 17 planas; `roster` solo tiene `domain` |
| A4 | Drizzle fuera de `infrastructure/` | 91 archivos |
| A5 | SQL a mano fuera de `database` | 136 plantillas en 45 archivos |
| A6 | Apps que construyen repositorios a mano | 55 `new Drizzle*` en 22 archivos |
| A7 | Controladores con la base inyectada | 16 archivos de `apps/api` |
| A8 | Efectos secundarios fuera de observadores | no existe ningún observador; `domain_events` se escribe y solo lo lee la auditoría |
| A9 | JSON sin tipo compartido entre módulos | 175 conversiones a `Record<string, unknown>` de `settings`, `rules`, `metadata`, en 77 archivos |
| A10 | `contracts` como paquete único | 60 archivos, unas 10.800 líneas, 29 con lógica; 357 archivos lo importan entero |
| A11 | `database` como paquete único | 26 paquetes dependen de él y ven todas las tablas |
| A12 | Web: piezas compartidas que dependen de features | 85 archivos de `components/`, `lib/` y `hooks/` |
| A13 | Web: lógica dentro de las rutas | 27 páginas de más de 250 líneas (unas 10.400) |
| A14 | Configuración única para todos los procesos | un solo `envSchema` de unas 60 variables |
| A15 | Un solo despliegue de servidor | `api`, `ws`, `worker` y `bancho` salen de la misma imagen |

## Acoplamientos concretos

### Plataforma

- `audit` junta cuatro cosas: registro de auditoría, eventos de dominio, publicación en tiempo real
  e invalidación de cachés. Además lee `editions`, `tournaments`, `users` y `jobRuns`, y decide a
  qué sala va cada entidad. Lo usan 13 paquetes.
- `queue` depende de `database` (idempotencia y `jobRuns`): nada puede encolar sin Postgres.
- `ui` depende de `contracts` por los colores de slot (`ui/src/lib/slot-colors.ts`).
- `config` obliga a cada proceso a cargar la configuración de todos; 15 lecturas directas de
  `process.env` en 12 archivos de las apps se saltan el esquema.
- `audit` guarda el publicador de Redis y `ws` la base de datos en variables globales.

### Features

- `discord-bot` depende de 10 features y lee tablas de 6 módulos.
- `media` depende de 6 features y escribe en torneo, edición, equipo, mappool y workspace para guardar una imagen.
- `product` (13 archivos) lee de competition, tournament, edition, mappool, roster e identity, y
  mezcla hojas de equipo, workspaces, disponibilidad y solicitudes de horario.
- `roster` (14 archivos) lee de 6 módulos y también escribe `users` a través de `identity`.
- `community` mezcla hilos genéricos (comentarios, votos) con encuestas, seguimientos y lugares de
  opinión atados a torneos.
- `catalogs` busca en 14 tablas de 8 módulos.
- `identity`, que debería ser la base, lee `billing`, `operations` y `roster`.
- Dependencias en ambos sentidos a través de datos (sin ciclo en `package.json`): `competition` y
  `mappool`, `tournament` y `edition`, `roster` e `identity`.
- Escrituras ajenas por función directa: `updateTeam` se llama desde `discord-bot`, `media`,
  `product`, `tournament` y `api`; `updatePlayer` desde `edition`, `product`, `tournament` y `api`.

### Apps

- `worker` es un archivo de 631 líneas con todos los consumidores, sus reglas y sus repeticiones;
  también cambia el estado de los mappacks.
- `api`: `roster.controller` (550 líneas) encadena a mano notificaciones, roles de Discord y colas;
  `build-bbx-context` (533) compone datos de casi todos los módulos.
- `bancho`: `autoreferee-host` (674) junta sala IRC, reglas, persistencia y avisos.
- `ws` abre su propia base de datos y consulta identidad y edición para autorizar salas.

### Datos

- `lobby.settings` la escriben `competition`, `discord-bot`, `product` y `bancho`, y guarda staff, equipos,
  nodo de llave y estado del cuarto sin un esquema único.
- `mappool.rules` la escriben `mappool` y `worker`; guarda reglas del torneo y el estado del ZIP.
- Otras claves compartidas: `settings.team_ids`, `member_user_ids`, `home_team_id`,
  `bracket_node_id`, `rounds`, `roundBeatmaps`, `stageCode`, `discordSetup`.

### Web y referee

- `components/` importa de `features/` (`match-staff-card`, `referee-match-sheet`, `bracket-node-*`,
  `dashboard-shell`): son pantallas de una feature guardadas como piezas compartidas.
- Dependencia mutua entre `mappool` y `settings`, y entre `dashboard` e `i18n`.
- `dashboard` la importan 14 features: mezcla API, permisos y piezas de panel.
- `referee`: sin cruces entre features; `App.tsx` (635) y `match-workspace.tsx` (684) concentran demasiado.

## Lo que se queda acoplado a propósito

- Llaves foráneas entre módulos en una sola base: dan integridad. Se quitarían solo para el módulo
  que se vaya a otra base.
- `contracts` para lo que cruza procesos (HTTP, WebSocket, colas).
- `domain-kit`, `observability` y `tokens` como base común.
- Lecturas de informes (catálogos, estadísticas, contexto bbx): se permiten desde un módulo de
  solo lectura, declarado, en lugar de fingir que no cruzan.

## Avance

| Regla de CI | Al empezar | Ahora | Fase |
| --- | --- | --- | --- |
| `table-read` | 272 | 0 | 2 |
| `db-handle` | 144 | 0 | 4 |
| `raw-sql` | 106 | 0 | 4 |
| `drizzle-outside-infrastructure` | 91 | 0 | 4 |
| `app-repository` | 55 | 0 | 5 |
| `controller-database` | 24 | 0 | 5 |
| `feature-dep` | 24 | 0 | 3 y 4 |
| `app-env` | 15 | 0 | 1 |
| `web-shared-imports-feature` | 171 | 0 | 7 |

| Fase | Hecho | Falta |
| --- | --- | --- |
| 1 | `jobs`, `realtime` y `slots` aparte; tipos de entorno por proceso; `contracts` con una entrada por archivo y un `index.ts` que solo reexporta; `audit` con puerto y sin tablas ajenas | decidido no hacer por ahora: que cada proceso lea solo su configuración (punto 4), llevar la lógica pura de `contracts` a los paquetes de dominio (punto 5) y entradas de `database` por módulo (punto 6, lo cubre `table-read`) |
| 2 | hecha: cada dueño contesta por un puerto y `@osutourney/wiring` o las apps los conectan; ningún módulo lee tablas ajenas, salvo los de lectura declarados (`catalogs`, `stats`, `ratings`, `operations`) | nada |
| 3 | hecha: outbox sobre `domain_events` para los roles de Discord del roster; recálculos de competición en `CompetitionObserver` (síncronos, para que la respuesta ya muestre el resultado); el bot lee y escribe por puertos | decidido dejar en la petición las invalidaciones de caché |
| 4 | hecha en lo que mide CI: las reglas dependen de un puerto (`stores.ts`) y las consultas viven en `infrastructure/`, con lo que hacía cada módulo grabado antes contra Postgres; `product` y `community` partidos por responsabilidad | los paquetes tienen `domain/` y `application/`; los puertos (`stores.ts`, `sources.ts`) y las comprobaciones de tipos de fila se quedan en la raíz |
| 5 | hecha: las apps piden los repositorios a su feature; ningún controlador recibe la base de datos; el `worker` tiene un archivo por grupo de consumidores; `autoreferee-host` separado de la persistencia (`match-recording.ts`) y las órdenes de sala (`room-commands.ts`); `ws` decide las salas en `room-access.ts` | nada |
| 6 | esquemas de `lobby.settings`, ajustes de edición y torneo y estado del ZIP; los lectores usan `read*Settings`; columnas migradas (abajo) | quedan copias crudas a propósito donde se reescribe el JSON completo |
| 7 | hecha: las páginas son composición, los componentes largos y `referee` partidos por responsabilidad | probada en navegador (la app de escritorio, sin su parte nativa); `referee.css` partido por zonas |
| 8 | hecha: una imagen por proceso (`scripts/build-image.sh`), el deploy solo mueve las que cambian, y `discord` (Discord y notificaciones) y `ratings` (ratings y mappacks) son servicios aparte con la imagen del `worker` (`WORKER_ROLE`) | `media` y `bancho` siguen como estaban |

### Columnas (migración `0034_columns`)

- `lobbies.bracket_node_id`: columna generada desde `settings` con índice; se sigue escribiendo en `settings`.
- Estado del mappack: `mappools.mappack_status`, `mappack_error` y `mappack_maps`, con las claves viejas copiadas. Guardar las reglas o la portada ya no lo pisa.
- `notifications.channel` pasa a `text`.
- `lobby_teams` y `lobby_staff` (migración `0035_lobby_members`): las mantiene un trigger desde `lobbies.settings`, que sigue siendo donde se escriben porque la API y la app de escritorio instalada lo leen ahí. Las listas se cambian con la fila bloqueada (`changeLobbySettings`), para que dos escrituras a la vez no se pisen.

Los ajustes de edición y torneo no necesitan columnas: ningún SQL consulta sus claves.

## Fases

Cada fase deja todo compilando y desplegable, y baja un número que CI ya no deja subir.

### Fase 0 — Medir en CI (hecha)

La deuda está en `scripts/boundaries-baseline.json` y solo puede bajar.

### Fase 1 — Plataforma (hecha, salvo lo que la tabla de avance deja fuera)

Hechos:

- Punto 1, en parte: publicar en tiempo real y los contadores de caché salieron de `audit` a
  `@osutourney/realtime`; el historial de jobs pasó a `@osutourney/jobs`. Falta que `audit` deje
  de leer `editions`, `tournaments` y `users` (fase 2).
- Punto 2: `queue` solo depende de BullMQ y Redis; `jobs` implementa su `ProcessedLedger`.
- Punto 3: `ui` usa `@osutourney/slots` en vez de `contracts`.

Quedan fuera por decisión los puntos 4 a 6, como explica la tabla de avance.

1. Partir `audit` en auditoría, eventos, publicador en tiempo real y contador de caché; quien llama entrega la edición, sin consultarla.
2. `queue` sin `database`: la idempotencia recibe un puerto.
3. Colores de slot fuera de `ui` → `contracts` (entran como prop o tema).
4. `config` por proceso: base común más lo de cada app.
5. `contracts` con entradas por dominio (`@osutourney/contracts/competition`) y la lógica pura en los paquetes de dominio.
6. `database` con entradas por módulo, para que importar una tabla ajena se note.

**Lista cuando:** `audit`, `queue` y `ui` no dependen de nada que no usen.

### Fase 2 — Lecturas entre módulos

Cada dueño publica lecturas con forma propia (puerto) y los demás las consumen. Orden por cuántos
módulos leen cada tabla: identidad (`users`, 15), edición y torneo (15 y 13), roster (11),
competición (9), mappool (10).

1. `identity`: perfiles por id; deja de leer billing, roster y operations.
2. `tournament` + `edition`: un «contexto de edición» (guild, idioma, zona, modo, estado).
3. `roster`, `competition`, `mappool`.
4. `catalogs`, `stats`, `ratings`, `operations` y bbx quedan como módulos de lectura declarados.

**Lista cuando:** A1 solo contiene los módulos de lectura declarados.

### Fase 3 — Efectos por eventos

1. Outbox sobre `domain_events` y un consumidor en `worker`.
2. Notificaciones, roles de Discord, recálculos, seguimientos e invalidaciones pasan a consumidores.
3. `media` deja de escribir en los demás: publica «imagen guardada» o expone un puerto que cada dueño implementa.
4. `discord-bot` llama casos de uso por puertos, no tablas ni escritores.

**Lista cuando:** ningún controlador encadena efectos. Riesgo alto: cambia el orden y el momento
en que pasan las cosas; va módulo por módulo.

### Fase 4 — Capas en las features

1. `domain/application/infrastructure` en las 17 planas y en `roster`.
2. Casos de uso reciben puertos (A2), Drizzle solo en `infrastructure/` (A4, A5).
3. Partir `product` (hojas, workspaces, disponibilidad) y `community` (hilos, encuestas, seguimientos).

Orden: `billing`, `notify`, `mappool`, `roster`, `community`, `product`, `discord-bot`, el resto.

**Lista cuando:** A2, A3 y A4 en cero.

### Fase 5 — Apps delgadas

1. `worker`: un archivo por consumidor, registrados por módulo.
2. `api`: módulos Nest reciben fábricas de cada feature (A6, A7); los controladores solo traducen.
3. `bancho`: separar sala, persistencia y avisos en `autoreferee-host`.
4. `ws`: autorizar salas por un puerto.

**Lista cuando:** A6 y A7 en cero.

### Fase 6 — JSON compartido

1. Un esquema Zod por JSON (`lobby.settings`, `mappool.rules`, ajustes de edición y torneo), escrito solo por su dueño.
2. A columnas lo que se consulta o lo que escriben dos procesos (staff del lobby, estado del mappack), con migración.

**Lista cuando:** nadie convierte esos JSON a mano. Toca datos de producción: migraciones hacia adelante y respaldo antes.

### Fase 7 — Web y referee

1. Mover a su feature lo que hoy vive en `components/`.
2. Partir `dashboard` (API, permisos, piezas) y romper `mappool`↔`settings`.
3. Páginas como composición; la lógica a su feature.
4. Regla de CI: `components/`, `lib/` y `hooks/` no importan `features/`.

No depende de las fases 2 a 6; puede ir en paralelo.

### Fase 8 — Despliegue independiente

1. Imagen y dependencias por proceso; cada uno se despliega solo si cambió.
2. Con las fases 1 a 5 hechas, decidir qué se vuelve servicio aparte. Candidatos por tener menos
   lazos: `notify`, `media`, `ratings`, el bot de Discord y `bancho`.

## Orden y paralelo

`0 → 1 → 2 → 3 → 4 → 5 → 6 → 8`, con `7` en paralelo desde la fase 0. La 1 va antes de la 3
porque los eventos necesitan `audit` partido. Dentro de la 2 y la 4, cada módulo es un cambio
independiente.

## Anexo: qué lee cada módulo de otros

| Módulo | Archivos | Lee de (tablas) |
| --- | --- | --- |
| `app:worker` | 1 | queue: jobRuns |
| `audit` | 1 | edition: editions; queue: jobRuns; tournament: tournaments; identity: users |
| `bancho-bot` | 1 | mappool: beatmaps |
| `billing` | 2 | identity: users; edition: editions; operations: platformMembers; roster: staffMembers; tournament: tournaments |
| `catalogs` | 1 | mappool: beatmaps, mappools; competition: brackets, lobbies, matches, rounds; tournament: divisions, tournaments; edition: editions; roster: players, staffMembers, teams; product: scheduleRequests; identity: users |
| `community` | 6 | identity: users; edition: editions; competition: matches, lobbies; roster: players, staffMembers, teams; tournament: tournaments; mappool: mappools |
| `competition` | 7 | mappool: beatmaps, mappools; tournament: divisions, tournaments; edition: editions, phases; roster: players, teams; product: userAvailabilities; identity: users |
| `discord-bot` | 8 | competition: bracketNodes, brackets, lobbies, matches, rounds; tournament: divisions, tournaments; edition: editions, phases; billing: entitlements; mappool: mappools; identity: users; roster: teams, players, staffMembers; product: scheduleRequests |
| `edition` | 2 | mappool: beatmaps, mappools; tournament: divisions, tournaments; audit: domainEvents; ladder: editionPlacements; roster: players, screenings, staffMembers; competition: rounds; identity: users |
| `identity` | 1 | billing: billingActions, entitlements; operations: platformMembers, supportTickets; roster: players, staffMembers, teamInvites, teams |
| `ladder` | 1 | tournament: divisions; edition: editions; roster: teams |
| `mappool` | 5 | competition: bracketNodes, matches, matchScores; edition: editions; roster: staffMembers; identity: users |
| `media` | 2 | edition: editions, sitePages, siteTemplates; mappool: mappools; roster: players, teams; product: teamWorkspaces, teamSheets; tournament: tournaments, divisions; community: comments |
| `notify` | 1 | edition: editions; tournament: tournaments |
| `operations` | 1 | billing: billingActions, entitlements; edition: editions; tournament: tournaments; identity: users |
| `product` | 13 | competition: bracketNodes, brackets, lobbies, matches, rounds; tournament: divisions, tournaments; edition: phases, editions; mappool: beatmaps, mappools; roster: teams, players, teamInvites; identity: users |
| `ratings` | 2 | edition: editions; competition: matches, playerScores, matchScores; roster: players, teams; tournament: tournaments; identity: users; mappool: beatmaps, mappools |
| `roster` | 14 | mappool: beatmaps, mappools; competition: bracketNodes, brackets, lobbies, matchScores, matches, refereeReleases, rounds, teamScores; edition: compositionTemplates, editions, eligibilityPolicies, phases; tournament: divisions, tournaments; product: scheduleRequests, teamSheets, teamWorkspaces, userAvailabilities; identity: users; queue: jobRuns |
| `staging-access` | 1 | identity: users |
| `stats` | 6 | mappool: beatmaps, mappools; competition: bracketNodes, matchScores, matches, playerScores, rounds, teamScores; tournament: divisions; edition: phases; roster: players, teams; identity: users |
| `tournament` | 5 | competition: bracketNodes, brackets, matches, rounds; edition: editions, phases; roster: players, screenings, teams, staffMembers; identity: users |
