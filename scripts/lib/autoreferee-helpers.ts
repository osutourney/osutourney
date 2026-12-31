import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..', '..');
const rules = join(root, 'packages', 'rules', 'src', 'mod-score.ts');
const schemas = join(root, 'packages', 'contracts', 'src', 'fm-rules.ts');

export const generatedPath = join(root, 'packages', 'autoreferee', 'src', 'score', 'from-contracts.ts');

/**
 * The score helpers as the autoreferee engine carries them. It depends on neither package, so
 * the schemas are inlined and the imports of the shared package dropped.
 */
export function generatedHelpers(): string {
  // A Windows checkout has CRLF, which the patterns below would miss.
  const read = (path: string) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
  const body = read(schemas) + '\n' + read(rules)
    .replace(/^import \{ z \} from 'zod';\n/m, '')
    .replace(/^import \{[^}]*\} from '@osutourney\/contracts\/[\w-]+';\n/gm, '');
  return `/**
 * GENERATED — do not edit by hand.
 * Source: packages/rules/src/mod-score.ts and packages/contracts/src/fm-rules.ts
 * Regenerate: pnpm autoreferee:codegen-helpers
 */

${body}`;
}
