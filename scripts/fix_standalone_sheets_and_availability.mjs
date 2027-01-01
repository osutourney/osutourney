#!/usr/bin/env node
/**
 * Post-deploy data fix:
 * - Detach legacy-workspace teams (NEKO TAP / Mambo Maids) from Loli Café
 * - Normalize embedded legacy rounds → remake settings + team_sheets.content
 * - Move user_availabilities to global (edition_id NULL)
 *
 * Usage:
 *   DATABASE_URL=postgres://... node scripts/fix_standalone_sheets_and_availability.mjs [--dry-run]
 *
 * Idempotent. Prefer a primary snapshot before applying on prod.
 */

import postgres from 'postgres';

const dryRun = process.argv.includes('--dry-run');
const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is required');
  process.exit(1);
}

const sql = postgres(url, { max: 1 });

function asObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}
function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function isLegacyEmbeddedRound(row) {
  const obj = asObject(row);
  return asArray(obj.beatmaps).length > 0
    || asArray(obj.scores).length > 0
    || asArray(obj.votes).length > 0
    || asArray(obj.marks).length > 0
    || asArray(obj.comforts).length > 0
    || asArray(obj.lineups).length > 0
    || asArray(obj.comments).length > 0;
}

function normalizeWorkspaceRounds(settings) {
  const base = asObject(settings);
  const roundsIn = asArray(base.rounds);
  if (!roundsIn.some(isLegacyEmbeddedRound)) {
    return { settings: base, sheetContent: {}, changed: false };
  }

  const rounds = [];
  const roundBeatmaps = { ...asObject(base.roundBeatmaps) };
  const beatmapDetails = { ...asObject(base.beatmapDetails) };
  const prep = { ...asObject(base.prep) };
  const scores = [];
  const votes = [];
  const marks = [];
  const comforts = [];
  const lineups = [];
  const comments = [];
  const metaBeatmaps = [];

  const numericId = (value) => {
    if (typeof value === 'number') return value;
    return typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : null;
  };

  for (const entry of roundsIn) {
    const row = asObject(entry);
    const rawId = row.round_id ?? row.roundId ?? row.id;
    const id = numericId(rawId);
    if (id == null) continue;

    rounds.push({
      round_id: id,
      name: typeof row.name === 'string' ? row.name : `Round ${id}`,
      notes: typeof row.notes === 'string' ? row.notes : '',
      order: typeof row.order === 'number' ? row.order : rounds.length,
    });

    const embeddedMaps = asArray(row.beatmaps).map(asObject);
    if (embeddedMaps.length) {
      const ids = [];
      for (const map of embeddedMaps) {
        const localId = String(map.id ?? map.beatmapLocalId ?? map.beatmap_id ?? map.beatmapId ?? '');
        if (!localId) continue;
        ids.push(/^\d+$/.test(localId) ? Number(localId) : localId);
        beatmapDetails[localId] = {
          ...asObject(beatmapDetails[localId]),
          ...map,
          id: localId,
          beatmap_id: map.beatmap_id ?? map.beatmapId ?? localId,
          title: map.title,
          artist: map.artist,
          version: map.version ?? map.difficulty,
          slot: map.beatmapSlot ?? map.slot,
          coverUrl: map.coverUrl ?? map.cover,
          mods: map.mods,
          bpm: map.bpm,
          totalLength: map.totalLength,
        };
        metaBeatmaps.push({
          id: localId,
          beatmap_id: map.beatmap_id ?? map.beatmapId ?? localId,
          osu_beatmap_id: map.beatmapId ?? map.osu_beatmap_id,
          osu_beatmapset_id: map.beatmapSetId ?? map.beatmap_set_id,
          title: map.title,
          artist: map.artist,
          version: map.version,
          slot: map.beatmapSlot ?? map.slot,
          coverUrl: map.coverUrl,
          mods: map.mods,
          bpm: map.bpm,
          totalLength: map.totalLength,
          round_id: id,
        });
      }
      roundBeatmaps[id] = ids;
    }

    prep[id] = {
      ...asObject(prep[id]),
      marks: asArray(row.marks),
      votes: asArray(row.votes),
      lineups: asArray(row.lineups),
      comforts: asArray(row.comforts),
      comments: asArray(row.comments),
      scores: asArray(row.scores),
    };

    for (const score of asArray(row.scores).map(asObject)) {
      scores.push({
        ...score,
        round_id: id,
        beatmap_id: score.beatmapLocalId ?? score.beatmap_id ?? score.beatmapId,
        user_id: score.user_id ?? score.userId,
        player_id: score.player_id ?? score.playerId ?? score.user_id,
      });
    }
    for (const vote of asArray(row.votes).map(asObject)) {
      votes.push({
        ...vote,
        round_id: id,
        beatmap_id: vote.beatmapLocalId ?? vote.beatmap_id,
        user_id: vote.user_id ?? vote.userId,
      });
    }
    for (const mark of asArray(row.marks).map(asObject)) {
      marks.push({ ...mark, round_id: id, beatmap_id: mark.beatmapLocalId ?? mark.beatmap_id });
    }
    for (const comfort of asArray(row.comforts).map(asObject)) {
      comforts.push({
        ...comfort,
        round_id: id,
        beatmap_id: comfort.beatmapLocalId ?? comfort.beatmap_id,
        user_id: comfort.user_id ?? comfort.userId,
      });
    }
    for (const lineup of asArray(row.lineups).map(asObject)) {
      lineups.push({
        ...lineup,
        round_id: id,
        beatmap_id: lineup.beatmapLocalId ?? lineup.beatmap_id,
      });
    }
    for (const comment of asArray(row.comments).map(asObject)) {
      comments.push({
        ...comment,
        round_id: id,
        beatmap_id: comment.beatmapLocalId ?? comment.beatmap_id,
        user_id: comment.user_id ?? comment.userId,
      });
    }
  }

  return {
    settings: {
      ...base,
      rounds,
      roundBeatmaps,
      beatmapDetails,
      prep,
      roundsNormalizedAt: new Date().toISOString(),
    },
    sheetContent: {
      scores,
      votes,
      marks,
      comforts,
      lineup: lineups,
      comments,
      meta: {
        beatmaps: metaBeatmaps,
        rounds: rounds.map((r) => ({ id: r.round_id, name: r.name, order: r.order })),
        normalizedFromLegacy: true,
      },
    },
    changed: true,
  };
}

