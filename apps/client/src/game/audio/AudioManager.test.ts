import { describe, expect, it } from 'vitest';
import { AudioManager } from './AudioManager';

describe('AudioManager', () => {
  it('maintains independent volume channels without blocking in headless contexts', () => {
    const audio = new AudioManager();
    audio.updateSettings({ master: 0.5, sfx: 0.2, music: 0.9, water: 0.4, muted: false });
    expect(audio.volumeSettings).toEqual({
      master: 0.5,
      sfx: 0.2,
      music: 0.9,
      water: 0.4,
      muted: false
    });

    // Non-blocking calls even when AudioContext is unavailable
    audio.playGas();
    audio.playWater();
    audio.playCollision();
    audio.playCheckpoint();
    audio.playDeath();
    audio.playRespawn();
    audio.playVictory();
    audio.startMusic();
    audio.stopMusic();
    audio.dispose();
  });
});
