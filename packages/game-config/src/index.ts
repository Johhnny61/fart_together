import { LEVELS, getLevelById } from './levels.js';
import { buildTrackLevel, sampleSplineWaypoints, type LevelDefinition } from './trackBuilder.js';

export { LEVELS, getLevelById, buildTrackLevel, sampleSplineWaypoints, type LevelDefinition };
export const DEFAULT_LEVEL_OBSTACLES = LEVELS[4]!.obstacles;

export const GAME_CONFIG = {
  room: {
    maxPlayers: 4
  },
  simulation: {
    tickRateHz: 50,
    fixedTimeStepSeconds: 1 / 50
  },
  raft: {
    radius: 1.5,
    height: 0.34,
    mass: 18,
    linearDamping: 2.0,
    angularDamping: 3.5,
    maxLinearSpeed: 18.5,
    maxAngularSpeed: 3.8,
    restitution: 0.75,
    friction: 0.0,
    maxHealth: 4,
    invulnerabilityMs: 1500
  },
  character: {
    seatRadius: 1.68,
    orbitSpeedRadiansPerSecond: 2.95
  },
  gas: {
    impulsePerSecond: 235,
    drainPerSecond: 40,
    regenPerSecond: 56,
    superBoostMultiplier: 1.65,
    superBoostTapWindowMs: 650,
    superBoostDurationMs: 900
  },
  race: {
    respawnDelayMs: 1200,
    checkpoints: [
      { x: 6, z: 0, radius: 1.75 },
      { x: 12, z: 0, radius: 1.75 }
    ],
    hazards: [{ id: 'spike-bank-1', x: -7, z: 0, radius: 1.25 }],
    obstacles: DEFAULT_LEVEL_OBSTACLES,
    finishCheckpointIndex: 1
  }
} as const;
