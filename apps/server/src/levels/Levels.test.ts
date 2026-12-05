import { LEVELS } from '@fart-together/game-config';
import { describe, expect, it } from 'vitest';
import { CheckpointManager } from './CheckpointManager.js';
import { FinishZone } from './FinishZone.js';
import { LevelManager } from './LevelManager.js';

describe('Level, Checkpoint, and FinishZone systems', () => {
  it('provides all five configured levels (Training, Sharp Turns, Gates, Spinners, Chaos)', () => {
    const manager = new LevelManager();
    expect(manager.availableLevels.map((l) => l.name)).toEqual([
      'Training',
      'Sharp Turns',
      'Gates',
      'Spinners',
      'Chaos'
    ]);

    for (const level of LEVELS) {
      const selected = manager.selectLevel(level.id);
      expect(selected.id).toBe(level.id);
      expect(selected.checkpoints.length).toBeGreaterThanOrEqual(2);
      expect(selected.obstacles.length).toBeGreaterThan(0);
    }
  });

  it('saves safe raft position and character orbit angles on checkpoint advance', () => {
    const level = new LevelManager('training').level;
    const cp = new CheckpointManager(level.startPosition, level.checkpoints);
    expect(cp.index).toBe(0);

    const anglesAtCp1 = new Map([
      ['p1', 0.5],
      ['p2', 2.1]
    ]);
    const cp1Pos = level.checkpoints[0]!.position;
    const result = cp.checkAdvance(cp1Pos, anglesAtCp1);
    expect(result.reached).toBe(true);
    expect(result.checkpointIndex).toBe(1);

    const saved = cp.getRespawnState();
    expect(saved.position.x).toBe(cp1Pos.x);
    expect(saved.position.z).toBe(cp1Pos.z);
    expect(saved.playerAngles.get('p1')).toBe(0.5);
    expect(saved.playerAngles.get('p2')).toBe(2.1);
  });

  it('detects out-of-bounds via LevelManager and victory via FinishZone', () => {
    const manager = new LevelManager('training');
    expect(manager.isOutOfBounds({ x: 0, y: 0.78, z: 0 })).toBe(false);
    expect(manager.isOutOfBounds({ x: 0, y: 0.78, z: 99 })).toBe(true);

    const finish = new FinishZone(manager.level.finishZone);
    expect(finish.isReached({ x: 0, y: 0.78, z: 0 }, 1.5)).toBe(false);
    expect(finish.isReached(manager.level.finishZone.position, 1.5)).toBe(true);
  });
});
