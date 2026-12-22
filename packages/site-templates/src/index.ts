import type { BbxEditionView, BbxTournamentView } from '@osutourney/contracts';
import { EDITION_TEMPLATES, SITE_COMPONENTS, TOURNAMENT_TEMPLATES } from './generated.js';

export { EDITION_TEMPLATES, SITE_COMPONENTS, TOURNAMENT_TEMPLATES };

/** Name of the component library in bbxlang's `components` option. */
export const SITE_COMPONENTS_LIBRARY = 'ot';

/** bbxlang `components` option with the site library. */
export const siteComponents = (): Record<string, string> => ({ [SITE_COMPONENTS_LIBRARY]: SITE_COMPONENTS });

export function defaultEditionTemplate(view: BbxEditionView): string {
  return EDITION_TEMPLATES[view];
}

export function defaultTournamentTemplate(view: BbxTournamentView): string {
  return TOURNAMENT_TEMPLATES[view];
}
