import { describe, expect, it } from 'vitest';
import { editionCapabilities } from './capabilities.js';

describe('editionCapabilities', () => {
  it('allows registration only during the V1 registration stage', () => {
    expect(editionCapabilities('registration', 'players').canRegisterPlayers).toBe(true);
    expect(editionCapabilities('screening', 'players').canRegisterPlayers).toBe(false);
  });

  it('allows host roster mutation through the active stage', () => {
    expect(editionCapabilities('registration', 'players').canMutateRoster).toBe(true);
    expect(editionCapabilities('screening', 'players').canMutateRoster).toBe(true);
    expect(editionCapabilities('active', 'players').canMutateRoster).toBe(true);
    expect(editionCapabilities('completed', 'players').canMutateRoster).toBe(false);
  });
});
