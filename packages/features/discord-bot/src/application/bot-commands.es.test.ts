import { describe, expect, it } from 'vitest';
import { botCommandCatalog } from './bot-commands.catalog.js';
import { botCommandsEs } from './bot-commands.es.js';

describe('Spanish bot command catalog', () => {
  it('translates every description of the catalog', () => {
    const texts = botCommandCatalog.flatMap((group) => [
      group.description,
      ...group.commands.flatMap((command) => [command.description, ...(command.options ?? []).map((option) => option.description)]),
    ]);
    expect(texts.filter((text) => !(text in botCommandsEs))).toEqual([]);
  });
});
