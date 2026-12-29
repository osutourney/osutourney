// What each write handler of apps/api returns, read from its TypeScript type, as JSON Schema.
// Needs the packages apps/api depends on to be built: their types are what is described.
import { join } from 'node:path';
import ts from 'typescript';

const MAX_DEPTH = 8;
/** Binary or framework objects: their shape says nothing about the response body. */
const OPAQUE = new Set(['Buffer', 'StreamableFile', 'ReadableStream', 'Uint8Array']);

function program(apiRoot) {
  const { config } = ts.readConfigFile(join(apiRoot, 'tsconfig.json'), ts.sys.readFile);
  const parsed = ts.parseJsonConfigFileContent(config, ts.sys, apiRoot);
  return ts.createProgram(parsed.fileNames, parsed.options);
}

function converter(checker) {
  const has = (type, flags) => (type.flags & flags) !== 0;
  const text = (value) => JSON.stringify(value);

  function union(types, depth, seen) {
    const parts = types.filter((type) => !has(type, ts.TypeFlags.Undefined | ts.TypeFlags.Void));
    const literals = parts.filter((type) => type.isStringLiteral()).map((type) => type.value);
    const booleans = parts.filter((type) => has(type, ts.TypeFlags.BooleanLiteral));
    const rest = parts.filter((type) => !type.isStringLiteral() && !has(type, ts.TypeFlags.BooleanLiteral));
    const schemas = rest.map((type) => convert(type, depth, seen));
    if (literals.length) schemas.push({ type: 'string', enum: literals.sort() });
    if (booleans.length) schemas.push({ type: 'boolean' });
    if (schemas.some((schema) => !Object.keys(schema).length)) return {};
    // Sorted so that the output does not depend on the order the checker met the types.
    const unique = [...new Map(schemas.map((schema) => [text(schema), schema])).entries()]
      .sort(([a], [b]) => a.localeCompare(b, 'en')).map(([, schema]) => schema);
    if (!unique.length) return {};
    return unique.length === 1 ? unique[0] : { anyOf: unique };
  }

  function object(type, depth, seen) {
    const properties = {};
    const required = [];
    for (const property of [...checker.getPropertiesOfType(type)].sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
      if (property.name.startsWith('__@')) continue;
      const own = checker.getTypeOfSymbol(property);
      if (own.getCallSignatures().length) continue;
      properties[property.name] = convert(own, depth + 1, seen);
      const optional = (property.flags & ts.SymbolFlags.Optional) !== 0
        || (own.isUnion() && own.types.some((t) => has(t, ts.TypeFlags.Undefined)));
      if (!optional) required.push(property.name);
    }
    const index = checker.getIndexTypeOfType(type, ts.IndexKind.String);
    return {
      type: 'object',
      ...(Object.keys(properties).length ? { properties } : {}),
      ...(required.length ? { required } : {}),
      ...(index ? { additionalProperties: convert(index, depth + 1, seen) } : {}),
    };
  }

  function convert(type, depth = 0, seen = new Set()) {
    if (has(type, ts.TypeFlags.Any | ts.TypeFlags.Unknown | ts.TypeFlags.TypeParameter)) return {};
    if (has(type, ts.TypeFlags.Null)) return { type: 'null' };
    if (type.isStringLiteral()) return { type: 'string', enum: [type.value] };
    if (type.isNumberLiteral()) return { type: 'number', enum: [type.value] };
    if (has(type, ts.TypeFlags.BooleanLike)) return { type: 'boolean' };
    if (has(type, ts.TypeFlags.StringLike)) return { type: 'string' };
    if (has(type, ts.TypeFlags.NumberLike | ts.TypeFlags.BigIntLike)) return { type: 'number' };
    if (type.isUnion()) return union(type.types, depth, seen);
    const name = type.symbol?.name;
    if (name === 'Date') return { type: 'string', format: 'date-time' };
    if (OPAQUE.has(name) || depth > MAX_DEPTH || seen.has(type)) return {};
    const next = new Set(seen).add(type);
    if (checker.isArrayType(type) || checker.isTupleType(type)) {
      const items = checker.getTypeArguments(type);
      return { type: 'array', items: items.length === 1 ? convert(items[0], depth + 1, next) : union(items, depth + 1, next) };
    }
    return object(type, depth, next);
  }

  return convert;
}

/** Returns `where` (as read-write-routes names a handler) → `{ kind, schema }`. */
export function inferWriteResponses(apiRoot, routes) {
  const compiled = program(apiRoot);
  const checker = compiled.getTypeChecker();
  const convert = converter(checker);
  const out = new Map();
  for (const { where } of routes) {
    const [file, name] = where.split(':');
    const source = compiled.getSourceFile(join(apiRoot, 'src', file).replace(/\\/g, '/'));
    let method;
    const find = (node) => {
      if (ts.isMethodDeclaration(node) && node.name.getText() === name) method = node;
      else ts.forEachChild(node, find);
    };
    if (source) find(source);
    if (!method) throw new Error(`${where}: handler not found`);
    const declared = checker.getReturnTypeOfSignature(checker.getSignatureFromDeclaration(method));
    const type = checker.getAwaitedType(declared) ?? declared;
    // With `@Res` the handler writes the response itself.
    const raw = type.symbol?.name === 'Response';
    if (type.flags & (ts.TypeFlags.Void | ts.TypeFlags.Undefined)) out.set(where, { kind: 'empty' });
    else if (raw || type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) out.set(where, { kind: 'unknown' });
    else out.set(where, { kind: 'typed', schema: convert(type) });
  }
  return out;
}
