#!/usr/bin/env node
// Architecture boundaries. Existing debt lives in boundaries-baseline.json and may only shrink.
// The phases that pay it off are in docs/architecture/decoupling-plan.md.
//   node scripts/check-boundaries.mjs            check (CI)
//   node scripts/check-boundaries.mjs --update   record debt that went down
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const baselinePath = join(root, 'scripts', 'boundaries-baseline.json');
const MAX_LINES = 700;

/** The one module that writes each table. Everyone else calls a use case of that module. */
/** The one module that writes each table, as `packages/database/src/owners` declares it. Everyone else calls a use case of that module. */
const TABLE_OWNERS = Object.fromEntries(
  readdirSync(join(root, 'packages/database/src/owners')).map((file) => [
    file.replace(/\.ts$/, ''),
    [...readFileSync(join(root, 'packages/database/src/owners', file), 'utf8').matchAll(/export \{([^}]*)\}/g)]
      .flatMap(([, names]) => names.split(',').map((name) => name.trim()).filter(Boolean)),
  ]),
);

const ownerOf = new Map(
  Object.entries(TABLE_OWNERS).flatMap(([owner, tables]) => tables.map((table) => [table, owner])),
);

/** Reporting modules (operations is the admin panel): reading across owners is what they are for. They write none of it. */
const READ_MODULES = new Set(['catalogs', 'stats', 'ratings', 'operations']);

/** Platform packages any feature may depend on. Every other feature dependency is debt. */
const SHARED_FEATURES = new Set(['audit', 'jobs']);

