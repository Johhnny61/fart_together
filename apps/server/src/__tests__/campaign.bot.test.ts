import RAPIER from '@dimforge/rapier3d-compat';
import { GAME_CONFIG, LEVELS } from '@fart-together/game-config';
import type { LevelConfig, SharedVec3, TrackSegmentConfig } from '@fart-together/shared';
import { describe, expect, it } from 'vitest';
import { CheckpointManager } from '../levels/CheckpointManager.js';
import { FinishZone } from '../levels/FinishZone.js';
import { LevelManager } from '../levels/LevelManager.js';
import { RaftSimulation } from '../simulation/RaftSimulation.js';

const DT = GAME_CONFIG.simulation.fixedTimeStepSeconds;
const TICK_HZ = GAME_CONFIG.simulation.tickRateHz;
const MAX_SIM_TICKS = 120 * TICK_HZ; // 120s
const MAX_STUCK_TICKS = 5 * TICK_HZ; // 5s

function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function getSplineProgress(pos: SharedVec3, segments: readonly TrackSegmentConfig[]): {
  index: number;
  t: number;
  surfaceY: number;
  progress: number;
} {
  let bestIdx = 0;
  let bestT = 0;
  let bestDistSq = Number.POSITIVE_INFINITY;
  let bestY = segments[0]?.from.y ?? 0;

  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i]!;
    const dx = seg.to.x - seg.from.x;
    const dz = seg.to.z - seg.from.z;
    const lenSq = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((pos.x - seg.from.x) * dx + (pos.z - seg.from.z) * dz) / lenSq));
    const px = seg.from.x + dx * t;
    const pz = seg.from.z + dz * t;
    const distSq = (pos.x - px) ** 2 + (pos.z - pz) ** 2;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      bestIdx = i;
      bestT = t;
      bestY = seg.from.y + (seg.to.y - seg.from.y) * t;
    }
  }

  return {
    index: bestIdx,
    t: bestT,
    surfaceY: bestY,
    progress: bestIdx + bestT
  };
}

function computeTargetPoint(
  pos: SharedVec3,
  segIdx: number,
  level: LevelConfig,
  sim: RaftSimulation
): { x: number; z: number; urgentBoost: boolean } {
  const segments = level.trackGeometry.segments;

  // 1. Check if we are in/near a whirlpool_button_arena whose target door is not yet open
  for (const obs of sim.obstacles) {
    if (obs.type !== 'whirlpool_button_arena') continue;
    const arenaCfg = level.obstacles.find((o) => o.id === obs.id);
    if (!arenaCfg || arenaCfg.type !== 'whirlpool_button_arena') continue;
    const door = sim.obstacles.find((o) => o.id === arenaCfg.targetDoorId);
    const doorOpen = door ? door.state.openProgress >= 0.75 : true;
    const distToArena = Math.hypot(pos.x - obs.state.position.x, pos.z - obs.state.position.z);
    if (!doorOpen && distToArena <= arenaCfg.radius + 8) {
      return { x: obs.state.position.x, z: obs.state.position.z, urgentBoost: true };
    }
  }

  // 2. Look ahead along spline
  const lookAheadIdx = Math.min(segments.length - 1, segIdx + 2);
  const seg = segments[lookAheadIdx]!;
  let tx = seg.to.x;
  let tz = seg.to.z;

  // Check if approaching a jump_gap within the next 6 segments
  let urgentBoost = false;
  for (let k = segIdx; k <= Math.min(segments.length - 1, segIdx + 6); k += 1) {
    if (segments[k]!.edgeType === 'jump_gap') {
      urgentBoost = true;
      break;
    }
  }

  // 3. Steer around nearby obstacles ahead
  const dirX = tx - pos.x;
  const dirZ = tz - pos.z;
  const dirLen = Math.hypot(dirX, dirZ) || 1;
  const fwdX = dirX / dirLen;
  const fwdZ = dirZ / dirLen;
  const rightX = -fwdZ;
  const rightZ = fwdX;

  let lateralDodge = 0;
  for (const obs of sim.obstacles) {
    if (
      obs.type !== 'patrol_mine' &&
      obs.type !== 'spinning_cross' &&
      obs.type !== 'pendulum_hammer' &&
      obs.type !== 'curved_spike_log' &&
      obs.type !== 'wall_spikes' &&
      obs.type !== 'bumper'
    ) {
      continue;
    }
    const ox = obs.state.position.x - pos.x;
    const oz = obs.state.position.z - pos.z;
    const along = ox * fwdX + oz * fwdZ;
    const lateral = ox * rightX + oz * rightZ;
    if (along > -1.0 && along < 8.5 && Math.abs(lateral) < 3.5) {
      const avoidDir = lateral >= 0 ? -1 : 1;
      lateralDodge += avoidDir * (3.5 - Math.abs(lateral)) * 0.9;
    }
  }

  const maxLateral = Math.min(2.2, Math.max(0.5, seg.width * 0.22));
  lateralDodge = Math.max(-maxLateral, Math.min(maxLateral, lateralDodge));
  tx += rightX * lateralDodge;
  tz += rightZ * lateralDodge;

  return { x: tx, z: tz, urgentBoost };
}

