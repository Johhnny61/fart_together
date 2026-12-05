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

  it('CurrentZone applies continuous directional force to the raft', () => {
    const sim = new RaftSimulation([
      { id: 'cur-1', type: 'current_zone', position: { x: 0, y: 0.15, z: 0 }, size: { width: 6, height: 0.4, depth: 6 }, direction: { x: 1, z: 0 }, force: 40 }
    ]);
    sim.step([]);
    expect(sim.body.linvel().x).toBeGreaterThan(0);
    sim.dispose();
  });

  it('Bumper gives a strong radial bounce impulse on contact', () => {
    const sim = new RaftSimulation([
      { id: 'bump-1', type: 'bumper', position: { x: 2, y: 0.78, z: 0 }, radius: 1.2, height: 1.4, bounceImpulse: 75 }
    ]);
    sim.step([]);
    expect(sim.body.linvel().x).toBeLessThan(-1);
    sim.dispose();
  });

  it('Whirlpool pulls and spins the raft inside its vortex radius', () => {
    const sim = new RaftSimulation([
      { id: 'vortex-1', type: 'whirlpool', position: { x: 3, y: 0.15, z: 0 }, radius: 6, pullForce: 30, spinForce: 35 }
    ]);
    sim.step([]);
    const vel = sim.body.linvel();
    expect(vel.x).toBeGreaterThan(0);
    expect(Math.abs(vel.z)).toBeGreaterThan(0);
    sim.dispose();
  });

  it('aligns rotated SpikeWall and MovingGates colliders with rotationY', () => {
    // SpikeWall elongated along X (width 8, depth 1) rotated by 90 deg -> now elongated along Z
    const spikeSim = new RaftSimulation([
      {
        id: 'spike-rot',
        type: 'spike_wall',
        position: { x: 10, y: 0.5, z: 0 },
        size: { width: 8, height: 1.5, depth: 1 },
        rotationY: Math.PI / 2
      }
    ]);
    // At (10, 0.78, 3.0) it IS on the rotated wall -> lethal
    spikeSim.reset({ x: 10, y: 0.78, z: 3.0 });
    expect(spikeSim.step([]).lethalObstacleId).toBe('spike-rot');
    // At (13.0, 0.78, 0) it is OUTSIDE the rotated wall (would have hit unrotated) -> safe
    spikeSim.reset({ x: 13.0, y: 0.78, z: 0 });
    expect(spikeSim.step([]).lethalObstacleId).toBeUndefined();
    spikeSim.dispose();

    // MovingGates rotated by 90 deg -> leaves open along X instead of Z
    const gateSim = new RaftSimulation([
      {
        id: 'gate-rot',
        type: 'moving_gates',
        position: { x: 20, y: 0.5, z: 0 },
        width: 1,
        height: 2,
        depth: 6,
        openGap: 4,
        cycleSeconds: 4,
        lethalWhenClosed: true,
        rotationY: Math.PI / 2
      }
    ]);
    // Closed at t=0: raft at (21.5, 0.78, 0) hits the rotated right leaf
    gateSim.reset({ x: 21.5, y: 0.78, z: 0 });
    expect(gateSim.step([]).lethalObstacleId).toBe('gate-rot');
    // Raft at (20, 0.78, 2.5) is outside the rotated leaves -> safe
    gateSim.reset({ x: 20, y: 0.78, z: 2.5 });
    expect(gateSim.step([]).lethalObstacleId).toBeUndefined();
    gateSim.dispose();
  });

  it('supports wall_spikes, spiked_shell_mine, spinning_cross, pendulum_hammer, and whirlpool_button_arena -> timed_doors', () => {
    const sim = new RaftSimulation([
      { id: 'ws-1', type: 'wall_spikes', position: { x: 10, y: 0.8, z: 0 }, length: 8 },
      { id: 'mine-1', type: 'spiked_shell_mine', position: { x: 25, y: 0.8, z: 0 }, radius: 1.2 },
      { id: 'cross-1', type: 'spinning_cross', position: { x: 40, y: 0.8, z: 0 }, armLength: 8, armThickness: 0.8, height: 1.4, angularSpeed: 1.2, lethal: true },
      { id: 'hammer-1', type: 'pendulum_hammer', position: { x: 55, y: 5.0, z: 0 }, length: 4.2, hammerRadius: 1.3, maxAngleRad: 0.8, frequencyHz: 0.5, lethal: true },
      { id: 'arena-1', type: 'whirlpool_button_arena', position: { x: 70, y: 0.8, z: 0 }, radius: 10, pullForce: 20, spinForce: 30, buttonRadius: 2.0, targetDoorId: 'door-1', openDurationSeconds: 8 },
      { id: 'door-1', type: 'timed_doors', position: { x: 85, y: 0.8, z: 0 }, width: 1.2, height: 3.0, depth: 10, openGap: 8, openDurationSeconds: 8 }
    ]);

    sim.reset({ x: 10, y: 0.8, z: 0 });
    expect(sim.step([]).lethalObstacleId).toBe('ws-1');

    sim.reset({ x: 25, y: 0.8, z: 0 });
    expect(sim.step([]).lethalObstacleId).toBe('mine-1');

    sim.reset({ x: 40, y: 0.8, z: 0 });
    expect(sim.step([]).lethalObstacleId).toBe('cross-1');

    sim.reset({ x: 55, y: 0.8, z: 0 });
    expect(sim.step([]).lethalObstacleId).toBe('hammer-1');

    // Pressing the arena button opens timed_doors
    sim.reset({ x: 70, y: 0.8, z: 0 });
    for (let i = 0; i < 15; i += 1) sim.step([]);
    const arenaObs = sim.obstacles.find((o) => o.id === 'arena-1')!;
    const doorObs = sim.obstacles.find((o) => o.id === 'door-1')!;
    expect(arenaObs.state.openProgress).toBe(1);
    expect(doorObs.state.openProgress).toBeGreaterThan(0);

    sim.dispose();
  });
});
