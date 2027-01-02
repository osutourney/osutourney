import { describe, expect, it } from 'vitest';
import { renderMessage } from './message-templates.js';

describe('who a template can ping', () => {
  it('never everyone or here, only the roles written by id in the text above', () => {
    const message = renderMessage({
      content: '@everyone @here <@&12>', title: '@everyone', description: '<@&34> {{name}}',
    }, { name: '@everyone' });
    expect(message.allowed_mentions).toEqual({ parse: [], roles: ['12'] });
  });
});
