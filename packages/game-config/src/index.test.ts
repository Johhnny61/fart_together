import { describe, expect, it } from 'vitest';
import { GAME_CONFIG } from './index.js';

describe('game configuration', () => {
  it('limits a room to four players', () => {
    expect(GAME_CONFIG.room.maxPlayers).toBe(4);
  });
});