async function main() {
  console.log(dryRun ? 'DRY RUN' : 'APPLY', 'fix_standalone_sheets_and_availability');

  const legacyTeams = await sql`
    SELECT id, name, edition_id, source, settings
    FROM teams
    WHERE source = 'legacy-workspace'
       OR id IN (2000001, 2000002)
    ORDER BY id
  `;
  console.log('legacy teams:', legacyTeams.map((t) => `${t.id}:${t.name}:edition=${t.edition_id}`).join(', ') || '(none)');

  for (const team of legacyTeams) {
    if (team.edition_id != null) {
      console.log(`detach team ${team.id} (${team.name}) from edition ${team.edition_id}`);
      if (!dryRun) {
        await sql`
          UPDATE teams
          SET edition_id = NULL, updated_at = now()
          WHERE id = ${team.id} AND source IN ('legacy-workspace', 'workspace')
        `;
      }
    }

    const [workspace] = await sql`
      SELECT id, team_id, settings FROM team_workspaces WHERE team_id = ${team.id} LIMIT 1
    `;
    if (!workspace) {
      console.log(`  no workspace for team ${team.id}`);
      continue;
    }

    const normalized = normalizeWorkspaceRounds(workspace.settings);
    if (normalized.changed) {
      console.log(`  normalize workspace ${workspace.id} rounds → remake shape`);
      if (!dryRun) {
        await sql`
          UPDATE team_workspaces
          SET settings = ${sql.json(normalized.settings)}, updated_at = now()
          WHERE id = ${workspace.id}
        `;
        const teamSettings = asObject(team.settings);
        await sql`
          UPDATE teams
          SET settings = ${sql.json({
            ...teamSettings,
            rounds: normalized.settings.rounds,
            roundsNormalizedAt: normalized.settings.roundsNormalizedAt,
          })}, updated_at = now()
          WHERE id = ${team.id}
        `;
      }
    } else {
      console.log(`  workspace ${workspace.id} already normalized`);
    }

    const sheets = await sql`
      SELECT id, name, content, version FROM team_sheets WHERE team_id = ${team.id} ORDER BY id
    `;
    let sheet = sheets.find((s) => s.name === 'default') ?? sheets[0];
    if (!sheet) {
      console.log(`  create default team_sheet for team ${team.id}`);
      if (!dryRun) {
        const inserted = await sql`
          INSERT INTO team_sheets (team_id, name, content, version, published)
          VALUES (${team.id}, 'default', ${sql.json(normalized.sheetContent || {})}, 1, false)
          RETURNING id, name, content, version
        `;
        sheet = inserted[0];
      }
    } else if (normalized.changed || asObject(asObject(sheet.content).meta).normalizedFromLegacy !== true) {
      const content = {
        ...asObject(sheet.content),
        ...normalized.sheetContent,
        meta: {
          ...asObject(asObject(sheet.content).meta),
          ...asObject(normalized.sheetContent.meta),
        },
      };
      console.log(`  upsert sheet ${sheet?.id ?? 'new'} content (scores=${asArray(content.scores).length})`);
      if (!dryRun && sheet) {
        await sql`
          UPDATE team_sheets
          SET content = ${sql.json(content)},
              version = ${sheet.version + 1},
              updated_at = now()
          WHERE id = ${sheet.id}
        `;
      }
    }
  }

  // Only touch ETL legacy rows — never promote demo/edition-scoped availability.
  const legacyAvail = await sql`
    SELECT id, user_id, edition_id, notes
    FROM user_availabilities
    WHERE notes LIKE 'legacy availability%'
       OR id IN (1, 2, 3, 4)
    ORDER BY user_id, id
  `;
  console.log(`legacy availability rows: ${legacyAvail.length}`);

  const byUser = new Map();
  for (const row of legacyAvail) {
    const list = byUser.get(row.user_id) ?? [];
    list.push(row);
    byUser.set(row.user_id, list);
  }

  for (const [userId, rows] of byUser) {
    const keep = rows.find((r) => String(r.notes ?? '').includes('legacy availability')) ?? rows[0];
    const extras = rows.filter((r) => r.id !== keep.id);
    if (keep.edition_id == null && extras.length === 0) {
      console.log(`user ${userId}: availability ${keep.id} already global`);
      continue;
    }
    console.log(
      `user ${userId}: promote availability ${keep.id} → global`
      + (extras.length ? `; drop extras ${extras.map((r) => r.id).join(',')}` : ''),
    );
    if (!dryRun) {
      await sql`UPDATE user_availabilities SET edition_id = NULL, updated_at = now() WHERE id = ${keep.id}`;
      for (const extra of extras) {
        await sql`DELETE FROM user_availabilities WHERE id = ${extra.id}`;
      }
    }
  }

  const checkTeams = await sql`
    SELECT id, name, edition_id, source FROM teams
    WHERE source = 'legacy-workspace' OR id IN (2000001, 2000002)
    ORDER BY id
  `;
  const checkAvail = await sql`
    SELECT id, user_id, edition_id, left(coalesce(notes, ''), 40) AS notes
    FROM user_availabilities
    WHERE notes LIKE 'legacy availability%' OR id IN (1, 2, 3, 4)
    ORDER BY id
  `;
  const checkSheets = await sql`
    SELECT ts.id, ts.team_id, ts.name,
           jsonb_array_length(coalesce(ts.content->'scores', '[]'::jsonb)) AS scores
    FROM team_sheets ts
    WHERE ts.team_id IN (2000001, 2000002)
    ORDER BY ts.team_id, ts.id
  `;
  console.log('validation teams:', checkTeams);
  console.log('validation legacy availability:', checkAvail);
  console.log('validation sheets:', checkSheets);
  console.log(dryRun ? 'Dry run complete (no writes).' : 'Done.');
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await sql.end({ timeout: 5 });
  });
