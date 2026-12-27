import 'reflect-metadata';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, MODULE_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { describe, expect, it } from 'vitest';
import { AppModule } from './app.module.js';

type Class = { name: string; prototype: Record<string, unknown> };
type Route = { method: string; segments: string[]; owner: string };

/** Every route in registration order: modules as imported (depth first), then controllers. */
function routesOf(root: unknown): Route[] {
  const seen = new Set<unknown>();
  const controllers: Class[] = [];
  const visit = (entry: unknown, own: boolean) => {
    const module = (entry as { module?: unknown })?.module ?? entry;
    if (!module || seen.has(module)) return;
    if (own) for (const child of Reflect.getMetadata(MODULE_METADATA.IMPORTS, module as object) ?? []) visit(child, false);
    seen.add(module);
    controllers.push(...(Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, module as object) ?? []));
  };
  visit(root, true);
  return controllers.flatMap((controller) => {
    const base = String(Reflect.getMetadata(PATH_METADATA, controller) ?? '');
    return Object.getOwnPropertyNames(controller.prototype).flatMap((name) => {
      const handler = Object.getOwnPropertyDescriptor(controller.prototype, name)?.value;
      if (typeof handler !== 'function') return [];
      const path = Reflect.getMetadata(PATH_METADATA, handler);
      if (path === undefined) return [];
      const method = RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler)]!;
      return [{ method, segments: `${base}/${path}`.split('/').filter(Boolean), owner: `${controller.name}.${name}` }];
    });
  });
}

/** `a` answers every request meant for `b`, whose path is more specific. */
const shadows = (a: Route, b: Route) =>
  a.method === b.method
  && a.segments.length === b.segments.length
  && a.segments.every((segment, i) => segment.startsWith(':') || segment === b.segments[i])
  && a.segments.some((segment, i) => segment.startsWith(':') && !b.segments[i]!.startsWith(':'));

describe('route order', () => {
  const routes = routesOf(AppModule);

  it('finds the routes', () => {
    expect(routes.length).toBeGreaterThan(300);
  });

  it('never registers a `:param` route before a fixed one it would swallow', () => {
    const swallowed = routes.flatMap((route, i) =>
      routes.slice(0, i).filter((earlier) => shadows(earlier, route))
        .map((earlier) => `${route.owner} is unreachable behind ${earlier.owner}`));
    expect(swallowed).toEqual([]);
  });
});
