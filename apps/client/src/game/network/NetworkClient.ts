import { Client, type Room } from '@colyseus/sdk';
import { GAME_CONFIG } from '@fart-together/game-config';
import {
  CLIENT_MESSAGE,
  SERVER_EVENT,
  type GameStartedEvent,
  type HippoHat,
  type JoinGameOptions,
  type ObstacleType,
  type PlayerColor,
  type PlayerDiedEvent,
  type PlayerInputCommand,
  type PlayerRespawnedEvent,
  type PlayerStatus,
  type RaceCheckpointEvent,
  type RaceFinishedEvent,
  type RoomPhase,
  type SharedVec3
} from '@fart-together/shared';
import { shortestAngleDelta } from '../characters/CharacterPlacement';
import {
  StateInterpolationBuffer,
  type InterpolatedObstacleState,
  type InterpolatedPlayerState,
  type SampledWorldState,
  type SnapshotFrame
} from './StateInterpolationBuffer';

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

export interface NetworkPlayerMeta {
  id: string;
  nickname: string;
  color: PlayerColor;
  hat?: HippoHat;
  slotIndex: number;
  status: PlayerStatus;
  ready: boolean;
  checkpointIndex: number;
}

export interface NetworkObstacleMeta {
  id: string;
  type: ObstacleType;
  position: SharedVec3;
  rotationY: number;
  openProgress: number;
  active: boolean;
}

export interface ServerGameStateView {
  phase: RoomPhase;
  levelId: string;
  currentLevelIndex: number;
  totalLevels: number;
  checkpointIndex: number;
  countdownRemainingMs: number;
  levelElapsedMs: number;
  totalCampaignMs: number;
  nextLevelCountdownMs: number;
  raftHealth: number;
  maxRaftHealth: number;
  deathCount: number;
  tick: number;
  startedAtTick: number;
  serverTimeMs: number;
  raft: {
    position: SharedVec3;
    linearVelocity: SharedVec3;
    rotationY: number;
    angularVelocityY: number;
  };
  players: Map<
    string,
    {
      id: string;
      nickname: string;
      color: PlayerColor;
      slotIndex: number;
      orbitAngle: number;
      gasActive: boolean;
      status: PlayerStatus;
      ready: boolean;
      checkpointIndex: number;
      respawnAtTick: number;
      lastProcessedInputSequence: number;
    }
  >;
  obstacles: Map<
    string,
    {
      id: string;
      type: ObstacleType;
      position: SharedVec3;
      rotationY: number;
      openProgress: number;
      active: boolean;
    }
  >;
}

export interface NetworkClientCallbacks {
  onStatusChange?: (status: ConnectionStatus) => void;
  onRoomChange?: (info: {
    roomId: string;
    phase: RoomPhase;
    levelId: string;
    currentLevelIndex: number;
    totalLevels: number;
    checkpointIndex: number;
    countdownRemainingMs: number;
    levelElapsedMs: number;
    totalCampaignMs: number;
    nextLevelCountdownMs: number;
    raftHealth: number;
    maxRaftHealth: number;
    deathCount: number;
    raftX: number;
    sessionId: string;
    players: NetworkPlayerMeta[];
  }) => void;
  onGameEvent?: (event: { type: string; payload: unknown }) => void;
  onPingChange?: (pingMs: number) => void;
}

interface PendingInputEntry {
  command: PlayerInputCommand;
  dt: number;
}

export class NetworkClient {
  private readonly client: Client;
  private readonly buffer = new StateInterpolationBuffer();
  private room?: Room<ServerGameStateView>;
  private reconnectionToken?: string;
  private status: ConnectionStatus = 'disconnected';
  private nextSequence = 1;
  private readonly pendingInputs: PendingInputEntry[] = [];
  private reconnectTimer?: ReturnType<typeof setTimeout>;
  private pingTimer?: ReturnType<typeof setInterval>;
  private disposed = false;
  private lastRoomPhase: RoomPhase = 'LOBBY';
  private localPredictedAngle?: number;

  constructor(
    serverUrl: string,
    private readonly callbacks: NetworkClientCallbacks = {}
  ) {
    this.client = new Client(serverUrl);
  }

  get connectionStatus(): ConnectionStatus {
    return this.status;
  }

  get sessionId(): string | undefined {
    return this.room?.sessionId;
  }

  get roomId(): string | undefined {
    return this.room?.roomId;
  }

  get phase(): RoomPhase {
    return this.lastRoomPhase;
  }

  async connect(options: JoinGameOptions & { roomId?: string } = {}): Promise<Room<ServerGameStateView>> {
    this.setStatus('connecting');
    const room = options.roomId
      ? await this.client.joinById<ServerGameStateView>(options.roomId, { nickname: options.nickname })
      : await this.client.joinOrCreate<ServerGameStateView>('game', { nickname: options.nickname });

    this.attachRoom(room);
    return room;
  }

  sendStart(force = false): void {
    if (!this.room) return;
    this.room.send(CLIENT_MESSAGE.start, { force });
  }

