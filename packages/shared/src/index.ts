/** Versioned protocol boundary shared by browser applications and the game server. */
export const PROTOCOL_VERSION = 1;

export type RoomPhase = 'WAITING' | 'COUNTDOWN' | 'PLAYING' | 'DEAD' | 'RESPAWNING' | 'FINISHED';
export type PlayerColor = 'red' | 'blue' | 'green' | 'yellow';
export type PlayerStatus = 'connected' | 'disconnected' | 'dead' | 'finished';

export interface RoomSummary {
  roomId: string;
  phase: RoomPhase;
  levelId: string;
  playerCount: number;
  maxPlayers: number;
}

export interface ServerHealth {
  status: 'ok';
  protocolVersion: number;
}

export interface JoinGameOptions {
  nickname?: string;
  levelId?: string;
}

export interface PlayerInputCommand {
  move: -1 | 0 | 1;
  gas: boolean;
  sequence: number;
}

export interface StartGameCommand {
  force?: boolean;
}

export interface ReadyCommand {
  ready: boolean;
}

export interface SelectLevelCommand {
  levelId: string;
}

export const CLIENT_MESSAGE = {
  input: 'input',
  start: 'start',
  ready: 'ready',
  selectLevel: 'select_level'
} as const;

export const SERVER_EVENT = {
  started: 'game:started',
  checkpoint: 'race:checkpoint',
  died: 'race:died',
  respawned: 'race:respawned',
  finished: 'race:finished'
} as const;

export interface GameStartedEvent {
  startedAtTick: number;
}

export interface RaceCheckpointEvent {
  playerId: string;
  checkpointIndex: number;
}

export interface PlayerDiedEvent {
  playerId: string;
  hazardId: string;
}

export interface PlayerRespawnedEvent {
  playerId: string;
}

export interface RaceFinishedEvent {
  playerId?: string;
  tick: number;
}

export type ObstacleType =
  | 'spike_wall'
  | 'safe_wall'
  | 'moving_gates'
  | 'spinner'
  | 'pendulum'
  | 'booster'
  | 'water_slide'
  | 'rock';

export interface BaseObstacleConfig {
  id: string;
  type: ObstacleType;
  position: SharedVec3;
  rotationY?: number;
}

export interface SpikeWallConfig extends BaseObstacleConfig {
  type: 'spike_wall';
  size: { width: number; height: number; depth: number };
}

export interface SafeWallConfig extends BaseObstacleConfig {
  type: 'safe_wall';
  size: { width: number; height: number; depth: number };
  restitution?: number;
}

export interface MovingGatesConfig extends BaseObstacleConfig {
  type: 'moving_gates';
  width: number;
  height: number;
  depth: number;
  openGap: number;
  cycleSeconds: number;
  phaseOffset?: number;
  lethalWhenClosed?: boolean;
}

export interface SpinnerConfig extends BaseObstacleConfig {
  type: 'spinner';
  armLength: number;
  armThickness: number;
  height: number;
  angularSpeed: number;
  lethal?: boolean;
}

export interface PendulumConfig extends BaseObstacleConfig {
  type: 'pendulum';
  length: number;
  bobRadius: number;
  maxAngleRad: number;
  frequencyHz: number;
  phaseOffset?: number;
  lethal?: boolean;
}

export interface BoosterConfig extends BaseObstacleConfig {
  type: 'booster';
  size: { width: number; height: number; depth: number };
  direction: { x: number; z: number };
  impulse: number;
}

export interface WaterSlideConfig extends BaseObstacleConfig {
  type: 'water_slide';
  width: number;
  length: number;
  bankHeight?: number;
}

export interface RockConfig extends BaseObstacleConfig {
  type: 'rock';
  radius: number;
  height: number;
}

export type ObstacleConfig =
  | SpikeWallConfig
  | SafeWallConfig
  | MovingGatesConfig
  | SpinnerConfig
  | PendulumConfig
  | BoosterConfig
  | WaterSlideConfig
  | RockConfig;

export interface CheckpointConfig {
  id: string;
  position: SharedVec3;
  radius: number;
}

export interface FinishZoneConfig {
  position: SharedVec3;
  width: number;
  depth: number;
  radius: number;
}

export interface TrackBoundsConfig {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface TrackSegmentConfig {
  from: SharedVec3;
  to: SharedVec3;
  width: number;
}

export interface DifficultyConfig {
  level: number;
  label: 'easy' | 'medium' | 'hard' | 'expert';
  hazardSpeedMultiplier: number;
  respawnDelayMs: number;
}

export interface LevelConfig {
  id: string;
  name: string;
  description: string;
  startPosition: SharedVec3;
  trackGeometry: {
    segments: readonly TrackSegmentConfig[];
  };
  bounds: TrackBoundsConfig;
  checkpoints: readonly CheckpointConfig[];
  finishZone: FinishZoneConfig;
  obstacles: readonly ObstacleConfig[];
  difficulty: DifficultyConfig;
}

export interface SharedVec3 {
  x: number;
  y: number;
  z: number;
}

/** Unit radial directions: exhaust outward, raft reaction impulse inward. */
export function radialGasReaction(angle: number): SharedVec3 {
  return { x: -Math.cos(angle), y: 0, z: -Math.sin(angle) };
}

export function characterOrbitAngle(index: number, playerCount: number): number {
  return -Math.PI / 2 + (index / Math.max(playerCount, 1)) * Math.PI * 2;
}
