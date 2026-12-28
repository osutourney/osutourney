// Publishes the contracts for consumers that are not TypeScript:
//   packages/contracts/schema/messages.schema.json   queue jobs, commands, realtime envelope
//   packages/contracts/schema/openapi.json           the typed read endpoints and their views
// Run after building contracts. `--check` fails when the committed files are out of date.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = (file) => new URL(`../packages/contracts/dist/${file}`, import.meta.url);
// index first: published-contracts reads schemas declared in it.
await import(dist('index.js'));
const { publishedContracts } = await import(dist('published-contracts.js'));
const { toJsonSchema } = await import(dist('json-schema.js'));

const { views, messages, endpoints } = publishedContracts();
const convert = (schemas) =>
  Object.fromEntries(Object.entries(schemas).map(([name, schema]) => [name, toJsonSchema(schema)]));

const pageMeta = {
  type: 'object',
  properties: Object.fromEntries(['page', 'limit', 'total', 'pages'].map((key) => [key, { type: 'integer' }])),
  required: ['page', 'limit', 'total', 'pages'],
};

function responseSchema({ view, shape }) {
  const item = { $ref: `#/components/schemas/${view}` };
  if (shape === 'one' || shape === 'maybe') return item;
  const array = { type: 'array', items: item };
  if (shape === 'array') return array;
  const page = { type: 'object', properties: { items: array, meta: pageMeta }, required: ['items', 'meta'] };
  return { anyOf: [array, page] };
}

function operation(endpoint) {
  const inPath = [...endpoint.path.matchAll(/\{(\w+)\}/g)].map(([, name]) => ({
    name, in: 'path', required: true, schema: { type: 'integer' },
  }));
  const scope = endpoint.query
    ? [{ name: endpoint.query, in: 'query', required: true, schema: { type: 'integer' } }]
    : [];
  const paging = endpoint.shape === 'list'
    ? ['page', 'limit'].map((name) => ({ name, in: 'query', required: false, schema: { type: 'integer', minimum: 1 } }))
    : [];
  const ok = { description: 'OK', content: { 'application/json': { schema: responseSchema(endpoint) } } };
  if (endpoint.shape === 'maybe') ok.description = 'The body is empty when there is none.';
  return { get: { parameters: [...inPath, ...scope, ...paging], responses: { 200: ok } } };
}

const outputs = {
  'messages.schema.json': {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    title: 'OsuTourney messages between processes',
    $defs: convert(messages),
  },
  'openapi.json': {
    openapi: '3.1.0',
    info: {
      title: 'OsuTourney typed reads',
      version: '1',
      description: 'Only the declared fields are promised; responses may carry more.',
    },
    security: [{ bearer: [] }],
    paths: Object.fromEntries(endpoints.map((endpoint) => [endpoint.path, operation(endpoint)])),
    components: {
      securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } },
      schemas: convert(views),
    },
  },
};

const check = process.argv.includes('--check');
const outDir = join(root, 'packages/contracts/schema');
const stale = [];
if (!check) mkdirSync(outDir, { recursive: true });
for (const [name, content] of Object.entries(outputs)) {
  const file = join(outDir, name);
  const text = `${JSON.stringify(content, null, 2)}\n`;
  if (!check) writeFileSync(file, text);
  else if (read(file) !== text) stale.push(name);
}

function read(file) {
  try {
    return readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

if (stale.length) {
  console.error(`Out of date: ${stale.join(', ')}. Run pnpm contracts:generate and commit the result.`);
  process.exit(1);
}
console.log(`Contract schemas ${check ? 'in sync' : 'written'} (${endpoints.length} endpoints, ${Object.keys(messages).length} messages).`);
