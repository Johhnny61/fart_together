import { Room, type Client } from '@colyseus/core';
import { GAME_CONFIG, LEVELS, getLevelById } from '@fart-together/game-config';
import {
  CLIENT_MESSAGE,
  HIPPO_COLORS,
  PROTOCOL_VERSION,
  SERVER_EVENT,
  START_SIDES,
  startSideOrbitAngle,
  type HippoHat,
  type JoinGameOptions,
  type NetworkWorldSnapshot,
  type PlayerColor,
  type ReadyCommand,
  type SelectLevelCommand,
  type StartGameCommand,
  type StartSide,
  type WebRTCSignalPayload
} from '@fart-together/shared';
import { createGameState, GameState, ObstacleState, PlayerState, setVec3 } from '../state/GameState.js';

const VALID_HATS: readonly HippoHat[] = ['none', 'crown', 'duck', 'pirate', 'glasses'];
const RECONNECT_GRACE_SECONDS = 2;
const COUNTDOWN_DURATION_MS = 3000;

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export class GameRoom extends Room<{ state: GameState }> {
  override maxClients = GAME_CONFIG.room.maxPlayers;
  private nextPlayerNumber = 1;
  private countdownTimer?: ReturnType<typeof setInterval>;
  private readonly clientIdsBySession = new Map<string, string>();

  override async onCreate(options: JoinGameOptions = {}): Promise<void> {
    this.setState(createGameState());
    this.setMetadata({ kind: 'game', protocolVersion: PROTOCOL_VERSION });
    const level = getLevelById(options.levelId ?? LEVELS[0]!.id);
    this.applyLevelMetadata(level.id);
    this.setPatchRate(33);

    this.onMessage(CLIENT_MESSAGE.start, (_client, command: unknown) => this.startGame(command as StartGameCommand));
    this.onMessage(CLIENT_MESSAGE.ready, (client, command: unknown) => this.setReady(client, command));
    this.onMessage(CLIENT_MESSAGE.selectLevel, (client, command: unknown) => this.selectLevel(client, command));
    this.onMessage(CLIENT_MESSAGE.selectHat, (client, command: unknown) => this.selectHat(client, command));
    this.onMessage(CLIENT_MESSAGE.selectSide, (client, command: unknown) => this.selectSide(client, command));
    this.onMessage(CLIENT_MESSAGE.selectColor, (client, command: unknown) => this.selectColor(client, command));

    this.onMessage(CLIENT_MESSAGE.restartLevel, (client) => {
      if (this.state.phase === 'LOBBY') return;
      this.forwardToHost(CLIENT_MESSAGE.restartLevel, { fromId: client.sessionId });
    });

    this.onMessage(CLIENT_MESSAGE.respawnCheckpoint, (client) => {
      if (this.state.phase !== 'RACING') return;
      this.forwardToHost(CLIENT_MESSAGE.respawnCheckpoint, { fromId: client.sessionId });
    });

    this.onMessage(CLIENT_MESSAGE.nextLevel, (client) => {
      this.forwardToHost(CLIENT_MESSAGE.nextLevel, { fromId: client.sessionId });
    });

    this.onMessage(CLIENT_MESSAGE.restartCampaign, (client) => {
      this.forwardToHost(CLIENT_MESSAGE.restartCampaign, { fromId: client.sessionId });
    });

    this.onMessage(CLIENT_MESSAGE.ping, (client, payload: unknown) => {
      client.send(SERVER_EVENT.pong, payload);
    });

    // WebRTC signaling relay
    this.onMessage(CLIENT_MESSAGE.webrtcOffer, (client, payload: unknown) => {
      this.relaySignal(client, SERVER_EVENT.webrtcOffer, payload);
    });
    this.onMessage(CLIENT_MESSAGE.webrtcAnswer, (client, payload: unknown) => {
      this.relaySignal(client, SERVER_EVENT.webrtcAnswer, payload);
    });
    this.onMessage(CLIENT_MESSAGE.webrtcIce, (client, payload: unknown) => {
      this.relaySignal(client, SERVER_EVENT.webrtcIce, payload);
    });

    // Fallback relay when WebRTC P2P is unavailable (strict NAT / blocked UDP)
    this.onMessage(CLIENT_MESSAGE.relayInput, (client, command: unknown) => {
      this.forwardToHost(SERVER_EVENT.relayInput, { fromId: client.sessionId, command });
    });
    this.onMessage(CLIENT_MESSAGE.input, (client, command: unknown) => {
      if (client.sessionId !== this.state.hostId) {
        this.forwardToHost(SERVER_EVENT.relayInput, { fromId: client.sessionId, command });
      }
    });
    this.onMessage(CLIENT_MESSAGE.relaySnapshot, (client, snapshot: unknown) => {
      if (client.sessionId !== this.state.hostId) return;
      this.applyHostSnapshotSummary(snapshot as NetworkWorldSnapshot);
      this.broadcast(SERVER_EVENT.relaySnapshot, snapshot, { except: client });
    });
    this.onMessage(CLIENT_MESSAGE.relayEvent, (client, event: unknown) => {
      if (client.sessionId !== this.state.hostId) return;
      this.broadcast(SERVER_EVENT.relayEvent, event, { except: client });
    });

    // Authoritative Host -> Room state sync (low-rate metadata for late joiners & HUD)
    this.onMessage(CLIENT_MESSAGE.hostSnapshot, (client, snapshot: unknown) => {
      if (client.sessionId !== this.state.hostId) return;
      this.applyHostSnapshotSummary(snapshot as NetworkWorldSnapshot);
    });
    this.onMessage(CLIENT_MESSAGE.hostEvent, (client, event: unknown) => {
      if (client.sessionId !== this.state.hostId) return;
      const evt = event as { type?: string; payload?: unknown };
      if (evt?.type) {
        this.broadcast(evt.type, evt.payload ?? {}, { except: client });
      }
    });
  }

  override onJoin(client: Client, options: JoinGameOptions = {}): void {
    console.info('[Room] onJoin', {
      roomId: this.roomId,
      sessionId: client.sessionId,
      clientId: options.clientId,
      phase: this.state.phase,
      playersBefore: this.state.players.size
    });
    // Evict any existing ghost session with the same clientId
    if (typeof options.clientId === 'string' && options.clientId.length > 0) {
      for (const [existingSessionId, existingClientId] of [...this.clientIdsBySession.entries()]) {
        if (existingClientId === options.clientId && existingSessionId !== client.sessionId) {
          console.warn('[Room] Evicting stale session for clientId', {
            oldSessionId: existingSessionId,
            newSessionId: client.sessionId,
            clientId: options.clientId
          });
          this.clientIdsBySession.delete(existingSessionId);
          this.state.players.delete(existingSessionId);
          const staleClient = this.clients.find((c) => c.sessionId === existingSessionId);
          staleClient?.leave(4000, 'Replaced by newer session');
        }
      }
      this.clientIdsBySession.set(client.sessionId, options.clientId);
    }

    const player = new PlayerState();
    player.id = client.sessionId;
    player.nickname = sanitizeNickname(options.nickname) ?? `Hippo ${this.nextPlayerNumber++}`;
    player.color = this.assignColor(options.color);
    player.hat = VALID_HATS.includes(options.hat as HippoHat) ? (options.hat as HippoHat) : 'none';
    player.startSide = START_SIDES.includes(options.startSide as StartSide) ? (options.startSide as StartSide) : 'back';
    player.slotIndex = this.assignSlotIndex();
    player.status = 'connected';
    player.ready = false;
    player.checkpointIndex = 0;
    player.respawnAtTick = 0;
    this.state.players.set(client.sessionId, player);

    if (!this.state.hostId || !this.state.players.has(this.state.hostId)) {
      this.state.hostId = client.sessionId;
    }

    this.recomputeLobbyOrbitAngles();
  }

  override async onDrop(client: Client): Promise<void> {
    const player = this.state.players.get(client.sessionId);
    if (!player || this.state.phase === 'LOBBY' || this.state.phase === 'CAMPAIGN_COMPLETE') return;
    player.status = 'disconnected';
    player.gasActive = false;
    try {
      await this.allowReconnection(client, RECONNECT_GRACE_SECONDS);
    } catch {
      // Reconnection timed out or rejected; Colyseus will invoke onLeave.
    }
  }

  override onReconnect(client: Client): void {
    const player = this.state.players.get(client.sessionId);
    if (!player) return;
    if (player.status === 'disconnected') {
      player.status = this.state.phase === 'DEAD' ? 'dead' : 'connected';
    }
  }

  override onLeave(client: Client): void {
    console.info('[Room] onLeave', {
      roomId: this.roomId,
      sessionId: client.sessionId,
      wasHost: this.state.hostId === client.sessionId,
      remaining: this.state.players.size - 1
    });
    this.clientIdsBySession.delete(client.sessionId);
    this.state.players.delete(client.sessionId);

    // Host migration: promote the next connected player if the current host left
    if (this.state.hostId === client.sessionId) {
      let nextHost = '';
      this.state.players.forEach((p) => {
        if (!nextHost && p.status !== 'disconnected') {
          nextHost = p.id;
        }
      });
      if (!nextHost) {
        const first = this.state.players.keys().next();
        nextHost = first.done ? '' : first.value;
      }
      this.state.hostId = nextHost;
    }

    if (this.state.players.size === 0) {
      this.clearCountdown();
      this.state.phase = 'LOBBY';
      this.state.countdownRemainingMs = 0;
      this.state.nextLevelCountdownMs = 0;
      this.state.checkpointIndex = 0;
      this.state.levelElapsedMs = 0;
      this.state.totalCampaignMs = 0;
      this.state.deathCount = 0;
      this.state.tick = 0;
      this.state.hostId = '';
      this.applyLevelMetadata(this.state.levelId);
    } else {
      this.recomputeLobbyOrbitAngles();
    }
  }

  override onDispose(): void {
    this.clearCountdown();
  }

  private relaySignal(sender: Client, event: string, rawPayload: unknown): void {
    const payload = rawPayload as WebRTCSignalPayload | undefined;
    if (!payload || typeof payload.targetId !== 'string') return;
    const target = this.clients.find((c) => c.sessionId === payload.targetId);
    if (!target) return;
    target.send(event, { ...payload, fromId: sender.sessionId });
  }

  private forwardToHost(event: string, payload: unknown): void {
    const hostClient = this.clients.find((c) => c.sessionId === this.state.hostId);
    if (hostClient) {
      hostClient.send(event, payload);
    }
  }

  private applyHostSnapshotSummary(snapshot: NetworkWorldSnapshot): void {
    if (!snapshot || typeof snapshot !== 'object') return;
    try {
      if (snapshot.phase && this.state.phase !== 'LOBBY' && this.state.phase !== 'COUNTDOWN') {
        this.state.phase = snapshot.phase;
      }
      if (snapshot.levelId && snapshot.levelId !== this.state.levelId) {
        this.applyLevelMetadata(snapshot.levelId);
      }
      if (typeof snapshot.tick === 'number') this.state.tick = snapshot.tick;
      if (typeof snapshot.checkpointIndex === 'number') this.state.checkpointIndex = snapshot.checkpointIndex;
      if (typeof snapshot.levelElapsedMs === 'number') this.state.levelElapsedMs = snapshot.levelElapsedMs;
      if (typeof snapshot.totalCampaignMs === 'number') this.state.totalCampaignMs = snapshot.totalCampaignMs;
      if (typeof snapshot.countdownRemainingMs === 'number') this.state.countdownRemainingMs = snapshot.countdownRemainingMs;
      if (typeof snapshot.nextLevelCountdownMs === 'number') this.state.nextLevelCountdownMs = snapshot.nextLevelCountdownMs;
      if (typeof snapshot.raftHealth === 'number') this.state.raftHealth = snapshot.raftHealth;
      if (typeof snapshot.maxRaftHealth === 'number') this.state.maxRaftHealth = snapshot.maxRaftHealth;
      if (typeof snapshot.deathCount === 'number') this.state.deathCount = snapshot.deathCount;

      if (snapshot.raft?.position && snapshot.raft?.linearVelocity) {
        setVec3(
          this.state.raft.position,
          round2(snapshot.raft.position.x),
          round2(snapshot.raft.position.y),
          round2(snapshot.raft.position.z)
        );
        setVec3(
          this.state.raft.linearVelocity,
          round2(snapshot.raft.linearVelocity.x),
          round2(snapshot.raft.linearVelocity.y),
          round2(snapshot.raft.linearVelocity.z)
        );
        this.state.raft.rotationY = round2(snapshot.raft.rotationY ?? 0);
        this.state.raft.angularVelocityY = round2(snapshot.raft.angularVelocityY ?? 0);
      }

      if (Array.isArray(snapshot.players)) {
        for (const sp of snapshot.players) {
          const ps = this.state.players.get(sp.id);
          if (!ps) continue;
          ps.orbitAngle = round2(sp.orbitAngle);
          ps.gasActive = sp.gasActive;
          ps.status = sp.status;
          ps.checkpointIndex = sp.checkpointIndex;
          ps.lastProcessedInputSequence = sp.lastProcessedInputSequence;
        }
      }
    } catch (err) {
      console.error('[Room] applyHostSnapshotSummary failed', err);
    }
  }

  private applyLevelMetadata(levelId: string): void {
    const level = getLevelById(levelId);
    const idx = LEVELS.findIndex((l) => l.id === level.id);
    this.state.levelId = level.id;
    this.state.currentLevelIndex = idx >= 0 ? idx : 0;
    this.state.totalLevels = LEVELS.length;
    this.state.maxRaftHealth = GAME_CONFIG.raft.maxHealth;
    this.state.raftHealth = GAME_CONFIG.raft.maxHealth;
    setVec3(
      this.state.raft.position,
      round2(level.startPosition.x),
      round2(level.startPosition.y),
      round2(level.startPosition.z)
    );
    setVec3(this.state.raft.linearVelocity, 0, 0, 0);
    this.state.raft.rotationY = 0;
    this.state.raft.angularVelocityY = 0;

    this.state.obstacles.clear();
    for (const obs of level.obstacles) {
      const o = new ObstacleState();
      o.id = obs.id;
      o.type = obs.type;
      o.active = true;
      o.rotationY = round2((obs as { rotationY?: number }).rotationY ?? 0);
      o.openProgress = 0;
      setVec3(o.position, round2(obs.position.x), round2(obs.position.y), round2(obs.position.z));
      this.state.obstacles.set(obs.id, o);
    }
  }

  private setReady(client: Client, command: unknown): void {
    const player = this.state.players.get(client.sessionId);
    if (!player || this.state.phase !== 'LOBBY') return;
    if (!command || typeof (command as ReadyCommand).ready !== 'boolean') return;
    player.ready = (command as ReadyCommand).ready;
  }

  private selectLevel(client: Client, command: unknown): void {
    if (this.state.phase !== 'LOBBY') return;
    if (client.sessionId !== this.state.hostId && this.state.players.size > 1) return;
    if (!command || typeof (command as SelectLevelCommand).levelId !== 'string') return;
    this.applyLevelMetadata((command as SelectLevelCommand).levelId);
  }

  private selectHat(client: Client, command: unknown): void {
    const player = this.state.players.get(client.sessionId);
    if (!player || !command || typeof command !== 'object') return;
    const hat = (command as { hat?: unknown }).hat;
    if (typeof hat === 'string' && VALID_HATS.includes(hat as HippoHat)) {
      player.hat = hat as HippoHat;
    }
  }

  private selectSide(client: Client, command: unknown): void {
    const player = this.state.players.get(client.sessionId);
    if (!player || this.state.phase !== 'LOBBY' || !command || typeof command !== 'object') return;
    const side = (command as { startSide?: unknown }).startSide;
    if (typeof side === 'string' && START_SIDES.includes(side as StartSide)) {
      player.startSide = side as StartSide;
      this.recomputeLobbyOrbitAngles();
    }
  }

  private selectColor(client: Client, command: unknown): void {
    const player = this.state.players.get(client.sessionId);
    if (!player || this.state.phase !== 'LOBBY' || !command || typeof command !== 'object') return;
    const color = (command as { color?: unknown }).color;
    if (typeof color === 'string' && HIPPO_COLORS.includes(color as (typeof HIPPO_COLORS)[number])) {
      player.color = color as PlayerColor;
    }
  }

  private startGame(command: StartGameCommand = {}): void {
    if (this.state.phase !== 'LOBBY' || this.state.players.size === 0) return;
    if (!command.force && this.state.players.size > 1) {
      let allReady = true;
      this.state.players.forEach((p) => {
        if (!p.ready) allReady = false;
      });
      if (!allReady) return;
    }

    this.state.deathCount = 0;
    this.state.totalCampaignMs = 0;
    this.state.levelElapsedMs = 0;
    this.state.checkpointIndex = 0;
    this.recomputeLobbyOrbitAngles();

    if (command.force) {
      this.state.phase = 'RACING';
      this.state.countdownRemainingMs = 0;
      this.broadcast(SERVER_EVENT.started, { startedAtTick: this.state.tick });
    } else {
      this.state.phase = 'COUNTDOWN';
      this.state.countdownRemainingMs = COUNTDOWN_DURATION_MS;
      this.clearCountdown();
      this.countdownTimer = setInterval(() => {
        this.state.countdownRemainingMs = Math.max(0, this.state.countdownRemainingMs - 100);
        if (this.state.countdownRemainingMs === 0) {
          this.clearCountdown();
          this.state.phase = 'RACING';
          this.broadcast(SERVER_EVENT.started, { startedAtTick: this.state.tick });
        }
      }, 100);
    }
  }

  private clearCountdown(): void {
    if (this.countdownTimer !== undefined) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = undefined;
    }
  }

  private recomputeLobbyOrbitAngles(): void {
    const bySide = new Map<StartSide, PlayerState[]>();
    this.state.players.forEach((p) => {
      const list = bySide.get(p.startSide) ?? [];
      list.push(p);
      bySide.set(p.startSide, list);
    });
    bySide.forEach((group, side) => {
      group.sort((a, b) => a.slotIndex - b.slotIndex);
      group.forEach((p, idx) => {
        p.orbitAngle = round2(startSideOrbitAngle(side, idx, group.length));
      });
    });
  }

  private assignColor(preferred?: PlayerColor): PlayerColor {
    if (preferred && HIPPO_COLORS.includes(preferred as (typeof HIPPO_COLORS)[number])) {
      return preferred;
    }
    const occupied = new Set<PlayerColor>();
    this.state.players.forEach((p) => occupied.add(p.color));
    return HIPPO_COLORS.find((color) => !occupied.has(color)) ?? HIPPO_COLORS[0]!;
  }

  private assignSlotIndex(): number {
    const occupied = new Set<number>();
    this.state.players.forEach((p) => occupied.add(p.slotIndex));
    for (let slot = 0; slot < GAME_CONFIG.room.maxPlayers; slot += 1) {
      if (!occupied.has(slot)) return slot;
    }
    return 0;
  }
}

function sanitizeNickname(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const name = value.trim().slice(0, 20);
  return name || undefined;
}
