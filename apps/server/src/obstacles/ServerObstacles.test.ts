import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { RaftSimulation } from '../simulation/RaftSimulation.js';

beforeAll(async () => {
  await RAPIER.init();
});

describe('Server obstacle components', () => {
  it('SpikeWall kills the raft on contact', () => {
    const sim = new RaftSimulation([
      { id: 'spike-1', type: 'spike_wall', position: { x: 2, y: 0.78, z: 0 }, size: { width: 1, height: 1, depth: 2 } }
    ]);
    sim.reset({ x: 1.2, y: 0.78, z: 0 });
    const result = sim.step([]);
    expect(result.lethalObstacleId).toBe('spike-1');
    sim.dispose();
  });

  it('SafeWall repels the raft without killing', () => {
    const sim = new RaftSimulation([
      { id: 'safe-1', type: 'safe_wall', position: { x: 2.5, y: 0.78, z: 0 }, size: { width: 1, height: 1.5, depth: 4 }, restitution: 0.9 }
    ]);
    sim.body.setLinvel({ x: 4, y: 0, z: 0 }, true);
    let lethal = false;
    for (let i = 0; i < 30; i += 1) {
      const res = sim.step([]);
      if (res.lethalObstacleId) lethal = true;
    }
    expect(lethal).toBe(false);
    expect(sim.body.linvel().x).toBeLessThan(0);
    sim.dispose();
  });

  it('MovingGates cycles openProgress between closed and open', () => {
    const sim = new RaftSimulation([
      { id: 'gates-1', type: 'moving_gates', position: { x: 10, y: 0.78, z: 0 }, width: 0.8, height: 1.5, depth: 4, openGap: 4, cycleSeconds: 2 }
    ]);
    const obs = sim.obstacles[0]!;
    sim.step([]);
    const closedProgress = obs.state.openProgress;
    for (let i = 0; i < 50; i += 1) sim.step([]); // +1s = half cycle
    const openProgress = obs.state.openProgress;
    expect(closedProgress).toBeLessThan(0.1);
    expect(openProgress).toBeGreaterThan(0.9);
    sim.dispose();
  });

  it('Spinner rotates and kills on arm contact', () => {
    const sim = new RaftSimulation([
      { id: 'spin-1', type: 'spinner', position: { x: 3, y: 0.78, z: 0 }, armLength: 4, armThickness: 0.5, height: 1, angularSpeed: 3, lethal: true }
    ]);
    const obs = sim.obstacles[0]!;
    sim.step([]);
    const rot1 = obs.state.rotationY;
    sim.step([]);
    const rot2 = obs.state.rotationY;
    expect(rot2).toBeGreaterThan(rot1);

    sim.reset({ x: 3, y: 0.78, z: 0 });
    const hit = sim.step([]);
    expect(hit.lethalObstacleId).toBe('spin-1');
    sim.dispose();
  });

  it('Pendulum swings and kills on low-arc contact', () => {
    const sim = new RaftSimulation([
      { id: 'pend-1', type: 'pendulum', position: { x: 0, y: 4.2, z: 0 }, length: 3.4, bobRadius: 0.9, maxAngleRad: 0.8, frequencyHz: 0.5, lethal: true }
    ]);
    const obs = sim.obstacles[0]!;
    for (let i = 0; i < 10; i += 1) sim.step([]);
    expect(obs.state.position.x).not.toBe(0);

    sim.reset({ x: obs.state.position.x, y: 0.78, z: 0 });
    const hit = sim.step([]);
    expect(hit.lethalObstacleId).toBe('pend-1');
    sim.dispose();
  });

  it('Booster applies directional impulse to the raft', () => {
    const sim = new RaftSimulation([
      { id: 'boost-1', type: 'booster', position: { x: 0, y: 0.25, z: 0 }, size: { width: 3, height: 0.5, depth: 3 }, direction: { x: 1, z: 0 }, impulse: 60 }
    ]);
    sim.step([]);
    expect(sim.body.linvel().x).toBeGreaterThan(0);
    sim.dispose();
  });

  it('WaterSlide detects out-of-bounds exit', () => {
    const sim = new RaftSimulation([
      { id: 'slide-1', type: 'water_slide', position: { x: 10, y: 0.4, z: 0 }, width: 6, length: 10 }
    ]);
    sim.reset({ x: 10, y: 0.78, z: 0 });
    expect(sim.step([]).lethalObstacleId).toBeUndefined();

    sim.reset({ x: 10, y: 0.78, z: 4.5 });
    expect(sim.step([]).lethalObstacleId).toBe('slide-1');
    sim.dispose();
  });

  it('Rock blocks the raft physically without killing', () => {
    const sim = new RaftSimulation([
      { id: 'rock-1', type: 'rock', position: { x: 2.5, y: 0.78, z: 0 }, radius: 1.2, height: 1.5 }
    ]);
    sim.body.setLinvel({ x: 4, y: 0, z: 0 }, true);
    let lethal = false;
    for (let i = 0; i < 25; i += 1) {
      if (sim.step([]).lethalObstacleId) lethal = true;
    }
    expect(lethal).toBe(false);
    expect(sim.body.translation().x).toBeLessThan(1.5);
    sim.dispose();
  });
});
