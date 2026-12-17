/**
 * Fail if packages/autoreferee/src/score/from-contracts.ts drifts from the
 * sibling contracts package (packages/contracts/src/mod-score.ts).
 *
 *   pnpm autoreferee:check-helpers
 */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const src = join(root, 'packages', 'contracts', 'src', 'mod-score.ts');
const dest = join(root, 'packages', 'autoreferee', 'src', 'score', 'from-contracts.ts');

const body = readFileSync(src, 'utf8');
const banner = `/**
 * GENERATED — do not edit by hand.
 * Source: packages/contracts/src/mod-score.ts (sibling workspace package)
 * Regenerate: pnpm autoreferee:codegen-helpers
 */
`;
const expected = `${banner}\n${body}`;
const current = readFileSync(dest, 'utf8');

if (current !== expected) {
  console.error('Drift detected: packages/autoreferee/src/score/from-contracts.ts is out of sync.');
  console.error('Run: pnpm autoreferee:codegen-helpers');
  process.exit(1);
}

console.log('OK: from-contracts.ts matches the generated copy from packages/contracts/src/mod-score.ts');
