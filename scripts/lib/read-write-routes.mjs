// Reads the write routes of apps/api from its controllers, with the contract that validates each
// body. The published document follows the code instead of a list kept by hand.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

const VERBS = { Post: 'post', Put: 'put', Patch: 'patch', Delete: 'delete' };

function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return files(join(dir, entry.name));
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts') ? [join(dir, entry.name)] : [];
  });
}

const decorators = (node) => (ts.canHaveDecorators(node) ? ts.getDecorators(node) ?? [] : [])
  .map((decorator) => decorator.expression)
  .filter(ts.isCallExpression)
  .map((call) => ({ name: call.expression.getText(), args: call.arguments }));

/** A route the reader cannot follow must stop the build, not be published wrong. */
function literal(node) {
  if (!node) return '';
  if (ts.isStringLiteralLike(node)) return node.text;
  throw new Error(`Route path is not a plain string: ${node.getText()}`);
}

/** Name of the multipart field a `FileInterceptor('name')` reads. */
function uploadField(method) {
  let field = null;
  visit(method, (node) => {
    if (ts.isCallExpression(node) && /^Files?Interceptor$/.test(node.expression.getText())) field = literal(node.arguments[0]);
  });
  return field;
}

function visit(node, fn) {
  fn(node);
  ts.forEachChild(node, (child) => visit(child, fn));
}

/**
 * How the handler checks its body: `<schema>.parse(x)` or `parseBody(<schema>, x)` where `x` comes
 * from the body, directly, through a local copy or through a private method of the controller.
 */
function parses(method, bodyName, methods, seen = new Set()) {
  const names = new Set([bodyName]);
  const mentions = (node) => {
    let hit = false;
    visit(node, (child) => { if (ts.isIdentifier(child) && names.has(child.text)) hit = true; });
    return hit;
  };
  const found = [];
  visit(method.body, (node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer
      && !ts.isCallExpression(node.initializer) && mentions(node.initializer)) names.add(node.name.text);
    if (!ts.isCallExpression(node)) return;
    const callee = node.expression;
    if (ts.isIdentifier(callee) && callee.text === 'parseBody') {
      const [schema, argument] = node.arguments;
      if (mentions(argument)) found.push({ schema: schema.getText(), serverFields: serverFields(argument, names) });
      return;
    }
    if (!ts.isPropertyAccessExpression(callee)) return;
    if (['parse', 'safeParse'].includes(callee.name.text)) {
      const [argument] = node.arguments;
      if (argument && mentions(argument)) {
        found.push({ schema: callee.expression.getText(), serverFields: serverFields(argument, names) });
      }
      return;
    }
    if (callee.expression.kind !== ts.SyntaxKind.ThisKeyword) return;
    const helper = methods.get(callee.name.text);
    const index = node.arguments.findIndex((argument) => ts.isIdentifier(argument) && names.has(argument.text));
    if (!helper || index < 0 || seen.has(helper)) return;
    seen.add(helper);
    found.push(...parses(helper, helper.parameters[index].name.getText(), methods, seen));
  });
  return found;
}

/** Keys the server writes over the body (`{ ...body, edition_id }`): the client need not send them. */
function serverFields(argument, names) {
  const keys = [];
  visit(argument, (node) => {
    if (!ts.isObjectLiteralExpression(node)) return;
    for (const property of node.properties) {
      if (ts.isSpreadAssignment(property) || !property.name) continue;
      const own = property.name.getText();
      const value = ts.isPropertyAssignment(property) ? property.initializer.getText() : own;
      if (![...names].some((name) => new RegExp(`\\b${name}\\b`).test(value))) keys.push(own);
    }
  });
  return keys;
}

export function readWriteRoutes(apiSrc) {
  const routes = [];
  for (const file of files(apiSrc)) {
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    visit(source, (node) => {
      if (!ts.isClassDeclaration(node)) return;
      const controller = decorators(node).find((d) => d.name === 'Controller');
      if (!controller) return;
      const base = literal(controller.args[0]);
      const methods = new Map(node.members.filter(ts.isMethodDeclaration).map((m) => [m.name.getText(), m]));
      for (const method of methods.values()) {
        for (const decorator of decorators(method)) {
          const verb = VERBS[decorator.name];
          if (!verb) continue;
          // `@Post(['a', 'b'])` answers on both.
          const [argument] = decorator.args;
          const aliases = argument && ts.isArrayLiteralExpression(argument) ? [...argument.elements] : [argument];
          const body = method.parameters.find((p) => decorators(p).some((d) => d.name === 'Body'));
          const status = decorators(method).find((d) => d.name === 'HttpCode')?.args[0];
          for (const alias of aliases) {
            const path = `/${[base, literal(alias)].join('/')}`
              .replace(/\/+/g, '/').replace(/(.)\/$/, '$1').replace(/:(\w+)/g, '{$1}');
            routes.push({
              verb,
              path,
              upload: uploadField(method),
              status: status ? status.getText() : null,
              body: body ? body.name.getText() : null,
              parses: body ? parses(method, body.name.getText(), methods) : [],
              where: `${file.replace(/\\/g, '/').split('/src/')[1]}:${method.name.getText()}`,
            });
          }
        }
      }
    });
  }
  return routes;
}

/** The zod schema an expression such as `fooSchema.shape.bar.partial()` stands for. */
export function resolveSchema(expression, contracts) {
  const [name, ...steps] = expression.split('.');
  let schema = contracts[name];
  for (const step of steps) {
    if (!schema) return undefined;
    schema = step.endsWith('()') ? schema[step.slice(0, -2)]() : schema[step];
  }
  return schema;
}
