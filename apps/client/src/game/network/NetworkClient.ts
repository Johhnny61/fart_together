import { Client, type Room } from '@colyseus/sdk';
import { GAME_CONFIG, LEVELS } from '@fart-together/game-config';
import {
  CLIENT_MESSAGE,
  SERVER_EVENT,
  type GameStartedEvent,
  type HippoHat,
  type JoinGameOptions,
  type NetworkWorldSnapshot,
  type ObstacleType,
  type PlayerColor,
  type PlayerDiedEvent,
  type PlayerInputCommand,
  type PlayerRespawnedEvent,
  type PlayerStatus,
  type RaceCheckpointEvent,
  type RaceFinishedEvent,
  type RelayInputPayload,
  type RoomPhase,
  type SharedVec3,
  type StartSide,
  type WebRTCSignalPayload
} from '@fart-together/shared';
import { shortestAngleDelta } from '../characters/CharacterPlacement';
import { HostSimulationRunner } from './HostSimulationRunner';
import { P2PTransport } from './P2PTransport';
import {
  StateInterpolationBuffer,
  type InterpolatedObstacleState,
  type InterpolatedPlayerState,
  type SampledWorldState,
  type SnapshotFrame
} from './StateInterpolationBuffer';

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';
export type TransportMode = 'local' | 'p2p' | 'relay';

