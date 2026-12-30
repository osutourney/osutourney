import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PendingAppealsError } from '@osutourney/domain-kit';
import { describe, expect, it } from 'vitest';
import { DOMAIN_ERRORS_ES, domainErrorText } from './domain-errors.js';
import { BOT_TEXTS } from './replies.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const sources = ['roster', 'edition', 'competition', 'product'].flatMap((name) => {
  const src = `${root}${name}/src`;
  return readdirSync(src, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'))
    .map((file) => readFileSync(`${src}/${file}`, 'utf8'));
}).join('\n');

describe('bot texts', () => {
  it('lists what is missing in both languages', () => {
    expect(BOT_TEXTS.en.required('id')).toBe('`id` is required.');
    expect(BOT_TEXTS.en.required('id', 'user_id')).toBe('`id` and `user_id` are required.');
    expect(BOT_TEXTS.es.required('id', 'user_id')).toBe('Falta indicar `id` y `user_id`.');
  });

  it('only translates rules that still exist', () => {
    expect(Object.keys(DOMAIN_ERRORS_ES).filter((message) => !sources.includes(message))).toEqual([]);
  });

  it('keeps the values of a rule and shows the unknown ones as they come', () => {
    expect(domainErrorText('Team is full (8 players)', 'es')).toBe('El equipo está completo (8 jugadores).');
    expect(domainErrorText('Member "cookiezi" has no Discord linked — they must link it in Settings first', 'es'))
      .toContain('**cookiezi** no tiene Discord vinculado');
    expect(domainErrorText(new PendingAppealsError(1).message, 'es')).toContain('pendientes: 1');
    expect(domainErrorText(new PendingAppealsError(3).message, 'es')).toContain('pendientes: 3');
    expect(domainErrorText('Team is full (8 players)', 'en')).toBe('Team is full (8 players)');
    expect(domainErrorText('Something new', 'es')).toBe('Something new');
    expect(domainErrorText('constructor', 'es')).toBe('constructor');
  });
});