  sendReady(ready: boolean): void {
    if (!this.room) return;
    this.room.send(CLIENT_MESSAGE.ready, { ready });
  }

  sendSelectLevel(levelId: string): void {
    if (!this.room) return;
    this.room.send(CLIENT_MESSAGE.selectLevel, { levelId });
  }

  sendSelectHat(hat: HippoHat): void {
    if (!this.room) return;
    this.room.send(CLIENT_MESSAGE.selectHat, { hat });
  }

  sendNextLevel(): void {
    if (!this.room) return;
    this.room.send(CLIENT_MESSAGE.nextLevel, {});
  }

  sendRestartCampaign(): void {
    if (!this.room) return;
    this.room.send(CLIENT_MESSAGE.restartCampaign, {});
  }

  predictLocalOrbit(move: -1 | 0 | 1, dt: number): void {
    if (this.lastRoomPhase === 'RACING' && this.localPredictedAngle !== undefined && move !== 0) {
      this.localPredictedAngle += move * GAME_CONFIG.character.orbitSpeedRadiansPerSecond * dt;
    }
  }

  sendInput(move: -1 | 0 | 1, gas: boolean, dt = GAME_CONFIG.simulation.fixedTimeStepSeconds): PlayerInputCommand | undefined {
    if (!this.room || this.status !== 'connected') return undefined;
    const command: PlayerInputCommand = {
      move,
      gas,
      sequence: this.nextSequence++
    };
    this.pendingInputs.push({ command, dt });
    if (this.pendingInputs.length > 120) {
      this.pendingInputs.shift();
    }
    this.room.send(CLIENT_MESSAGE.input, command);
    return command;
  }

  sampleState(nowMs = performance.now(), interpolationDelayMs = 65): SampledWorldState | undefined {
    const sampled = this.buffer.sample(nowMs, interpolationDelayMs);
    if (!sampled || !this.room) return sampled;

    const localPlayer = sampled.players.get(this.room.sessionId);
    if (localPlayer && localPlayer.status === 'connected') {
      this.pruneAcknowledgedInputs(localPlayer.lastProcessedInputSequence);
      if (this.localPredictedAngle === undefined || this.lastRoomPhase !== 'RACING') {
        this.localPredictedAngle = localPlayer.orbitAngle;
      } else {
        const diff = shortestAngleDelta(this.localPredictedAngle, localPlayer.orbitAngle);
        if (Math.abs(diff) > 0.25) {
          this.localPredictedAngle += diff * 0.25;
        }
      }
      sampled.players.set(this.room.sessionId, {
        ...localPlayer,
        orbitAngle: this.localPredictedAngle
      });
    } else {
      this.localPredictedAngle = undefined;
    }

    return sampled;
  }

  getPlayersMeta(): NetworkPlayerMeta[] {
    if (!this.room?.state?.players) return [];
    const list: NetworkPlayerMeta[] = [];
    this.room.state.players.forEach((player) => {
      list.push({
        id: player.id,
        nickname: player.nickname,
        color: player.color,
        hat: (player as { hat?: HippoHat }).hat ?? 'none',
        slotIndex: player.slotIndex,
        status: player.status,
        ready: Boolean(player.ready),
        checkpointIndex: player.checkpointIndex
      });
    });
    return list.sort((a, b) => a.slotIndex - b.slotIndex);
  }

  async leave(): Promise<void> {
    this.clearReconnectTimer();
    this.clearPingTimer();
    this.reconnectionToken = undefined;
    const room = this.room;
    this.room = undefined;
    this.buffer.clear();
    this.pendingInputs.length = 0;
    this.setStatus('disconnected');
    if (room) {
      await room.leave(true);
    }
  }

  dispose(): void {
    this.disposed = true;
    void this.leave();
  }

