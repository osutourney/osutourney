import fs from 'node:fs';
import path from 'node:path';

const dir = path.resolve('src');

// Ensure index exports idSchema and aliases uuidSchema → idSchema
let index = fs.readFileSync(path.join(dir, 'index.ts'), 'utf8');
index = index.replace(
  /const uuidSchema = z\.string\(\)\.uuid\(\);/,
  `/** Domain entity id (bigint identity). Accepts number or numeric string. */
export const idSchema = z.coerce.number().int().positive();
const uuidSchema = idSchema;`,
);
index = index.replace(
  /\/\*\* Site public refs: UUID \(internal\) or numeric `sid`\. \*\/\nexport const publicIdRefSchema = z\.union\(\[\n  uuidSchema,\n  z\.string\(\)\.regex\(\/\\^\\d\{1,18\}\$\/\),\n\]\);/,
  `/** Public entity id (numeric). */
export const publicIdRefSchema = idSchema;`,
);
index = index.replace(
  /edition_id: z\.string\(\)\.uuid\(\)\.optional\(\),\n  lobby_id: z\.string\(\)\.uuid\(\)\.optional\(\),\n  room: z\.string\(\)\.regex\(\/\^\(edition\|lobby\|bracket-node\|match\|team-workspace\|team-sheet\|team\|user\|round\|mappool\|reveal\):\[0-9a-f-\]\+\$\/i\)\.optional\(\),/,
  `edition_id: idSchema.optional(),
  lobby_id: idSchema.optional(),
  room: z.string().regex(/^(edition|lobby|bracket-node|match|team-workspace|team-sheet|team|user|round|mappool|reveal):\\d+$/i).optional(),`,
);
index = index.replace(
  /event_id: z\.string\(\)\.uuid\(\),/,
  `event_id: z.string().min(1),`,
);
index = index.replace(
  /job_run_id: z\.string\(\)\.uuid\(\)\.optional\(\),/,
  `job_run_id: idSchema.optional(),`,
);
fs.writeFileSync(path.join(dir, 'index.ts'), index);

for (const f of ['competition.ts', 'features.ts', 'platform-features.ts', 'dashboard.ts']) {
  let s = fs.readFileSync(path.join(dir, f), 'utf8');
  if (/const uuid = z\.string\(\)\.uuid\(\);/.test(s)) {
    s = s.replace(
      /const uuid = z\.string\(\)\.uuid\(\);/,
      `import { idSchema } from './index.js';\nconst uuid = idSchema;`,
    );
  }
  s = s.replace(/z\.string\(\)\.uuid\(\)/g, 'idSchema');
  // dashboard may need idSchema import
  if (f === 'dashboard.ts' && s.includes('idSchema') && !s.includes("from './index.js'") && !s.includes('export const idSchema')) {
    // dashboard already imports from zod only — import idSchema from index would cycle.
    // Define locally instead.
    if (!s.includes('idSchema')) {
      /* noop */
    } else if (!/const idSchema|import \{[^}]*idSchema/.test(s)) {
      s = s.replace(
        /import \{ z \} from 'zod';/,
        `import { z } from 'zod';\n\nconst idSchema = z.coerce.number().int().positive();`,
      );
    }
  }
  if (f === 'dashboard.ts') {
    s = s.replace(
      /const publicIdRef = z\.union\(\[\s*z\.string\(\)\.uuid\(\),\s*z\.string\(\)\.regex\(\/\\^\\d\{1,18\}\$\/\),\s*\]\);/,
      'const publicIdRef = idSchema;',
    );
    // After uuid→idSchema replace, publicIdRef might still be union of idSchema
    s = s.replace(
      /const publicIdRef = z\.union\(\[\s*idSchema,\s*z\.string\(\)\.regex\(\/\\^\\d\{1,18\}\$\/\),\s*\]\);/,
      'const publicIdRef = idSchema;',
    );
    if (!/const idSchema = /.test(s)) {
      s = s.replace(
        /import \{ z \} from 'zod';/,
        `import { z } from 'zod';\n\nconst idSchema = z.coerce.number().int().positive();`,
      );
    }
  }
  // Fix circular import in competition/features/platform — use local idSchema instead
  if (['competition.ts', 'features.ts', 'platform-features.ts'].includes(f)) {
    s = s.replace(
      /import \{ idSchema \} from '\.\/index\.js';\nconst uuid = idSchema;/,
      `const idSchema = z.coerce.number().int().positive();\nconst uuid = idSchema;`,
    );
  }
  fs.writeFileSync(path.join(dir, f), s);
  console.log('updated', f);
}
console.log('done');
