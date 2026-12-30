/**
 * Fail if packages/autoreferee/src/score/from-contracts.ts drifts from its sources.
 *
 *   pnpm autoreferee:check-helpers
 */
import { readFileSync } from 'node:fs';
import { generatedHelpers, generatedPath } from './lib/autoreferee-helpers';

if (readFileSync(generatedPath, 'utf8') !== generatedHelpers()) {
  console.error('Drift detected: packages/autoreferee/src/score/from-contracts.ts is out of sync.');
  console.error('Run: pnpm autoreferee:codegen-helpers');
  process.exit(1);
}

console.log('OK: from-contracts.ts matches its sources');