  private attachRoom(room: Room<ServerGameStateView>): void {
    this.room = room;
    this.reconnectionToken = room.reconnectionToken;
    this.setStatus('connected');

    room.onStateChange((state) => {
      this.lastRoomPhase = state.phase ?? 'LOBBY';
      this.pushSnapshot(state);
      this.callbacks.onRoomChange?.({
        roomId: room.roomId,
        phase: this.lastRoomPhase,
        levelId: state.levelId ?? 'canyon-start',
        currentLevelIndex: state.currentLevelIndex ?? 0,
        totalLevels: state.totalLevels ?? 5,
        checkpointIndex: state.checkpointIndex ?? 0,
        countdownRemainingMs: state.countdownRemainingMs ?? 0,
        levelElapsedMs: state.levelElapsedMs ?? 0,
        totalCampaignMs: state.totalCampaignMs ?? 0,
        nextLevelCountdownMs: state.nextLevelCountdownMs ?? 0,
        raftHealth: state.raftHealth ?? 4,
        maxRaftHealth: state.maxRaftHealth ?? 4,
        deathCount: state.deathCount ?? 0,
        raftX: state.raft?.position?.x ?? 0,
        sessionId: room.sessionId,
        players: this.getPlayersMeta()
      });
    });

    room.onMessage(SERVER_EVENT.started, (payload: GameStartedEvent) => {
      this.callbacks.onGameEvent?.({ type: SERVER_EVENT.started, payload });
    });
    room.onMessage(SERVER_EVENT.checkpoint, (payload: RaceCheckpointEvent) => {
      this.callbacks.onGameEvent?.({ type: SERVER_EVENT.checkpoint, payload });
    });
    room.onMessage(SERVER_EVENT.died, (payload: PlayerDiedEvent) => {
      this.callbacks.onGameEvent?.({ type: SERVER_EVENT.died, payload });
    });
    room.onMessage(SERVER_EVENT.respawned, (payload: PlayerRespawnedEvent) => {
      this.callbacks.onGameEvent?.({ type: SERVER_EVENT.respawned, payload });
    });
    room.onMessage(SERVER_EVENT.finished, (payload: RaceFinishedEvent) => {
      this.callbacks.onGameEvent?.({ type: SERVER_EVENT.finished, payload });
    });
    room.onMessage(SERVER_EVENT.pong, (payload: { sentAt?: number }) => {
      if (typeof payload?.sentAt === 'number') {
        const rtt = Math.max(0, Math.round(performance.now() - payload.sentAt));
        this.callbacks.onPingChange?.(rtt);
      }
    });

    this.clearPingTimer();
    const sendPing = () => {
      if (this.room === room && this.status === 'connected') {
        room.send(CLIENT_MESSAGE.ping, { sentAt: performance.now() });
      }
    };
    sendPing();
    this.pingTimer = setInterval(sendPing, 2000);

    room.onLeave((code) => {
      this.clearPingTimer();
      if (this.disposed) return;
      // Code 1000 = normal consented leave
      if (code !== 1000 && this.reconnectionToken) {
        this.scheduleReconnect(0);
      } else {
        this.setStatus('disconnected');
      }
    });
  }

  private pushSnapshot(state: ServerGameStateView): void {
    const players = new Map<string, InterpolatedPlayerState>();
    state.players?.forEach((player, id) => {
      players.set(id, {
        id: player.id,
        orbitAngle: player.orbitAngle,
        gasActive: player.gasActive,
        status: player.status,
        lastProcessedInputSequence: player.lastProcessedInputSequence
      });
    });

    const obstacles = new Map<string, InterpolatedObstacleState>();
    state.obstacles?.forEach((obstacle, id) => {
      obstacles.set(id, {
        id: obstacle.id,
        position: {
          x: obstacle.position?.x ?? 0,
          y: obstacle.position?.y ?? 0,
          z: obstacle.position?.z ?? 0
        },
        rotationY: obstacle.rotationY ?? 0,
        openProgress: obstacle.openProgress ?? 0,
        active: obstacle.active ?? true
      });
    });

    const frame: SnapshotFrame = {
      receivedAtMs: performance.now(),
      serverTick: state.tick ?? 0,
      raft: {
        position: {
          x: state.raft?.position?.x ?? 0,
          y: state.raft?.position?.y ?? 0.78,
          z: state.raft?.position?.z ?? 0
        },
        linearVelocity: {
          x: state.raft?.linearVelocity?.x ?? 0,
          y: state.raft?.linearVelocity?.y ?? 0,
          z: state.raft?.linearVelocity?.z ?? 0
        },
        rotationY: state.raft?.rotationY ?? 0,
        angularVelocityY: state.raft?.angularVelocityY ?? 0
      },
      players,
      obstacles
    };
    this.buffer.push(frame);
  }

  private pruneAcknowledgedInputs(lastProcessedSequence: number): void {
    while (this.pendingInputs.length > 0 && this.pendingInputs[0]!.command.sequence <= lastProcessedSequence) {
      this.pendingInputs.shift();
    }
  }

  private scheduleReconnect(attempt: number): void {
    if (this.disposed || !this.reconnectionToken) return;
    this.setStatus('reconnecting');
    const delayMs = Math.min(500 * Math.pow(2, attempt), 4000);
    this.clearReconnectTimer();
    this.reconnectTimer = setTimeout(async () => {
      if (this.disposed || !this.reconnectionToken) return;
      try {
        const room = await this.client.reconnect<ServerGameStateView>(this.reconnectionToken);
        this.attachRoom(room);
      } catch {
        if (attempt < 5) {
          this.scheduleReconnect(attempt + 1);
        } else {
          this.reconnectionToken = undefined;
          this.setStatus('disconnected');
        }
      }
    }, delayMs);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== undefined) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = undefined;
    }
  }

  private clearPingTimer(): void {
    if (this.pingTimer !== undefined) {
      clearInterval(this.pingTimer);
      this.pingTimer = undefined;
    }
  }

  private setStatus(status: ConnectionStatus): void {
    this.status = status;
    this.callbacks.onStatusChange?.(status);
  }
}