const DATABASE_HANDLE = /\b(?:db|dbRead|dbWrite)\??:\s*(?:Pick<)?Database\b|:\s*DbPair\b/g;
// Type-only imports (view conformance checks) query nothing.
const ROOT_LOGIC = /^(?:export\s+)?(?:default\s+)?(?:(?:async\s+)?function|class|const|let)\s/gm;
const DRIZZLE_IMPORT = /^(?:import|export)\s+(?!type\b)[^;]*?from ['"](?:drizzle-orm|@osutourney\/database(?:\/[\w-]+)?)['"]/gm;
const RAW_SQL = /\bsql(?:<[^>]*>)?`/g;
const INFRA_IMPORT = /from ['"](?:(?:drizzle-orm|@osutourney\/database|@nestjs\/|ioredis|bullmq)[^'"]*|(?:\.\.\/)+infrastructure\/[^'"]*)['"]/g;
const APP_IMPORT = /from ['"](?:@osutourney\/(?:api|ws|worker|bancho|web|referee)|(?:\.\.\/)+(?:apps\/)?(?:api|ws|worker|bancho|web|referee)\/src)(?:\/[^'"]*)?['"]/g;
const TABLE_WRITE = /\.(?:insert|update|delete)\(\s*(?:schema\.)?(\w+)\s*\)/g;

/** Tables a file imports as values. */
function tableImports(source) {
  const tables = [];
  for (const [, names] of source.matchAll(/^import\s+(?!type\b)\{([^}]*)\}\s+from\s+['"]@osutourney\/database(?:\/[\w-]+)?['"]/gm)) {
    for (const name of names.split(',').map((part) => part.trim())) {
      const table = name.split(' ')[0];
      if (ownerOf.has(table)) tables.push(table);
    }
  }
  return tables;
}

/** A dependency between two features, as their package.json declares it. */
function featureDependencies() {
  const manifests = execFileSync('git', ['ls-files', 'packages/features/*/package.json'], { cwd: root, encoding: 'utf8' })
    .split('\n')
    .filter(Boolean)
    .map((file) => JSON.parse(readFileSync(join(root, file), 'utf8')));
  const features = new Set(manifests.map((manifest) => manifest.name));
  return manifests.flatMap((manifest) => Object.keys(manifest.dependencies ?? {})
    .filter((name) => features.has(name) && !SHARED_FEATURES.has(name.replace('@osutourney/', '')))
    .map((name) => `feature-dep ${manifest.name.replace('@osutourney/', '')}>${name.replace('@osutourney/', '')}`));
}

/** Table objects or query operators: apps ask a feature for data instead of querying. */
function queryImports(source) {
  let count = 0;
  for (const [, names, from] of source.matchAll(/^import\s+(?!type\b)\{([^}]*)\}\s+from\s+['"](drizzle-orm|@osutourney\/database(?:\/[\w-]+)?)['"]/gm)) {
    const values = names.split(',').map((name) => name.trim()).filter((name) => name && !name.startsWith('type '));
    count += values.filter((name) => from === 'drizzle-orm' || ownerOf.has(name.split(' ')[0])).length;
  }
  return count;
}

function sourceFiles() {
  return execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'apps', 'packages'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  })
    .split('\n')
    .filter((file) => /\.tsx?$/.test(file) && !/\.(test|spec|fixture)\.tsx?$/.test(file) && !file.endsWith('.d.ts'))
    .filter((file) => existsSync(join(root, file)));
}

function moduleOf(file) {
  const parts = file.split('/');
  if (parts[0] === 'apps') return `app:${parts[1]}`;
  return parts[1] === 'features' ? parts[2] : parts[1];
}

/** Groups of web features that reach each other through their imports: none can change alone. */
function webFeatureCycles() {
  const base = 'apps/web/src/features/';
  const imports = new Map();
  for (const file of sourceFiles().filter((name) => name.startsWith(base))) {
    const feature = file.slice(base.length).split('/')[0];
    const seen = imports.get(feature) ?? new Set();
    imports.set(feature, seen);
    for (const [, alias, relative] of readFileSync(join(root, file), 'utf8').matchAll(/from ['"](?:@\/features\/([\w-]+)\/|\.\.\/(?:\.\.\/)*([\w-]+)\/)/g)) {
      const other = alias ?? relative;
      if (other !== feature && existsSync(join(root, base, other))) seen.add(other);
    }
  }
  const reaches = (from, to, visited = new Set()) => [...imports.get(from) ?? []].some((next) => {
    if (next === to) return true;
    if (visited.has(next)) return false;
    visited.add(next);
    return reaches(next, to, visited);
  });
  const cycles = new Set();
  for (const feature of imports.keys()) {
    if (!reaches(feature, feature)) continue;
    cycles.add([...imports.keys()].filter((other) => other === feature || (reaches(feature, other) && reaches(other, feature))).sort().join(','));
  }
  return [...cycles];
}

function collect() {
  const found = {};
  const add = (key, count = 1) => {
    if (count > 0) found[key] = (found[key] ?? 0) + count;
  };

  for (const file of sourceFiles()) {
    const source = readFileSync(join(root, file), 'utf8');
    const module = moduleOf(file);

    if (/^packages\/features\/[^/]+\/src\/(domain|application)\//.test(file)) {
      add(`layer ${file}`, source.match(INFRA_IMPORT)?.length ?? 0);
    }
    // Logic at the package root would escape the layer rule.
    if (/^packages\/features\/[^/]+\/src\/index\.ts$/.test(file)) {
      add(`index-logic ${file}`, source.match(ROOT_LOGIC)?.length ?? 0);
    }
    if (file.startsWith('packages/features/')) {
      add(`env ${file}`, source.match(/process\.env\b/g)?.length ?? 0);
    }
    add(`app-import ${file}`, source.match(APP_IMPORT)?.length ?? 0);
    if (file.startsWith('apps/')) add(`app-query ${file}`, queryImports(source));

    // Counted per module, so moving code inside one does not look like new debt.
    if (module !== 'database' && !READ_MODULES.has(module)) {
      for (const table of new Set(tableImports(source))) {
        if (ownerOf.get(table) !== module) add(`table-read ${module}>${ownerOf.get(table)}.${table}`);
      }
    }
    if (file.startsWith('packages/features/') && !file.includes('/infrastructure/')) {
      add(`db-handle ${module}`, source.match(DATABASE_HANDLE)?.length ?? 0);
      add(`drizzle-outside-infrastructure ${module}`, source.match(DRIZZLE_IMPORT) ? 1 : 0);
      add(`raw-sql ${module}`, source.match(RAW_SQL)?.length ?? 0);
    }
    // Server processes: web and referee read their build-time public variables directly.
    if (/^apps\/(api|ws|worker|bancho)\//.test(file)) {
      add(`app-repository ${module}`, source.match(/new Drizzle\w+\(/g)?.length ?? 0);
      add(`app-env ${module}`, source.match(/process\.env\b/g)?.length ?? 0);
      add(`controller-database ${module}`, /\.controller\.ts$/.test(file) ? source.match(/@Inject\(DB_(?:READ|WRITE)\)/g)?.length ?? 0 : 0);
    }
    // Shells compose the app, so they may know features; so may everyone know the platform ones.
    if (/^apps\/web\/src\/(components|lib|hooks)\//.test(file) && !file.startsWith('apps/web/src/components/shells/')) {
      add('web-shared-imports-feature web', source.match(/from ['"]@\/features\/(?!(?:i18n|auth|realtime)\/)/g)?.length ?? 0);
    }

    if (module !== 'database') {
      for (const [, table] of source.matchAll(TABLE_WRITE)) {
        const owner = ownerOf.get(table);
        if (owner && owner !== module) add(`table-write ${table} ${file}`);
      }
    }

    const lines = source.split('\n').length;
    if (lines > MAX_LINES) add(`file-size ${file}`, lines);
  }
  for (const dependency of featureDependencies()) add(dependency);
  for (const cycle of webFeatureCycles()) add(`web-feature-cycle ${cycle}`);
  return found;
}

/** Tables declared in the schema but missing above would escape the ownership rule. */
function unownedTables() {
  const files = execFileSync('git', ['ls-files', 'packages/database/src/schema'], { cwd: root, encoding: 'utf8' });
  return files
    .split('\n')
    .filter(Boolean)
    .flatMap((file) => [...readFileSync(join(root, file), 'utf8').matchAll(/export const (\w+) = pgTable/g)])
    .map(([, table]) => table)
    .filter((table) => !ownerOf.has(table));
}

const HINTS = {
  layer: 'domain/ and application/ depend on ports; put the adapter in infrastructure/ and inject it',
  'web-feature-cycle': 'web features must not import each other in a circle: move the shared piece to lib/ or components/',
  'index-logic': 'a feature index only re-exports; put the code in domain/, application/ or infrastructure/',
  env: 'features receive configuration from their caller (@osutourney/config)',
  'app-import': 'apps never import each other; share through a package',
  'app-query': 'put the query in the feature that reads it and call that',
  'table-write': 'call a use case of the module that owns the table',
  'file-size': `keep files under ${MAX_LINES} lines; split by responsibility`,
  'table-read': 'ask the module that owns the table for a read, or take it through a port',
  'feature-dep': 'depend on a port the app wires up, not on another feature',
  'db-handle': 'take a port; the Database stays in infrastructure/',
  'drizzle-outside-infrastructure': 'queries live in infrastructure/',
  'raw-sql': 'SQL lives in infrastructure/',
  'app-repository': 'ask the feature for a factory instead of building its repository',
  'app-env': 'read configuration through @osutourney/config',
  'controller-database': 'inject a service or use case, not the database',
  'web-shared-imports-feature': 'shared components, lib and hooks do not know features; move the piece into its feature',
};

const update = process.argv.includes('--update');
const found = collect();
const baseline = existsSync(baselinePath) ? JSON.parse(readFileSync(baselinePath, 'utf8')) : null;
const worse = baseline ? Object.entries(found).filter(([key, count]) => count > (baseline[key] ?? 0)) : [];
const better = baseline ? Object.entries(baseline).filter(([key, count]) => (found[key] ?? 0) < count) : [];
const unowned = unownedTables();

if (unowned.length > 0) {
  console.error(`Tables without an owner in check-boundaries.mjs: ${unowned.join(', ')}`);
  process.exit(1);
}
if (worse.length > 0) {
  console.error('New coupling:');
  for (const [key, count] of worse) {
    console.error(`  ${key} (${baseline[key] ?? 0} -> ${count}): ${HINTS[key.split(' ')[0]]}`);
  }
  process.exit(1);
}
if (update || !baseline) {
  const sorted = Object.fromEntries(Object.entries(found).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(baselinePath, `${JSON.stringify(sorted, null, 2)}\n`);
  console.log(`Baseline written: ${Object.keys(sorted).length} entries.`);
} else if (better.length > 0) {
  console.error('Coupling went down. Record it with: pnpm boundaries:update');
  for (const [key, count] of better) console.error(`  ${key} (${count} -> ${found[key] ?? 0})`);
  process.exit(1);
} else {
  const totals = {};
  for (const [key, count] of Object.entries(found)) {
    const kind = key.split(' ')[0];
    totals[kind] = (totals[kind] ?? 0) + count;
  }
  console.log(`Boundaries OK. Known debt: ${Object.entries(totals).map(([kind, count]) => `${kind} ${count}`).join(', ') || 'none'}.`);
}
