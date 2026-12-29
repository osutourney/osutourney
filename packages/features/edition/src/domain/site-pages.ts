import { DomainError } from '@osutourney/domain-kit';
import type { SitePageDto, SitePageInput } from '@osutourney/contracts/site-pages';
import { SITE_PAGES_MAX_PER_SCOPE } from '@osutourney/contracts/site-pages';

/** `editionId` null = tournament-level pages. */
export type SitePageScope = { tournamentId: number; editionId: number | null };

export interface SitePageRepository {
  list(scope: SitePageScope): Promise<SitePageDto[]>;
  findBySlug(scope: SitePageScope, slug: string): Promise<SitePageDto | undefined>;
  findByViewKey(scope: SitePageScope, viewKey: string): Promise<SitePageDto | undefined>;
  insert(scope: SitePageScope, input: SitePageInput, position: number): Promise<SitePageDto>;
  update(id: number, input: SitePageInput): Promise<SitePageDto | undefined>;
  delete(id: number): Promise<SitePageDto | undefined>;
  /** Persists `position` = index for each id of the scope. */
  setPositions(scope: SitePageScope, ids: number[]): Promise<void>;
}

export class SitePageLimitError extends DomainError {
  constructor() {
    super(`A scope can hold at most ${SITE_PAGES_MAX_PER_SCOPE} pages`, 'invalid', 'SITE_PAGE_LIMIT');
  }
}

/** Only published pages are visible to the public site; staff see drafts too. */
export function sitePagesForViewer(pages: SitePageDto[], publishedOnly: boolean): SitePageDto[] {
  return publishedOnly ? pages.filter((page) => page.published) : pages;
}

export { viewOverride } from '@osutourney/contracts/site-pages';
