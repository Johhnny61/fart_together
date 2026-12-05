import { DirectionalLight, NullEngine, Scene, ShadowGenerator, Vector3 } from '@babylonjs/core';
import { DEFAULT_LEVEL_OBSTACLES } from '@fart-together/game-config';
import { describe, expect, it } from 'vitest';
import { ObstacleManager } from './ClientObstacles';

describe('Client ObstacleManager', () => {
  it('creates, animates, syncs, and disposes all 8 configurable obstacle types', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const light = new DirectionalLight('sun', new Vector3(0, -1, 0), scene);
    const shadows = new ShadowGenerator(512, light);

    const manager = new ObstacleManager(DEFAULT_LEVEL_OBSTACLES, scene, shadows);
    expect(manager.count).toBe(DEFAULT_LEVEL_OBSTACLES.length);

    // Offline update
    manager.update(1.25);

    // Network-synced update
    const netObstacles = new Map(
      DEFAULT_LEVEL_OBSTACLES.map((obs) => [
        obs.id,
        {
          id: obs.id,
          position: obs.position,
          rotationY: 0.75,
          openProgress: 0.5,
          active: true
        }
      ])
    );
    manager.update(1.5, netObstacles);

    manager.dispose();
    expect(manager.count).toBe(0);
    scene.dispose();
    engine.dispose();
  });
});
