/** Versioned protocol boundary shared by browser applications and the game server. */
export const PROTOCOL_VERSION = 1;

export type RoomPhase =
  | 'LOBBY'
  | 'COUNTDOWN'
  | 'RACING'
  | 'DEAD'
  | 'RESPAWNING'
  | 'LEVEL_COMPLETE'
  | 'CAMPAIGN_COMPLETE';
export type StartSide = 'back' | 'left' | 'right' | 'front';
export type HippoPaletteColor =
  | 'brown'
  | 'pink'
  | 'cyan'
  | 'lime'
  | 'purple'
  | 'gold'
  | 'orange';
export type PlayerColor =
  | HippoPaletteColor
  | 'red'
  | 'blue'
  | 'green'
  | 'yellow';

export const HIPPO_COLORS: readonly HippoPaletteColor[] = [
  'brown',
  'pink',
  'cyan',
  'lime',
  'purple',
  'gold',
  'orange'
];

export const START_SIDES: readonly StartSide[] = ['back', 'left', 'right', 'front'];

export type HippoHat = 'none' | 'crown' | 'duck' | 'pirate' | 'glasses';
export type MedalTier = 'gold' | 'silver' | 'bronze' | 'none';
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
  hat?: HippoHat;
  color?: PlayerColor;
  startSide?: StartSide;
  clientId?: string;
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
  selectLevel: 'select_level',
  selectHat: 'select_hat',
  selectSide: 'select_side',
  selectColor: 'select_color',
  restartLevel: 'restart_level',
  respawnCheckpoint: 'respawn_checkpoint',
  nextLevel: 'next_level',
  restartCampaign: 'restart_campaign',
  ping: 'ping',
  webrtcOffer: 'webrtc:offer',
  webrtcAnswer: 'webrtc:answer',
  webrtcIce: 'webrtc:ice',
  relayInput: 'relay:input',
  relaySnapshot: 'relay:snapshot',
  relayEvent: 'relay:event',
  hostSnapshot: 'host:snapshot',
  hostEvent: 'host:event'
} as const;

export const SERVER_EVENT = {
  started: 'game:started',
  checkpoint: 'race:checkpoint',
  died: 'race:died',
  respawned: 'race:respawned',
  finished: 'race:finished',
  levelComplete: 'race:level_complete',
  campaignComplete: 'race:campaign_complete',
  restarted: 'race:restarted',
  pong: 'pong',
  webrtcOffer: 'webrtc:offer',
  webrtcAnswer: 'webrtc:answer',
  webrtcIce: 'webrtc:ice',
  relayInput: 'relay:input',
  relaySnapshot: 'relay:snapshot',
  relayEvent: 'relay:event'
} as const;

export interface WebRTCSignalPayload {
  targetId: string;
  fromId?: string;
  sdp?: unknown;
  candidate?: unknown;
}

export interface RelayInputPayload {
  fromId?: string;
  command: PlayerInputCommand;
}

export interface NetworkWorldSnapshot {
  tick: number;
  phase: RoomPhase;
  levelId: string;
  checkpointIndex: number;
  levelElapsedMs: number;
  totalCampaignMs: number;
  countdownRemainingMs: number;
  nextLevelCountdownMs: number;
  raftHealth: number;
  maxRaftHealth: number;
  deathCount: number;
  raft: {
    position: SharedVec3;
    linearVelocity: SharedVec3;
    rotationY: number;
    angularVelocityY: number;
  };
  players: Array<{
    id: string;
    orbitAngle: number;
    gasActive: boolean;
    status: PlayerStatus;
    checkpointIndex: number;
    lastProcessedInputSequence: number;
  }>;
  obstacles: Array<{
    id: string;
    position: SharedVec3;
    rotationY: number;
    openProgress: number;
    active: boolean;
  }>;
}

export interface PingPongPayload {
  sentAt: number;
}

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
  | 'rock'
  | 'current_zone'
  | 'bumper'
  | 'whirlpool'
  | 'wall_spikes'
  | 'spiked_shell_mine'
  | 'spinning_cross'
  | 'pendulum_hammer'
  | 'whirlpool_button_arena'
  | 'timed_doors'
  | 'patrol_mine'
  | 'curved_spike_log';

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
  pitch?: number;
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

export interface CurrentZoneConfig extends BaseObstacleConfig {
  type: 'current_zone';
  size: { width: number; height: number; depth: number };
  direction: { x: number; z: number };
  force: number;
}