export interface NetworkPlayerMeta {
  id: string;
  nickname: string;
  color: PlayerColor;
  hat?: HippoHat;
  startSide: StartSide;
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
  hostId: string;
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
      hat: HippoHat;
      startSide: StartSide;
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

export interface RoomInfoSnapshot {
  roomId: string;
  hostId: string;
  isHost: boolean;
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
}

export interface NetworkClientCallbacks {
  onStatusChange?: (status: ConnectionStatus) => void;
  onRoomChange?: (info: RoomInfoSnapshot) => void;
  onGameEvent?: (event: { type: string; payload: unknown }) => void;
  onPingChange?: (pingMs: number) => void;
  onTransportModeChange?: (mode: TransportMode) => void;
  onRoomClosed?: (reason: string) => void;
}

function getOrCreateClientId(): string {
  if (typeof window !== 'undefined' && window.sessionStorage) {
    const existing = window.sessionStorage.getItem('ft_client_id');
    if (existing) return existing;
    const created = `c_${Math.random().toString(36).slice(2)}_${Date.now().toString(36)}`;
    window.sessionStorage.setItem('ft_client_id', created);
    return created;
  }
  return `c_${Math.random().toString(36).slice(2)}`;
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
  private isConnecting = false;
  private manualLeave = false;
  private readonly clientId = getOrCreateClientId();
  private lastRoomPhase: RoomPhase = 'LOBBY';
  private lastLevelId = 'canyon-start';
  private hostId = '';
  private localPredictedAngle?: number;
  private p2p?: P2PTransport;
  private hostRunner?: HostSimulationRunner;
  private lastRoomSyncMs = 0;
  private lastTransportMode: TransportMode = 'local';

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

  get isHost(): boolean {
    return Boolean(this.room && this.hostId && this.hostId === this.room.sessionId);
  }

  get phase(): RoomPhase {
    if (this.isHost && this.hostRunner?.isReady && this.lastRoomPhase !== 'LOBBY') {
      return this.hostRunner.currentPhase;
    }
    return this.lastRoomPhase;
  }

  get transportMode(): TransportMode {
    return this.lastTransportMode;
  }

  get currentLevelId(): string {
    if (this.isHost && this.hostRunner?.isReady) {
      return this.hostRunner.currentLevelId;
    }
    return this.lastLevelId;
  }

  async connect(options: JoinGameOptions & { roomId?: string } = {}): Promise<Room<ServerGameStateView>> {
    console.info('[Net] connect() called', { roomId: options.roomId ?? 'create', clientId: this.clientId });
    if (this.isConnecting) {
      console.warn('[Net] connect() blocked: already connecting');
      throw new Error('Connection already in progress.');
    }
    this.isConnecting = true;
    this.manualLeave = false;
    try {
      if (this.room || this.p2p || this.hostRunner) {
        console.info('[Net] Cleaning up previous session before new connect');
        await this.leave();
        this.manualLeave = false;
      }
      this.setStatus('connecting');
      const joinOptions: JoinGameOptions = {
        ...options,
        clientId: options.clientId ?? this.clientId
      };
      const room = options.roomId
        ? await this.client.joinById<ServerGameStateView>(options.roomId, joinOptions)
        : await this.client.joinOrCreate<ServerGameStateView>('game', joinOptions);

      console.info('[Net] Connected to room', { roomId: room.roomId, sessionId: room.sessionId });
      this.attachRoom(room);
      return room;
    } catch (err) {
      console.error('[Net] connect() failed', err);
      this.setStatus('disconnected');
      throw err;
    } finally {
      this.isConnecting = false;
    }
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

  sendSelectSide(startSide: StartSide): void {
    if (!this.room) return;
    this.room.send(CLIENT_MESSAGE.selectSide, { startSide });
  }

  sendSelectColor(color: PlayerColor): void {
    if (!this.room) return;
    this.room.send(CLIENT_MESSAGE.selectColor, { color });
  }

  sendRestartLevel(): void {
    if (!this.room) return;
    if (this.isHost && this.hostRunner?.isReady) {
      this.hostRunner.restartLevel();
      this.pushHostSnapshot(true);
      return;
    }
    this.room.send(CLIENT_MESSAGE.restartLevel, {});
  }

  sendRespawnCheckpoint(): void {
    if (!this.room) return;
    if (this.isHost && this.hostRunner?.isReady) {
      this.hostRunner.respawnAtCheckpoint();
      this.pushHostSnapshot(true);
      return;
    }
    this.room.send(CLIENT_MESSAGE.respawnCheckpoint, {});
  }

  sendNextLevel(): void {
    if (!this.room) return;
    if (this.isHost && this.hostRunner?.isReady) {
      this.hostRunner.advanceToNextLevel();
      this.pushHostSnapshot(true);
      return;
    }
    this.room.send(CLIENT_MESSAGE.nextLevel, {});
  }

  sendRestartCampaign(): void {
    if (!this.room) return;
    if (this.isHost && this.hostRunner?.isReady) {
      this.hostRunner.restartCampaign();
      this.pushHostSnapshot(true);
      return;
    }
    this.room.send(CLIENT_MESSAGE.restartCampaign, {});
  }

  predictLocalOrbit(move: -1 | 0 | 1, dt: number): void {
    if (this.isHost) return; // Host simulates directly at 0ms lag
    if (this.phase === 'RACING' && this.localPredictedAngle !== undefined && move !== 0) {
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

    if (this.isHost && this.hostRunner?.isReady) {
      this.hostRunner.setInput(this.room.sessionId, command);
      return command;
    }

    this.pendingInputs.push({ command, dt });
    if (this.pendingInputs.length > 120) {
      this.pendingInputs.shift();
    }

    const sentP2P = this.hostId ? this.p2p?.sendInputToHost(this.hostId, command) : false;
    if (!sentP2P) {
      this.room.send(CLIENT_MESSAGE.relayInput, command);
    }
    return command;
  }

  /** Called every render frame by SceneManager; steps Host Rapier3D physics at 50 Hz and broadcasts snapshots. */
  stepHost(deltaSeconds: number): void {
    if (!this.isHost || !this.hostRunner?.isReady || !this.room) return;
    const stepped = this.hostRunner.step(deltaSeconds);
    if (stepped) {
      this.pushHostSnapshot(false);
    }
  }

  sampleState(nowMs = performance.now(), interpolationDelayMs = 65): SampledWorldState | undefined {
    if (this.isHost && this.hostRunner?.isReady && this.phase !== 'LOBBY') {
      return this.hostRunner.getSampledWorldState();
    }

    const sampled = this.buffer.sample(nowMs, interpolationDelayMs);
    if (!sampled || !this.room) return sampled;

    const localPlayer = sampled.players.get(this.room.sessionId);
    if (localPlayer && localPlayer.status === 'connected') {
      this.pruneAcknowledgedInputs(localPlayer.lastProcessedInputSequence);
      if (this.localPredictedAngle === undefined || this.phase !== 'RACING') {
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
        hat: player.hat ?? 'none',
        startSide: player.startSide ?? 'back',
        slotIndex: player.slotIndex,
        status: player.status,
        ready: Boolean(player.ready),
        checkpointIndex: player.checkpointIndex
      });
    });
    return list.sort((a, b) => a.slotIndex - b.slotIndex);
  }

  async leave(): Promise<void> {
    console.info('[Net] leave() called', { roomId: this.room?.roomId, sessionId: this.room?.sessionId });
    this.manualLeave = true;
    this.clearReconnectTimer();
    this.clearPingTimer();
    this.reconnectionToken = undefined;
    const room = this.room;
    this.room = undefined;
    this.hostId = '';
    this.lastRoomPhase = 'LOBBY';
    this.lastLevelId = 'canyon-start';
    this.localPredictedAngle = undefined;
    try {
      this.p2p?.dispose();
    } finally {
      this.p2p = undefined;
      try {
        this.hostRunner?.dispose();
      } finally {
        this.hostRunner = undefined;
        this.buffer.clear();
        this.pendingInputs.length = 0;
        this.setStatus('disconnected');
        if (room) {
          try {
            await Promise.race([
              room.leave(true),
              new Promise<void>((resolve) => setTimeout(resolve, 500))
            ]);
          } catch {
            // Ignore socket errors during optimistic leave
          }
        }
      }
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

    this.p2p?.dispose();
    this.p2p = new P2PTransport(
      {
        sendOffer: (targetId, sdp) => room.send(CLIENT_MESSAGE.webrtcOffer, { targetId, sdp }),
        sendAnswer: (targetId, sdp) => room.send(CLIENT_MESSAGE.webrtcAnswer, { targetId, sdp }),
        sendIce: (targetId, candidate) => room.send(CLIENT_MESSAGE.webrtcIce, { targetId, candidate })
      },
      {
        onSnapshot: (snapshot) => {
          if (!this.isHost) {
            this.applyIncomingNetworkSnapshot(snapshot);
          }
        },
        onRemoteInput: (fromId, command) => {
          if (this.isHost) {
            this.hostRunner?.setInput(fromId, command);
          }
        },
        onEvent: (type, payload) => {
          if (!this.isHost) {
            this.callbacks.onGameEvent?.({ type, payload });
          }
        },
        onPong: (sentAt) => {
          const rtt = Math.max(0, Math.round(performance.now() - sentAt));
          this.callbacks.onPingChange?.(rtt);
        },
        onTransportStateChange: () => {
          this.updateTransportMode();
        }
      }
    );

    room.onStateChange((state) => {
      if (this.room !== room) return;
      const prevHost = this.hostId;
      const prevPhase = this.lastRoomPhase;
      this.hostId = state.hostId ?? '';
      this.lastRoomPhase = state.phase ?? 'LOBBY';
      this.lastLevelId = state.levelId ?? this.lastLevelId;
      if (prevHost !== this.hostId || prevPhase !== this.lastRoomPhase) {
        console.info('[Net] Room state update', {
          roomId: room.roomId,
          sessionId: room.sessionId,
          hostId: this.hostId,
          isHost: this.isHost,
          phase: this.lastRoomPhase,
          levelId: this.lastLevelId,
          players: state.players?.size ?? 0
        });
      }

      const playersMeta = this.getPlayersMeta();
      const peerIds = playersMeta.map((p) => p.id);

      if (this.isHost) {
        this.ensureHostRunner(state);
        this.p2p?.syncHostPeers(room.sessionId, peerIds);
      } else {
        this.p2p?.keepOnlyPeer(this.hostId || undefined);
        this.pushColyseusFallbackSnapshot(state);
      }

      this.updateTransportMode();
      if (this.isHost && this.hostRunner?.isReady && this.hostRunner.currentPhase !== 'LOBBY' && this.hostRunner.currentPhase !== 'COUNTDOWN') {
        return;
      }
      if (!this.isHost && this.buffer.size > 0 && state.phase !== 'LOBBY' && state.phase !== 'COUNTDOWN') {
        return;
      }
      this.emitRoomInfoFromColyseus(room, state, playersMeta);
    });

    // WebRTC signaling handlers
    room.onMessage(SERVER_EVENT.webrtcOffer, (payload: WebRTCSignalPayload) => {
      if (payload.fromId && payload.sdp) {
        void this.p2p?.handleOffer(payload.fromId, payload.sdp as RTCSessionDescriptionInit);
      }
    });
    room.onMessage(SERVER_EVENT.webrtcAnswer, (payload: WebRTCSignalPayload) => {
      if (payload.fromId && payload.sdp) {
        void this.p2p?.handleAnswer(payload.fromId, payload.sdp as RTCSessionDescriptionInit);
      }
    });
    room.onMessage(SERVER_EVENT.webrtcIce, (payload: WebRTCSignalPayload) => {
      if (payload.fromId && payload.candidate) {
        void this.p2p?.handleIce(payload.fromId, payload.candidate as RTCIceCandidateInit);
      }
    });

    // Relay fallback handlers
    room.onMessage(SERVER_EVENT.relayInput, (payload: RelayInputPayload) => {
      if (this.isHost && payload?.fromId && payload?.command) {
        this.hostRunner?.setInput(payload.fromId, payload.command);
      }
    });
    room.onMessage(SERVER_EVENT.relaySnapshot, (snapshot: NetworkWorldSnapshot) => {
      if (!this.isHost) {
        this.applyIncomingNetworkSnapshot(snapshot);
      }
    });
    room.onMessage(SERVER_EVENT.relayEvent, (evt: { type: string; payload: unknown }) => {
      if (!this.isHost && evt?.type) {
        this.callbacks.onGameEvent?.(evt);
      }
    });

    // Host-directed lifecycle messages forwarded from Guests via GameRoom
    room.onMessage(CLIENT_MESSAGE.restartLevel, () => {
      if (this.isHost) this.sendRestartLevel();
    });
    room.onMessage(CLIENT_MESSAGE.respawnCheckpoint, () => {
      if (this.isHost) this.sendRespawnCheckpoint();
    });
    room.onMessage(CLIENT_MESSAGE.nextLevel, () => {
      if (this.isHost) this.sendNextLevel();
    });
    room.onMessage(CLIENT_MESSAGE.restartCampaign, () => {
      if (this.isHost) this.sendRestartCampaign();
    });

    // Standard server events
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
    room.onMessage(SERVER_EVENT.restarted, (payload: unknown) => {
      this.callbacks.onGameEvent?.({ type: SERVER_EVENT.restarted, payload });
    });
    room.onMessage(SERVER_EVENT.pong, (payload: { sentAt?: number }) => {
      if (typeof payload?.sentAt === 'number') {
        const rtt = Math.max(0, Math.round(performance.now() - payload.sentAt));
        this.callbacks.onPingChange?.(rtt);
      }
    });

    this.clearPingTimer();
    const sendPing = () => {
      if (this.room !== room || this.status !== 'connected') return;
      if (this.isHost && this.lastTransportMode === 'local') {
        this.callbacks.onPingChange?.(0);
        return;
      }
      const sentP2P =
        !this.isHost && this.hostId
          ? this.p2p?.sendPingToHost(this.hostId, performance.now())
          : false;
      if (!sentP2P) {
        room.send(CLIENT_MESSAGE.ping, { sentAt: performance.now() });
      }
    };
    sendPing();
    this.pingTimer = setInterval(sendPing, 2000);

    room.onError((code, message) => {
      console.error('[Net] room.onError', { roomId: room.roomId, code, message, isCurrent: this.room === room });
      if (this.room !== room || this.disposed || this.manualLeave) return;
      void this.leave().then(() => {
        this.callbacks.onRoomClosed?.('Соединение с комнатой закрыто');
      });
    });

    room.onLeave((code) => {
      console.warn('[Net] room.onLeave', {
        roomId: room.roomId,
        sessionId: room.sessionId,
        code,
        manualLeave: this.manualLeave,
        phase: this.lastRoomPhase,
        isCurrent: this.room === room
      });
      if (this.room !== room) return;
      this.clearPingTimer();
      if (this.disposed || this.manualLeave) return;
      if (code !== 1000 && code !== 4000 && this.lastRoomPhase !== 'LOBBY' && this.reconnectionToken) {
        this.scheduleReconnect(0);
      } else {
        void this.leave().then(() => {
          this.callbacks.onRoomClosed?.('Соединение с комнатой закрыто');
        });
      }
    });
  }

  private ensureHostRunner(state: ServerGameStateView): void {
    if (!this.hostRunner) {
      this.hostRunner = new HostSimulationRunner({
        onEvent: (type, payload) => {
          this.callbacks.onGameEvent?.({ type, payload });
          if (!this.room) return;
          const otherIds = this.getPlayersMeta()
            .map((p) => p.id)
            .filter((id) => id !== this.room!.sessionId);
          const needsRelay = this.p2p?.broadcastEvent(type, payload, otherIds) ?? true;
          if (needsRelay && otherIds.length > 0) {
            this.room.send(CLIENT_MESSAGE.relayEvent, { type, payload });
          }
          this.room.send(CLIENT_MESSAGE.hostEvent, { type, payload });
          if (
            type === SERVER_EVENT.died ||
            type === SERVER_EVENT.respawned ||
            type === SERVER_EVENT.finished ||
            type === SERVER_EVENT.restarted ||
            type === SERVER_EVENT.levelComplete ||
            type === SERVER_EVENT.campaignComplete
          ) {
            this.pushHostSnapshot(true);
          }
        }
      });
      void this.hostRunner.init(state.levelId ?? 'canyon-start').then(() => {
        if (!this.room?.state) return;
        this.hostRunner?.syncRoomMeta(
          this.room.state.phase ?? 'LOBBY',
          this.room.state.levelId ?? 'canyon-start',
          this.getPlayersMeta()
        );
      });
    }

    if (this.hostRunner.isReady) {
      this.hostRunner.syncRoomMeta(
        state.phase ?? 'LOBBY',
        state.levelId ?? 'canyon-start',
        this.getPlayersMeta(),
        {
          checkpointIndex: state.checkpointIndex,
          deathCount: state.deathCount,
          raftHealth: state.raftHealth,
          levelElapsedMs: state.levelElapsedMs,
          totalCampaignMs: state.totalCampaignMs
        }
      );
    }
  }

  private pushHostSnapshot(forceRoomSync: boolean): void {
    if (!this.room || !this.hostRunner?.isReady) return;
    if (this.hostRunner.currentPhase === 'LOBBY' || this.hostRunner.currentPhase === 'COUNTDOWN') return;
    const snapshot = this.hostRunner.getSnapshot();
    const otherIds = this.getPlayersMeta()
      .map((p) => p.id)
      .filter((id) => id !== this.room!.sessionId);

    if (otherIds.length > 0) {
      const needsRelay = this.p2p?.broadcastState(snapshot, otherIds) ?? true;
      if (needsRelay) {
        this.room.send(CLIENT_MESSAGE.relaySnapshot, snapshot);
      }
    }

    const now = performance.now();
    if (forceRoomSync || now - this.lastRoomSyncMs >= 150) {
      this.lastRoomSyncMs = now;
      this.room.send(CLIENT_MESSAGE.hostSnapshot, snapshot);
      const lvlIdx = LEVELS.findIndex((l) => l.id === snapshot.levelId);
      this.callbacks.onRoomChange?.({
        roomId: this.room.roomId,
        hostId: this.hostId,
        isHost: true,
        phase: snapshot.phase,
        levelId: snapshot.levelId,
        currentLevelIndex: lvlIdx >= 0 ? lvlIdx : 0,
        totalLevels: LEVELS.length,
        checkpointIndex: snapshot.checkpointIndex,
        countdownRemainingMs: snapshot.countdownRemainingMs,
        levelElapsedMs: snapshot.levelElapsedMs,
        totalCampaignMs: snapshot.totalCampaignMs,
        nextLevelCountdownMs: snapshot.nextLevelCountdownMs,
        raftHealth: snapshot.raftHealth,
        maxRaftHealth: snapshot.maxRaftHealth,
        deathCount: snapshot.deathCount,
        raftX: snapshot.raft.position.x,
        sessionId: this.room.sessionId,
        players: this.getPlayersMeta()
      });
    }
  }

  private applyIncomingNetworkSnapshot(snapshot: NetworkWorldSnapshot): void {
    if (!snapshot || !this.room) return;
    const phaseChanged = snapshot.phase !== this.lastRoomPhase;
    const levelChanged = snapshot.levelId !== this.lastLevelId;
    this.lastRoomPhase = snapshot.phase;
    this.lastLevelId = snapshot.levelId;

    // Source of truth for players is strictly room.state.players from Colyseus
    const authoritativePlayers = this.room.state?.players;
    const players = new Map<string, InterpolatedPlayerState>();
    for (const p of snapshot.players) {
      if (authoritativePlayers && !authoritativePlayers.has(p.id)) {
        continue;
      }
      players.set(p.id, {
        id: p.id,
        orbitAngle: p.orbitAngle,
        gasActive: p.gasActive,
        status: p.status,
        lastProcessedInputSequence: p.lastProcessedInputSequence
      });
    }

    const obstacles = new Map<string, InterpolatedObstacleState>();
    for (const o of snapshot.obstacles) {
      obstacles.set(o.id, {
        id: o.id,
        position: o.position,
        rotationY: o.rotationY,
        openProgress: o.openProgress,
        active: o.active
      });
    }

    this.buffer.push({
      receivedAtMs: performance.now(),
      serverTick: snapshot.tick,
      raft: snapshot.raft,
      players,
      obstacles
    });

    const now = performance.now();
    if (phaseChanged || levelChanged || now - this.lastRoomSyncMs >= 100) {
      this.lastRoomSyncMs = now;
      const lvlIdx = LEVELS.findIndex((l) => l.id === snapshot.levelId);
      this.callbacks.onRoomChange?.({
        roomId: this.room.roomId,
        hostId: this.hostId,
        isHost: false,
        phase: snapshot.phase,
        levelId: snapshot.levelId,
        currentLevelIndex: lvlIdx >= 0 ? lvlIdx : 0,
        totalLevels: LEVELS.length,
        checkpointIndex: snapshot.checkpointIndex,
        countdownRemainingMs: snapshot.countdownRemainingMs,
        levelElapsedMs: snapshot.levelElapsedMs,
        totalCampaignMs: snapshot.totalCampaignMs,
        nextLevelCountdownMs: snapshot.nextLevelCountdownMs,
        raftHealth: snapshot.raftHealth,
        maxRaftHealth: snapshot.maxRaftHealth,
        deathCount: snapshot.deathCount,
        raftX: snapshot.raft.position.x,
        sessionId: this.room.sessionId,
        players: this.getPlayersMeta()
      });
    }
  }

  private pushColyseusFallbackSnapshot(state: ServerGameStateView): void {
    if (state.phase === 'LOBBY') {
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
  }

  private emitRoomInfoFromColyseus(
    room: Room<ServerGameStateView>,
    state: ServerGameStateView,
    playersMeta: NetworkPlayerMeta[]
  ): void {
    this.callbacks.onRoomChange?.({
      roomId: room.roomId,
      hostId: this.hostId,
      isHost: this.isHost,
      phase: this.lastRoomPhase,
      levelId: state.levelId ?? 'canyon-start',
      currentLevelIndex: state.currentLevelIndex ?? 0,
      totalLevels: state.totalLevels ?? LEVELS.length,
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
      players: playersMeta
    });
  }

  private updateTransportMode(): void {
    const peerIds = this.getPlayersMeta().map((p) => p.id);
    const mode = this.p2p
      ? this.p2p.getTransportMode(this.isHost, this.hostId || undefined, peerIds)
      : 'relay';
    if (mode !== this.lastTransportMode) {
      this.lastTransportMode = mode;
      this.callbacks.onTransportModeChange?.(mode);
    }
  }

  private pruneAcknowledgedInputs(lastProcessedSequence: number): void {
    while (this.pendingInputs.length > 0 && this.pendingInputs[0]!.command.sequence <= lastProcessedSequence) {
      this.pendingInputs.shift();
    }
  }

  private scheduleReconnect(attempt: number): void {
    if (this.disposed || !this.reconnectionToken) return;
    console.info('[Net] scheduleReconnect', { attempt });
    this.setStatus('reconnecting');
    const delayMs = Math.min(500 * Math.pow(2, attempt), 4000);
    this.clearReconnectTimer();
    this.reconnectTimer = setTimeout(async () => {
      if (this.disposed || !this.reconnectionToken) return;
      try {
        console.info('[Net] Attempting reconnect', { attempt });
        const room = await this.client.reconnect<ServerGameStateView>(this.reconnectionToken);
        console.info('[Net] Reconnected successfully', { roomId: room.roomId, sessionId: room.sessionId });
        this.attachRoom(room);
      } catch (err) {
        console.warn('[Net] Reconnect attempt failed', { attempt, err });
        if (attempt < 3) {
          this.scheduleReconnect(attempt + 1);
        } else {
          this.reconnectionToken = undefined;
          void this.leave().then(() => {
            this.callbacks.onRoomClosed?.('Соединение с комнатой закрыто');
          });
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
