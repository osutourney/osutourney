import {
  SITE_COMPONENTS_LIBRARY, SITE_TEMPLATE_KEYS, SITE_TEMPLATE_LIBRARY, type SiteTemplateKey,
} from '@osutourney/contracts';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** `edition:teams` → `src/edition/teams.bbx`. Same path from `src` and from `dist`. */
const fileOf = (key: SiteTemplateKey) =>
  fileURLToPath(new URL(`../src/${key === SITE_TEMPLATE_LIBRARY ? 'components' : key.replace(':', '/')}.bbx`, import.meta.url));

/**
 * The sheets shipped with the code, read from their `.bbx` files. The site never renders these
 * directly: the API copies them to `site_templates`, where `/ops` edits them.
 */
export function readFactoryTemplates(): Record<SiteTemplateKey, string> {
  return Object.fromEntries(
    SITE_TEMPLATE_KEYS.map((key) => [key, readFileSync(fileOf(key), 'utf8').replace(/\r\n/g, '\n')]),
  ) as Record<SiteTemplateKey, string>;
}

/** bbxlang `components` option with a library source. */
export const siteComponents = (library: string): Record<string, string> => ({ [SITE_COMPONENTS_LIBRARY]: library });