export interface BumperConfig extends BaseObstacleConfig {
  type: 'bumper';
  radius: number;
  height: number;
  bounceImpulse: number;
}

export interface WhirlpoolConfig extends BaseObstacleConfig {
  type: 'whirlpool';
  radius: number;
  pullForce: number;
  spinForce: number;
}

export interface WallSpikesConfig extends BaseObstacleConfig {
  type: 'wall_spikes';
  length: number;
  height?: number;
  depth?: number;
}

export interface SpikedShellMineConfig extends BaseObstacleConfig {
  type: 'spiked_shell_mine';
  radius: number;
  driftAxis?: { x: number; z: number };
  driftAmplitude?: number;
  driftSpeed?: number;
  phaseOffset?: number;
}

export interface SpinningCrossConfig extends BaseObstacleConfig {
  type: 'spinning_cross';
  armLength: number;
  armThickness: number;
  height: number;
  angularSpeed: number;
  lethal?: boolean;
}

export interface PendulumHammerConfig extends BaseObstacleConfig {
  type: 'pendulum_hammer';
  length: number;
  hammerRadius: number;
  hammerLength?: number;
  maxAngleRad: number;
  frequencyHz: number;
  phaseOffset?: number;
  lethal?: boolean;
}

export interface WhirlpoolButtonArenaConfig extends BaseObstacleConfig {
  type: 'whirlpool_button_arena';
  radius: number;
  pullForce: number;
  spinForce: number;
  buttonRadius?: number;
  targetDoorId: string;
  openDurationSeconds?: number;
}

export interface TimedDoorsConfig extends BaseObstacleConfig {
  type: 'timed_doors';
  width: number;
  height: number;
  depth: number;
  openGap: number;
  openDurationSeconds?: number;
  cycleSeconds?: number;
}

export interface PatrolMineConfig extends BaseObstacleConfig {
  type: 'patrol_mine';
  radius: number;
  driftAxis?: { x: number; z: number };
  driftAmplitude?: number;
  driftSpeed?: number;
  phaseOffset?: number;
}

export interface CurvedSpikeLogConfig extends BaseObstacleConfig {
  type: 'curved_spike_log';
  arcRadius: number;
  arcAngleRad: number;
  tubeRadius?: number;
  lethal?: boolean;
}

export type ObstacleConfig =
  | SpikeWallConfig
  | SafeWallConfig
  | MovingGatesConfig
  | SpinnerConfig
  | PendulumConfig
  | BoosterConfig
  | WaterSlideConfig
  | RockConfig
  | CurrentZoneConfig
  | BumperConfig
  | WhirlpoolConfig
  | WallSpikesConfig
  | SpikedShellMineConfig
  | SpinningCrossConfig
  | PendulumHammerConfig
  | WhirlpoolButtonArenaConfig
  | TimedDoorsConfig
  | PatrolMineConfig
  | CurvedSpikeLogConfig;

export type TrackEdgeType = 'walled' | 'open_drop' | 'jump_gap';

export interface TrackWaypoint {
  x: number;
  y?: number;
  z: number;
  width: number;
  edgeType?: TrackEdgeType;
}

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
  minY?: number;
}

export interface TrackSegmentConfig {
  from: SharedVec3;
  to: SharedVec3;
  width: number;
  edgeType?: TrackEdgeType;
}

export interface DifficultyConfig {
  level: number;
  label: 'easy' | 'medium' | 'hard' | 'expert';
  hazardSpeedMultiplier: number;
  respawnDelayMs: number;
}

export interface MedalTimesConfig {
  gold: number;
  silver: number;
  bronze: number;
}

export interface CanyonMesaConfig {
  id: string;
  position: SharedVec3;
  radius: number;
  height: number;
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
  mesas?: readonly CanyonMesaConfig[];
  difficulty: DifficultyConfig;
  medalTimes?: MedalTimesConfig;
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

const SIDE_BASE_ANGLES: Readonly<Record<StartSide, number>> = {
  back: Math.PI,
  left: -Math.PI / 2,
  right: Math.PI / 2,
  front: 0
};

export function startSideOrbitAngle(
  side: StartSide,
  sameSideIndex = 0,
  sameSideCount = 1
): number {
  const base = SIDE_BASE_ANGLES[side] ?? Math.PI;
  if (sameSideCount <= 1) return base;
  const spread = 0.42;
  const offset = (sameSideIndex - (sameSideCount - 1) / 2) * spread;
  return base + offset;
}
