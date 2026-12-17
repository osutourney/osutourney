/**
 * Ops smoke against `@osutourney/autoreferee` (BANCHO_FAKE=0 + credentials).
 * CI keeps FakeIRC unit tests — do not run this in Actions with secrets.
 *
 * Exit codes:
 *   0 — IRC connect + create/invite/close OK
 *   1 — missing env / BANCHO_FAKE not 0 / runtime error
 *   2 — expected soft failure (document; e.g. Bancho rate limit)
 *
 * Usage:
 *   BANCHO_FAKE=0 BANCHO_USERNAME=... BANCHO_PASSWORD=... bun scripts/bancho-smoke.ts
 *
 * Full Qual/FM/score path: packages/autoreferee/examples/local-smoke with fake:false
 * plus host OSU_CLIENT_* (see docs/operations/local-smoke.md).
 */
import { createBanchoIrcClient } from '../packages/autoreferee/dist/index.js';

async function main() {
  const fake = process.env.BANCHO_FAKE;
  if (fake === '1' || fake === 'true' || fake === 'TRUE') {
    console.error('FAIL: Set BANCHO_FAKE=0 for real IRC smoke');
    process.exit(1);
  }
  if (!process.env.BANCHO_USERNAME || !process.env.BANCHO_PASSWORD) {
    console.error('FAIL: BANCHO_USERNAME and BANCHO_PASSWORD required');
    process.exit(1);
  }

  // Build package first if needed
  try {
    await import('../packages/autoreferee/dist/index.js');
  } catch {
    console.error('FAIL: build autoreferee first: pnpm --filter @osutourney/autoreferee build');
    process.exit(1);
  }

  const irc = await createBanchoIrcClient({
    username: process.env.BANCHO_USERNAME,
    password: process.env.BANCHO_PASSWORD,
    fake: false,
  });

  try {
    await irc.connect();
    console.log('OK connected');

    const created = await irc.createMultiLobby(`OT smoke ${Date.now()}`);
    console.log('OK created', created.url ?? created.channel);

    const inviteTarget = process.env.BANCHO_SMOKE_INVITE ?? process.env.BANCHO_USERNAME!;
    await irc.invitePlayer(created.channel, inviteTarget);
    console.log('OK invite', inviteTarget);

    const addrefTarget = process.env.BANCHO_SMOKE_ADDREF ?? inviteTarget;
    await irc.addref(created.channel, addrefTarget);
    console.log('OK addref', addrefTarget);

    const inspected = await irc.inspectLobbyReady(created.channel);
    console.log('OK inspect', inspected);

    await irc.closeLobby(created.channel);
    console.log('OK closed');
    await irc.disconnect();
    console.log('PASS bancho IRC smoke');
    process.exit(0);
  } catch (error) {
    const msg = String(error);
    console.error('FAIL', msg);
    try {
      await irc.disconnect();
    } catch {
      // ignore
    }
    // Soft Bancho flakiness (timeouts / empty fetch) — ops may retry
    if (/timeout|ECONNRESET|rate.?limit/i.test(msg)) {
      process.exit(2);
    }
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
