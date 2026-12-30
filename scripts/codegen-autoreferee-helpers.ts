/**
 * Generate the internal score-helper copy in packages/autoreferee.
 *
 *   pnpm autoreferee:codegen-helpers
 */
import { writeFileSync } from 'node:fs';
import { generatedHelpers, generatedPath } from './lib/autoreferee-helpers';

writeFileSync(generatedPath, generatedHelpers());
console.log(`Wrote ${generatedPath}`);
