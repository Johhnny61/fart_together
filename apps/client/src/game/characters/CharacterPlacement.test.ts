import { DirectionalLight, NullEngine, Scene, ShadowGenerator, Vector3 } from '@babylonjs/core';
import { describe, expect, it } from 'vitest';
import {
  calculateCharacterPosition,
  calculateGasSpawnPosition,
  calculateInwardYaw,
  calculateOutwardDirection,
  distributeCharacterAngles
} from './CharacterPlacement';
import { CharacterVisual } from './CharacterVisual';

describe('character placement', () => {
  it.each([1, 2, 3, 4])('evenly creates %i valid raft slots', (count) => {
    const angles = distributeCharacterAngles(count);
    expect(angles).toHaveLength(count);
    expect(new Set(angles).size).toBe(count);
  });

  it('uses the documented circular position formula', () => {
    expect(calculateCharacterPosition(3, -2, 1.5, 0)).toEqual({ x: 4.5, z: -2 });
  });

  it.each([0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2])(
    'orients forward strictly toward raftCenter and spawns gas outward at angle %f',
    (angle) => {
      const radius = 1.68;
      const pos = calculateCharacterPosition(0, 0, radius, angle);
      const yaw = calculateInwardYaw(angle);
      const forward = { x: Math.sin(yaw), z: Math.cos(yaw) };
      const toCenter = { x: -pos.x / radius, z: -pos.z / radius };

      // Forward vector points strictly into raftCenter (dot product === 1)
      expect(forward.x * toCenter.x + forward.z * toCenter.z).toBeCloseTo(1, 6);

      const outward = calculateOutwardDirection(pos, { x: 0, z: 0 });
      expect(outward.x * forward.x + outward.z * forward.z).toBeCloseTo(-1, 6);

      const gasSpawn = calculateGasSpawnPosition(pos, { x: 0, z: 0 }, 0.45);
      const anchorDist = Math.hypot(pos.x, pos.z);
      const gasDist = Math.hypot(gasSpawn.x, gasSpawn.z);
      expect(gasDist).toBeGreaterThan(anchorDist);
    }
  );

  it('keeps CharacterVisual playerAnchor locked to raftCenter during strafing without self-spin', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const light = new DirectionalLight('sun', new Vector3(0, -1, 0), scene);
    const shadows = new ShadowGenerator(512, light);

    const visual = new CharacterVisual(scene, shadows, {
      id: 'hippo-test',
      nickname: 'Test',
      color: 'blue',
      angle: 0
    });

    const radius = 1.68;
    for (const angle of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
      const pos = calculateCharacterPosition(0, 0, radius, angle);
      visual.setOrbitPlacement(new Vector3(pos.x, 0.17, pos.z), calculateInwardYaw(angle), 1);
      visual.setMoving(true, 1);
      visual.setGasActive(true);
      visual.update(0.05);

      const forward = visual.getForwardDirection();
      const currentPos = visual.playerAnchor.position;
      const toCenter = new Vector3(-currentPos.x, 0, -currentPos.z).normalize();
      expect(Vector3.Dot(forward, toCenter)).toBeCloseTo(1, 5);

      const gasSpawn = visual.getGasSpawnLocalPosition();
      expect(Math.hypot(gasSpawn.x, gasSpawn.z)).toBeGreaterThan(Math.hypot(pos.x, pos.z));
      expect(Math.abs(visual.hippoModelPivot.rotation.z)).toBeLessThanOrEqual(0.3);
    }

    visual.setMoving(false);
    for (let i = 0; i < 30; i += 1) visual.update(0.05);
    expect(Math.abs(visual.hippoModelPivot.rotation.z)).toBeLessThan(0.05);

    visual.dispose();
    scene.dispose();
    engine.dispose();
  });

  it('rejects unsupported player counts', () => {
    expect(() => distributeCharacterAngles(5)).toThrow(RangeError);
  });
});
