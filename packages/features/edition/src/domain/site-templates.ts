import type { SiteTemplateDto, SiteTemplateKey } from '@osutourney/contracts/site-templates';

/** Sheets shipped with the code: first content of the table and what "restore" brings back. */
export type FactoryTemplates = Readonly<Record<SiteTemplateKey, string>>;

export interface SiteTemplateRepository {
  list(): Promise<SiteTemplateDto[]>;
  find(keys: SiteTemplateKey[]): Promise<SiteTemplateDto[]>;
  save(key: SiteTemplateKey, source: string, edited: boolean): Promise<SiteTemplateDto>;
  /** Inserts the missing rows and updates the ones nobody edited; edited rows stay as they are. */
  sync(factory: FactoryTemplates): Promise<void>;
}
