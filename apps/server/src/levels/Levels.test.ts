import RAPIER from '@dimforge/rapier3d-compat';
import { LEVELS } from '@fart-together/game-config';
import { beforeAll, describe, expect, it } from 'vitest';
import { RaftSimulation } from '../simulation/RaftSimulation.js';
import { CheckpointManager } from './CheckpointManager.js';
import { FinishZone } from './FinishZone.js';
import { LevelManager } from './LevelManager.js';

beforeAll(async () => {
  await RAPIER.init();
});

describe('Campaign Level, Checkpoint, FinishZone, and Rapier lifecycle', () => {
  it('provides all five campaign levels with riverbanks and 3-4 checkpoints each', () => {
    const manager = new LevelManager();
    expect(manager.availableLevels.map((l) => l.name)).toEqual([
      'Canyon Start',
      'Sky Bridges',
      'Pinball Rapids',
      'Whirlpool Lock',
      'The Gauntlet'
    ]);

    for (const level of LEVELS) {
      const selected = manager.selectLevel(level.id);
      expect(selected.id).toBe(level.id);
      expect(selected.checkpoints.length).toBeGreaterThanOrEqual(3);
      expect(selected.trackGeometry.segments.length).toBeGreaterThan(5);
      expect(selected.trackGeometry.segments.some((s) => (s.edgeType ?? 'walled') === 'walled')).toBe(true);
    }
  });

  it('saves safe raft position and character orbit angles on checkpoint advance', () => {
    const level = new LevelManager('canyon-start').level;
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
    const manager = new LevelManager('canyon-start');
    expect(manager.isOutOfBounds({ x: 0, y: 0.78, z: 0 })).toBe(false);
    expect(manager.isOutOfBounds({ x: 0, y: 0.78, z: 99 })).toBe(true);

    const finish = new FinishZone(manager.level.finishZone);
    expect(finish.isReached({ x: 0, y: 0.78, z: 0 }, 1.5)).toBe(false);
    expect(finish.isReached(manager.level.finishZone.position, 1.5)).toBe(true);
  });

  it('transitions cleanly across all 5 levels without leaking Rapier rigid bodies', () => {
    const manager = new LevelManager();
    const sim = new RaftSimulation(manager.getScaledObstacles(), manager.level.startPosition);

    // Reload through all 5 levels twice and verify body count returns to exact level count
    for (let pass = 0; pass < 2; pass += 1) {
      for (const level of LEVELS) {
        manager.selectLevel(level.id);
        sim.reloadObstacles(manager.getScaledObstacles(), level.startPosition);
        const bodyCountAfterReload = sim.world.bodies.len();
        // Reloading the same level again must produce the exact same Rapier body count
        sim.reloadObstacles(manager.getScaledObstacles(), level.startPosition);
        expect(sim.world.bodies.len()).toBe(bodyCountAfterReload);
      }
    }
    sim.dispose();
  });

  it('slides down 3D waterfall slopes and falls off open_drop sections in Rapier', () => {
    const manager = new LevelManager('sky-bridges');
    const level = manager.level;
    const sim = new RaftSimulation(
      manager.getScaledObstacles(),
      level.startPosition,
      level.trackGeometry.segments
    );

    // Move onto downhill slope (x=120..162 drops from y=7 to y=5)
    sim.reset({ x: 120, y: 7.5, z: 10 });
    for (let i = 0; i < 40; i += 1) sim.step([]);
    expect(sim.body.translation().x).toBeGreaterThan(120);
    expect(sim.body.translation().y).toBeLessThan(7.5);
    expect(sim.body.translation().y).toBeGreaterThan(4);

    // Move off an open_drop section (x=76, z=20 is outside segment width 12) -> falls under gravity
    sim.reset({ x: 76, y: 7.0, z: 20 });
    for (let i = 0; i < 100; i += 1) sim.step([]);
    expect(sim.body.translation().y).toBeLessThan(level.bounds.minY!);
    expect(manager.isOutOfBounds(sim.body.translation())).toBe(true);

    // Push raft into walled segment edge (x=10, z=6.4) -> wall repulsion + zero friction rebounds inward
    sim.reset({ x: 10, y: 24.8, z: 6.4 });
    sim.body.setLinvel({ x: 2, y: 0, z: 4 }, true);
    for (let i = 0; i < 20; i += 1) sim.step([]);
    expect(sim.body.translation().z).toBeLessThan(6.4);
    expect(sim.body.translation().x).toBeGreaterThan(10);

    sim.dispose();
  });

  it('traverses all 5 levels from startPosition to finishZone on the seamless TriMesh floor', () => {
    for (const level of LEVELS) {
      const sim = new RaftSimulation([], level.startPosition, level.trackGeometry.segments);
      const finish = level.finishZone.position;
      const waypoints = [
        ...level.trackGeometry.segments.map((s) => s.to),
        finish
      ];
      let wpIdx = 0;
      let reached = false;

      for (let tick = 0; tick < 4500; tick += 1) {
        const pos = sim.body.translation();
        if (
          Math.abs(pos.x - finish.x) <= level.finishZone.width * 0.5 &&
          Math.abs(pos.z - finish.z) <= level.finishZone.depth * 0.5
        ) {
          reached = true;
          break;
        }

        while (wpIdx < waypoints.length - 1) {
          const wp = waypoints[wpIdx]!;
          if (Math.hypot(wp.x - pos.x, wp.z - pos.z) < 6.5) {
            wpIdx += 1;
          } else {
            break;
          }
        }

        const target = waypoints[wpIdx]!;
        const dirX = target.x - pos.x;
        const dirZ = target.z - pos.z;
        const dist = Math.hypot(dirX, dirZ) || 1;
        sim.body.applyImpulse({ x: (dirX / dist) * 4.5, y: 0, z: (dirZ / dist) * 4.5 }, true);
        sim.step([]);
      }

      const finalPos = sim.body.translation();
      expect(reached, `Failed to reach finish on ${level.id}: pos=(${finalPos.x.toFixed(1)}, ${finalPos.y.toFixed(1)}, ${finalPos.z.toFixed(1)}), finish=(${finish.x}, ${finish.y}, ${finish.z})`).toBe(true);
      sim.dispose();
    }
  });

  it('accelerates on downhill waterfalls, pulls back on steep uphills without GAS, and triggers Super Boost', () => {
    const downhillSegs = [
      { from: { x: 0, y: 10, z: 0 }, to: { x: 30, y: 2, z: 0 }, width: 14, edgeType: 'walled' as const }
    ];
    const flatSegs = [
      { from: { x: 0, y: 2, z: 0 }, to: { x: 30, y: 2, z: 0 }, width: 14, edgeType: 'walled' as const }
    ];
    const steepUphillSegs = [
      { from: { x: 0, y: 0, z: 0 }, to: { x: 25, y: 5, z: 0 }, width: 14, edgeType: 'walled' as const }
    ];

    const downSim = new RaftSimulation([], { x: 4, y: 9.7, z: 0 }, downhillSegs);
    const flatSim = new RaftSimulation([], { x: 4, y: 2.7, z: 0 }, flatSegs);
    for (let i = 0; i < 40; i += 1) {
      downSim.step([]);
      flatSim.step([]);
    }
    expect(downSim.body.linvel().x).toBeGreaterThan(flatSim.body.linvel().x * 1.4);
    downSim.dispose();
    flatSim.dispose();

    // On a steep uphill without GAS, slope gravity pulls raft backward
    const upSim = new RaftSimulation([], { x: 10, y: 2.7, z: 0 }, steepUphillSegs);
    for (let i = 0; i < 40; i += 1) {
      upSim.step([]);
    }
    expect(upSim.body.linvel().x).toBeLessThan(0);
    upSim.dispose();

    // Super Boost: 3-tap rhythm combo boosts thrust
    const boostSim = new RaftSimulation([], { x: 4, y: 2.7, z: 0 }, flatSegs);
    let sawSuperBoost = false;
    for (let i = 0; i < 6; i += 1) {
      const gasOn = i % 2 === 0;
      const res = boostSim.step([
        { id: 'p1', orbitAngle: Math.PI, input: { move: 0, gas: gasOn, sequence: i } }
      ]);
      if (res.superBoostActive) sawSuperBoost = true;
    }
    expect(sawSuperBoost).toBe(true);
    boostSim.dispose();
  });

  it('launches across jump_gap with booster speed, drops without boost, and keeps mesas clear of track with Rapier colliders', () => {
    const level1 = new LevelManager('canyon-start').level;
    const boosters = level1.obstacles.filter((o) => o.type === 'booster');
    expect(boosters.length).toBeGreaterThanOrEqual(1);

    // 1. With booster before jump_gap -> raft launches upward and lands on the far side (x >= 194)
    const fastSim = new RaftSimulation(boosters, { x: 168, y: 8.4, z: 12 }, level1.trackGeometry.segments, level1.mesas);
    let maxVy = 0;
    let landedFarSide = false;
    for (let i = 0; i < 180; i += 1) {
      fastSim.step([]);
      maxVy = Math.max(maxVy, fastSim.body.linvel().y);
      const pos = fastSim.body.translation();
      if (pos.x >= 194 && pos.x <= 228 && pos.y >= 5.5) {
        landedFarSide = true;
        break;
      }
    }
    const endPos = fastSim.body.translation();
    expect(maxVy).toBeGreaterThan(2.5);
    expect(landedFarSide, `landedFarSide=false at (${endPos.x.toFixed(2)}, ${endPos.y.toFixed(2)}, ${endPos.z.toFixed(2)})`).toBe(true);
    fastSim.dispose();

    // 2. Without booster (slow crawl onto lip) -> raft falls into the jump_gap
    const slowSim = new RaftSimulation([], { x: 185.5, y: 11.5, z: 12 }, level1.trackGeometry.segments, level1.mesas);
    slowSim.body.setLinvel({ x: 3.5, y: 0, z: 0 }, true);
    for (let i = 0; i < 100; i += 1) {
      slowSim.step([]);
    }
    expect(slowSim.body.translation().y).toBeLessThan(6.0);
    slowSim.dispose();

    // 3. All mesas across all 5 levels maintain > trackWidth*0.5 + rockRadius + 6 clearance
    for (const level of LEVELS) {
      expect((level.mesas ?? []).length).toBeGreaterThan(0);
      for (const mesa of level.mesas ?? []) {
        const rockRadius = mesa.radius * 1.04;
        for (const seg of level.trackGeometry.segments) {
          const dx = seg.to.x - seg.from.x;
          const dz = seg.to.z - seg.from.z;
          const lenSq = dx * dx + dz * dz || 1;
          const t = Math.max(0, Math.min(1, ((mesa.position.x - seg.from.x) * dx + (mesa.position.z - seg.from.z) * dz) / lenSq));
          const dist = Math.hypot(mesa.position.x - (seg.from.x + dx * t), mesa.position.z - (seg.from.z + dz * t));
          expect(dist).toBeGreaterThan(seg.width * 0.5 + rockRadius + 6);
        }
      }
    }
  });
});