describe('Campaign headless bot playthrough', () => {
  it(
    'verifies safe respawns and completes all 5 levels without getting stuck',
    async () => {
      await RAPIER.init();

      for (const level of LEVELS) {
        // 1. Verify start + all 3 checkpoints spawn strictly above surfaceY without falling loop
        const spawnPoints = [level.startPosition, ...level.checkpoints.map((cp) => cp.position)];
        for (const spawn of spawnPoints) {
          const { surfaceY } = getSplineProgress(spawn, level.trackGeometry.segments);
          expect(
            spawn.y,
            `${level.id} spawn (${spawn.x}, ${spawn.y}, ${spawn.z}) should be > surfaceY (${surfaceY.toFixed(2)})`
          ).toBeGreaterThan(surfaceY);

          const checkSim = new RaftSimulation(
            level.obstacles,
            spawn,
            level.trackGeometry.segments,
            level.mesas
          );
          for (let t = 0; t < 60; t += 1) {
            checkSim.step([]);
            const p = checkSim.body.translation();
            expect(
              p.y,
              `${level.id} respawn at (${spawn.x}, ${spawn.y}, ${spawn.z}) fell out of bounds at tick ${t}`
            ).toBeGreaterThan(level.bounds.minY ?? -20);
          }
          checkSim.dispose();
        }

        // 2. Run 2-hippo headless bot from start to finish
        const levelMgr = new LevelManager(level.id);
        const cpMgr = new CheckpointManager(level.startPosition, level.checkpoints);
        const finishZone = new FinishZone(level.finishZone);
        const sim = new RaftSimulation(
          levelMgr.getScaledObstacles(),
          level.startPosition,
          level.trackGeometry.segments,
          level.mesas
        );

        const bots = [
          { id: 'bot-1', orbitAngle: 0 },
          { id: 'bot-2', orbitAngle: 0.25 }
        ];

        let finished = false;
        let maxProgress = 0;
        let ticksSinceProgress = 0;
        let invulnTicks = 0;
        let health = GAME_CONFIG.raft.maxHealth;

        for (let tick = 0; tick < MAX_SIM_TICKS; tick += 1) {
          const pos = sim.body.translation();
          const rot = sim.body.rotation();
          const yaw = Math.atan2(
            2 * (rot.w * rot.y + rot.x * rot.z),
            1 - 2 * (rot.y * rot.y + rot.z * rot.z)
          );

          const spline = getSplineProgress(pos, level.trackGeometry.segments);
          if (spline.progress > maxProgress + 0.02) {
            maxProgress = spline.progress;
            ticksSinceProgress = 0;
          } else {
            ticksSinceProgress += 1;
          }

          expect(
            ticksSinceProgress,
            `${level.id}: bot stuck for >5s near (${pos.x.toFixed(1)}, ${pos.y.toFixed(1)}, ${pos.z.toFixed(1)}) at tick ${tick}`
          ).toBeLessThanOrEqual(MAX_STUCK_TICKS);

          const target = computeTargetPoint(pos, spline.index, level, sim);
          if (ticksSinceProgress > 100) {
            target.z += Math.sin(tick * 0.12) * 3.0;
          }
          const wx = target.x - pos.x;
          const wz = target.z - pos.z;
          const lx = wx * Math.cos(yaw) - wz * Math.sin(yaw);
          const lz = wx * Math.sin(yaw) + wz * Math.cos(yaw);
          const desiredAngle = Math.atan2(-lz, -lx);

          const simPlayers = bots.map((bot, idx) => {
            const diff = normalizeAngle(desiredAngle - bot.orbitAngle);
            const move: -1 | 0 | 1 = diff > 0.08 ? 1 : diff < -0.08 ? -1 : 0;
            if (move !== 0) {
              bot.orbitAngle += move * GAME_CONFIG.character.orbitSpeedRadiansPerSecond * DT;
            }
            const aligned = Math.abs(diff) < 0.75;
            const gas = target.urgentBoost || aligned;
            return {
              id: bot.id,
              orbitAngle: bot.orbitAngle + (idx === 1 ? 0.05 : -0.05),
              input: { move, gas, sequence: tick + 1 }
            };
          });

          const stepRes = sim.step(simPlayers);
          if (invulnTicks > 0) invulnTicks -= 1;

          if (stepRes.lethalObstacleId && invulnTicks === 0) {
            health -= 1;
            invulnTicks = Math.ceil(GAME_CONFIG.raft.invulnerabilityMs / (1000 / TICK_HZ));
            const v = sim.body.linvel();
            sim.body.setLinvel({ x: -v.x * 0.7, y: 0, z: -v.z * 0.7 }, true);
            if (health <= 0) {
              const saved = cpMgr.getRespawnState();
              sim.reset(saved.position);
              health = GAME_CONFIG.raft.maxHealth;
              maxProgress = getSplineProgress(saved.position, level.trackGeometry.segments).progress;
              ticksSinceProgress = 0;
            }
          }

          const postPos = sim.body.translation();
          if (levelMgr.isOutOfBounds(postPos)) {
            const saved = cpMgr.getRespawnState();
            sim.reset(saved.position);
            health = GAME_CONFIG.raft.maxHealth;
            maxProgress = getSplineProgress(saved.position, level.trackGeometry.segments).progress;
            ticksSinceProgress = 0;
          }

          cpMgr.checkAdvance(
            postPos,
            new Map(bots.map((b) => [b.id, b.orbitAngle]))
          );

          if (finishZone.isReached(postPos, GAME_CONFIG.raft.radius)) {
            finished = true;
            break;
          }
        }

        sim.dispose();
        expect(finished, `${level.id}: bot did not reach finish within 120s`).toBe(true);
      }
    },
    30000
  );
});
