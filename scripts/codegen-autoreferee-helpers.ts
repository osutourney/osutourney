/**
 * Generate the internal score-helper copy in packages/autoreferee from the
 * sibling package packages/contracts. The autoreferee engine has no contracts
 * dependency, so this generated copy keeps it self-contained.
 *
 *   bun scripts/codegen-autoreferee-helpers.ts
 *   pnpm autoreferee:codegen-helpers
 */
import { readFileSync, writeFileSync } from 'node:fs';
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

writeFileSync(dest, `${banner}\n${body}`);
console.log(`Wrote ${dest}`);
