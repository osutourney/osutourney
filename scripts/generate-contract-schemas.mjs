// Publishes the contracts for consumers that are not TypeScript:
//   packages/contracts/schema/messages.schema.json   queue jobs, commands, realtime envelope
//   packages/contracts/schema/openapi.json           the typed read endpoints with their views, and
//                                                    every write route of apps/api with its body
// Run after building apps/api dependencies. `--check` fails when the committed files are out of date.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inferWriteResponses } from './lib/infer-write-responses.mjs';
import { readWriteRoutes, resolveSchema } from './lib/read-write-routes.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = (file) => new URL(`../packages/contracts/dist/${file}`, import.meta.url);
// index first: published-contracts reads schemas declared in it.
const contracts = await import(dist('index.js'));
const { publishedContracts, undescribedWrites, writeResponseViews } = await import(dist('published-contracts.js'));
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

/** Routes whose body is defined by whoever calls them, not by this platform. */
const FOREIGN_BODIES = { '/discord/interactions': 'A Discord interaction, signed by Discord.' };

function bodySchema({ parses, where }) {
  const schemas = parses.map(({ schema, serverFields }) => {
    const found = resolveSchema(schema, contracts);
    if (!found) throw new Error(`${where}: ${schema} is not exported by @osutourney/contracts`);
    const out = toJsonSchema(found);
    for (const key of serverFields) delete out.properties?.[key];
    const required = out.required?.filter((key) => !serverFields.includes(key));
    if (required) out.required = required;
    if (required && !required.length) delete out.required;
    return out;
  });
  return schemas.length === 1 ? schemas[0] : { anyOf: schemas };
}

function requestBody(route) {
  if (route.upload) {
    const fields = route.parses.length ? bodySchema(route) : { type: 'object' };
    const file = { type: 'string', format: 'binary' };
    const schema = { ...fields, properties: { ...fields.properties, [route.upload]: file } };
    return { content: { 'multipart/form-data': { schema } } };
  }
  if (!route.body) return undefined;
  const foreign = FOREIGN_BODIES[route.path];
  if (foreign) return { description: foreign, content: { 'application/json': { schema: { type: 'object' } } } };
  if (!route.parses.length) {
    throw new Error(`${route.where}: the body is not checked against a schema of @osutourney/contracts`);
  }
  const schema = bodySchema(route);
  return { required: Boolean(schema.required), content: { 'application/json': { schema } } };
}

const pathParameters = (path) => [...path.matchAll(/\{(\w+)\}/g)].map(([, name]) => ({
  name, in: 'path', required: true, schema: { type: /id$/i.test(name) ? 'integer' : 'string' },
}));

/** The declared view, else the type the handler returns. A route with neither fails the build. */
function writeResponse(route, inferred) {
  const key = `${route.verb} ${route.path}`;
  const view = writeResponseViews[key];
  const json = (schema) => ({ description: 'Done', content: { 'application/json': { schema } } });
  if (view) {
    if (!views[view]) throw new Error(`${key}: there is no view named ${view}`);
    declared.delete(key);
    return json({ $ref: `#/components/schemas/${view}` });
  }
  if (undescribedWrites[key]) {
    declared.delete(key);
    return { description: undescribedWrites[key] };
  }
  if (inferred.kind === 'empty') return { description: 'No body' };
  if (inferred.kind === 'typed') return json(inferred.schema);
  throw new Error(`${route.where}: the response of ${key} has no type; declare it in published-contracts.ts`);
}

function writeOperation(route, path, inferred) {
  const body = requestBody(route);
  const status = route.status ?? (route.verb === 'post' ? '201' : '200');
  return {
    parameters: pathParameters(path),
    ...(body ? { requestBody: body } : {}),
    responses: { [/^\d+$/.test(status) ? status : 'default']: writeResponse(route, inferred) },
  };
}

/** Reads and writes of one URL share a path item, whatever each side calls its parameters. */
/** Declarations still to be matched with a route: what is left over names one that is gone. */
const declared = new Set([...Object.keys(writeResponseViews), ...Object.keys(undescribedWrites)]);

function paths() {
  const out = Object.fromEntries(endpoints.map((endpoint) => [endpoint.path, operation(endpoint)]));
  const shape = (path) => path.replace(/\{\w+\}/g, '{}');
  const known = new Map(Object.keys(out).map((path) => [shape(path), path]));
  const routes = readWriteRoutes(join(root, 'apps/api/src'))
    .sort((a, b) => `${a.path} ${a.verb}`.localeCompare(`${b.path} ${b.verb}`, 'en'));
  const responses = inferWriteResponses(join(root, 'apps/api'), routes);
  for (const route of routes) {
    const path = known.get(shape(route.path)) ?? route.path;
    known.set(shape(path), path);
    out[path] ??= {};
    if (out[path][route.verb]) throw new Error(`${route.where}: ${route.verb} ${path} is declared twice`);
    out[path][route.verb] = writeOperation(route, path, responses.get(route.where));
  }
  return out;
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
      title: 'OsuTourney API',
      version: '1',
      description: 'Reads: only the declared fields are promised; responses may carry more. '
        + 'Writes: the request body each route accepts and what it answers, either a view or the type '
        + 'the code returns (which changes with it, and shows up as a diff of this file).',
    },
    security: [{ bearer: [] }],
    paths: paths(),
    components: {
      securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } },
      schemas: convert(views),
    },
  },
};

if (declared.size) throw new Error(`No such write route: ${[...declared].join(', ')}`);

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
const writes = Object.values(outputs['openapi.json'].paths).flatMap((item) => Object.keys(item)).filter((verb) => verb !== 'get');
console.log(`Contract schemas ${check ? 'in sync' : 'written'} (${endpoints.length} reads, ${writes.length} writes, ${Object.keys(messages).length} messages).`);
