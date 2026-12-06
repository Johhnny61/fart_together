import { schema, t, type SchemaType } from '@colyseus/schema';
import type { HippoHat, ObstacleType, PlayerColor, PlayerStatus, RoomPhase, StartSide } from '@fart-together/shared';

/** Schema builder avoids legacy TypeScript decorator emit and keeps wire types explicit. */
export const Vec3State = schema({
  x: t.number().default(0),
  y: t.number().default(0),
  z: t.number().default(0)
}, 'Vec3State');
export type Vec3State = SchemaType<typeof Vec3State>;

export const RaftState = schema({
  position: Vec3State,
  linearVelocity: Vec3State,
  rotationY: t.number().default(0),
  angularVelocityY: t.number().default(0)
}, 'RaftState');
export type RaftState = SchemaType<typeof RaftState>;

export const PlayerState = schema({
  id: t.string().default(''),
  nickname: t.string().default(''),
  color: t.string<PlayerColor>().default('brown'),
  hat: t.string<HippoHat>().default('none'),
  startSide: t.string<StartSide>().default('back'),
  slotIndex: t.number().default(0),
  orbitAngle: t.number().default(0),
  gasActive: t.boolean().default(false),
  status: t.string<PlayerStatus>().default('connected'),
  ready: t.boolean().default(false),
  checkpointIndex: t.number().default(0),
  respawnAtTick: t.number().default(0),
  lastProcessedInputSequence: t.number().default(0)
}, 'PlayerState');
export type PlayerState = SchemaType<typeof PlayerState>;

export const ObstacleState = schema({
  id: t.string().default(''),
  type: t.string<ObstacleType>().default('rock'),
  position: Vec3State,
  rotationY: t.number().default(0),
  openProgress: t.number().default(0),
  active: t.boolean().default(true)
}, 'ObstacleState');
export type ObstacleState = SchemaType<typeof ObstacleState>;

export const GameState = schema({
  hostId: t.string().default(''),
  phase: t.string<RoomPhase>().default('LOBBY'),
  levelId: t.string().default('canyon-start'),
  currentLevelIndex: t.number().default(0),
  totalLevels: t.number().default(5),
  checkpointIndex: t.number().default(0),
  countdownRemainingMs: t.number().default(0),
  levelElapsedMs: t.number().default(0),
  totalCampaignMs: t.number().default(0),
  nextLevelCountdownMs: t.number().default(0),
  raftHealth: t.number().default(4),
  maxRaftHealth: t.number().default(4),
  deathCount: t.number().default(0),
  tick: t.number().default(0),
  startedAtTick: t.number().default(0),
  serverTimeMs: t.number().default(0),
  raft: RaftState,
  players: t.map(PlayerState),
  obstacles: t.map(ObstacleState)
}, 'GameState');
export type GameState = SchemaType<typeof GameState>;

export function setVec3(target: Vec3State, x: number, y: number, z: number): void {
  target.x = x;
  target.y = y;
  target.z = z;
}

export function createGameState(): GameState {
  const state = new GameState();
  state.phase = 'LOBBY';
  state.levelId = 'canyon-start';
  state.currentLevelIndex = 0;
  state.totalLevels = 5;
  state.checkpointIndex = 0;
  state.countdownRemainingMs = 0;
  state.levelElapsedMs = 0;
  state.totalCampaignMs = 0;
  state.nextLevelCountdownMs = 0;
  state.deathCount = 0;
  state.tick = 0;
  state.startedAtTick = 0;
  state.raft.position = new Vec3State();
  state.raft.linearVelocity = new Vec3State();
  state.raft.rotationY = 0;
  state.raft.angularVelocityY = 0;
  return state;
}
