import { NullEngine, Scene } from '@babylonjs/core';
import { afterEach, describe, expect, it } from 'vitest';
import { CameraController, type CameraRaftPort } from './CameraController';

class TestRaft implements CameraRaftPort {
  position = { x: 0, y: 0.78, z: 0 };
  velocity = { x: 0, y: 0, z: 0 };
  forward = { x: 0, y: 0, z: 1 };

  getPosition() {
    return this.position;
  }
  getLinearVelocity() {
    return this.velocity;
  }
  getForwardDirection() {
    return this.forward;
  }
}

const resources: Array<{ scene: Scene; engine: NullEngine }> = [];
afterEach(() =>
  resources.splice(0).forEach(({ scene, engine }) => {
    scene.dispose();
    engine.dispose();
  })
);

function create(): { controller: CameraController; raft: TestRaft } {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  resources.push({ scene, engine });
  const raft = new TestRaft();
  return { controller: new CameraController(scene, raft), raft };
}

describe('CameraController', () => {
  it('follows forward, reverse and lateral velocity instead of an individual character', () => {
    const { controller, raft } = create();
    raft.velocity = { x: 0, y: 0, z: 2 };
    controller.update(1);
    expect(controller.camera.getTarget().z).toBeGreaterThan(0);
    expect(controller.camera.alpha).toBeCloseTo(-Math.PI / 2, 1);

    raft.velocity = { x: 0, y: 0, z: -2 };
    controller.update(1);
    expect(controller.camera.alpha).toBeGreaterThan(0);

    raft.velocity = { x: 2, y: 0, z: 0 };
    controller.update(1);
    expect(Math.abs(controller.camera.alpha)).toBeGreaterThan(2);
  });

  it('uses the raft forward orientation when nearly stationary', () => {
    const { controller, raft } = create();
    raft.forward = { x: -1, y: 0, z: 0 };
    controller.update(1);
    expect(Math.abs(controller.camera.alpha)).toBeLessThan(0.1);
  });

  it('pulls closer for narrow track widths', () => {
    const { controller } = create();
    controller.setTrackWidth(4);
    controller.update(2);
    expect(controller.camera.radius).toBeLessThan(20);
  });

  it('stays behind raft along trackForward even when the raft spins', () => {
    const { controller, raft } = create();
    controller.setTrackForward({ x: 1, z: 0 });
    raft.position = { x: 10, y: 4, z: 0 };
    raft.forward = { x: -1, y: 0, z: 0 }; // Raft facing backwards!
    controller.update(1);

    const camPos = controller.camera.position;
    const target = controller.camera.getTarget();
    expect(camPos.x).toBeLessThan(raft.position.x);
    expect(camPos.y).toBeGreaterThan(raft.position.y + 8);
    expect(target.x).toBeGreaterThan(raft.position.x);
  });
});
