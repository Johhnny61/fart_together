import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_RAFT_CONFIG } from './RaftConfig';
import { RaftPhysics } from './RaftPhysics';

describe('RaftPhysics', () => {
  beforeAll(async () => {
    await RAPIER.init();
  });

  it('creates a dynamic circular body that reacts to linear and angular impulses', () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    const raft = new RaftPhysics(world, DEFAULT_RAFT_CONFIG);
    const initialPosition = raft.getPosition();

    raft.applyImpulse({ x: 3, y: 0, z: 0 });
    raft.applyTorqueImpulse({ x: 0, y: 1, z: 0 });
    for (let step = 0; step < 12; step += 1) world.step();

    expect(raft.body.isDynamic()).toBe(true);
    expect(raft.collider.shapeType()).toBe(RAPIER.ShapeType.Cylinder);
    expect(raft.getPosition().x).toBeGreaterThan(initialPosition.x);
    expect(Math.abs(raft.body.angvel().y)).toBeGreaterThan(0);

    raft.dispose();
    world.free();
  });
});
