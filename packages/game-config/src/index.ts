import { LEVELS, getLevelById } from './levels.js';

export { LEVELS, getLevelById };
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
    maxLinearSpeed: 6.8,
    maxAngularSpeed: 3.2,
    restitution: 0.72,
    friction: 0.1,
    maxHealth: 4,
    invulnerabilityMs: 1500
  },
  character: {
    seatRadius: 1.68,
    orbitSpeedRadiansPerSecond: 1.85
  },
  gas: {
    impulsePerSecond: 58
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
