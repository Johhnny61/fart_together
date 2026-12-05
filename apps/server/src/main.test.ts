import { describe, expect, it } from 'vitest';
import { GAME_CONFIG } from '@fart-together/game-config';

describe('server bootstrap configuration', () => {
  it('uses a positive simulation tick rate', () => {
    expect(GAME_CONFIG.simulation.tickRateHz).toBeGreaterThan(0);
  });
});
