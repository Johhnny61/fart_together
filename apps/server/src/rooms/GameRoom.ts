import { Room, type Client } from '@colyseus/core';
import { GAME_CONFIG } from '@fart-together/game-config';
import {
  CLIENT_MESSAGE,
  PROTOCOL_VERSION,
  SERVER_EVENT,
  characterOrbitAngle,
  type HippoHat,
  type JoinGameOptions,
  type PlayerColor,
  type PlayerInputCommand,
  type ReadyCommand,
  type SelectLevelCommand,
  type StartGameCommand
} from '@fart-together/shared';
import { CheckpointManager } from '../levels/CheckpointManager.js';
import { FinishZone } from '../levels/FinishZone.js';
import { LevelManager } from '../levels/LevelManager.js';
import { RaftSimulation } from '../simulation/RaftSimulation.js';
import { createGameState, GameState, ObstacleState, PlayerState, setVec3 } from '../state/GameState.js';

const COLORS: readonly PlayerColor[] = ['red', 'blue', 'green', 'yellow'];
const VALID_HATS: readonly HippoHat[] = ['none', 'crown', 'duck', 'pirate', 'glasses'];
const RECONNECT_GRACE_SECONDS = 15;
const COUNTDOWN_DURATION_MS = 3000;
const LEVEL_COMPLETE_DELAY_MS = 5000;

interface ServerPlayer { state: PlayerState; orbitAngle: number; input: PlayerInputCommand; }

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export class GameRoom extends Room<{ state: GameState }> {
  override maxClients = GAME_CONFIG.room.maxPlayers;
  private simulation?: RaftSimulation;
  private levelManager = new LevelManager();
  private checkpointManager?: CheckpointManager;
  private finishZone?: FinishZone;
  private readonly serverPlayers = new Map<string, ServerPlayer>();
  private nextPlayerNumber = 1;
  private teamRespawnAtTick = 0;
  private invulnerableUntilTick = 0;

  override async onCreate(options: JoinGameOptions = {}): Promise<void> {
    this.setState(createGameState());
    this.setMetadata({ kind: 'game', protocolVersion: PROTOCOL_VERSION });
    this.levelManager = new LevelManager(options.levelId);
    const level = this.levelManager.level;
    this.state.levelId = level.id;
    this.state.currentLevelIndex = this.levelManager.currentLevelIndex;
    this.state.totalLevels = this.levelManager.totalLevels;
    this.state.maxRaftHealth = GAME_CONFIG.raft.maxHealth;
    this.state.raftHealth = GAME_CONFIG.raft.maxHealth;
    this.checkpointManager = new CheckpointManager(level.startPosition, level.checkpoints);
    this.finishZone = new FinishZone(level.finishZone);

    this.simulation = new RaftSimulation(
      this.levelManager.getScaledObstacles(),
      level.startPosition,
      level.trackGeometry.segments,
      level.mesas
    );
    this.syncObstaclesToState();
    setVec3(
      this.state.raft.position,
      round2(level.startPosition.x),
      round2(level.startPosition.y),
      round2(level.startPosition.z)
    );

    this.setPatchRate(33);
    this.setSimulationInterval((deltaTime) => this.simulate(deltaTime), 1000 / GAME_CONFIG.simulation.tickRateHz);
    this.onMessage(CLIENT_MESSAGE.input, (client, command: unknown) => this.setInput(client, command));
    this.onMessage(CLIENT_MESSAGE.start, (_client, command: unknown) => this.startGame(command as StartGameCommand));
    this.onMessage(CLIENT_MESSAGE.ready, (client, command: unknown) => this.setReady(client, command));
    this.onMessage(CLIENT_MESSAGE.selectLevel, (_client, command: unknown) => this.selectLevel(command));
    this.onMessage(CLIENT_MESSAGE.selectHat, (client, command: unknown) => this.selectHat(client, command));
    this.onMessage(CLIENT_MESSAGE.nextLevel, () => this.advanceToNextLevel(true));
    this.onMessage(CLIENT_MESSAGE.restartCampaign, () => this.restartCampaign());
    this.onMessage(CLIENT_MESSAGE.ping, (client, payload: unknown) => {
      client.send(SERVER_EVENT.pong, payload);
    });
  }

  override onJoin(client: Client, options: JoinGameOptions = {}): void {
    const player = new PlayerState();
    player.id = client.sessionId;
    player.nickname = sanitizeNickname(options.nickname) ?? `Hippo ${this.nextPlayerNumber++}`;
    player.color = this.assignColor();
    player.hat = VALID_HATS.includes(options.hat as HippoHat) ? (options.hat as HippoHat) : 'none';
    player.slotIndex = this.assignSlotIndex();
    const orbitAngle = characterOrbitAngle(player.slotIndex, GAME_CONFIG.room.maxPlayers);
    player.orbitAngle = round2(orbitAngle);
    player.status = 'connected';
    player.ready = false;
    player.checkpointIndex = 0;
    player.respawnAtTick = 0;
    this.serverPlayers.set(client.sessionId, { state: player, orbitAngle, input: { move: 0, gas: false, sequence: 0 } });
    this.state.players.set(client.sessionId, player);
  }

  override async onDrop(client: Client): Promise<void> {
    const player = this.serverPlayers.get(client.sessionId);
    if (!player || this.state.phase === 'LOBBY' || this.state.phase === 'CAMPAIGN_COMPLETE') return;
    player.state.status = 'disconnected';
    player.state.gasActive = false;
    player.input = { move: 0, gas: false, sequence: player.input.sequence };
    try {
      await this.allowReconnection(client, RECONNECT_GRACE_SECONDS);
    } catch {
      // Reconnection timed out or rejected; Colyseus will invoke onLeave.
    }
  }

  override onReconnect(client: Client): void {
    const player = this.serverPlayers.get(client.sessionId);
    if (!player) return;
    if (player.state.status === 'disconnected') {
      player.state.status = this.state.phase === 'DEAD' ? 'dead' : 'connected';
    }
  }

  override onLeave(client: Client): void {
    this.serverPlayers.delete(client.sessionId);
    this.state.players.delete(client.sessionId);
    if (this.serverPlayers.size === 0) {
      this.state.phase = 'LOBBY';
      this.state.countdownRemainingMs = 0;
      this.state.nextLevelCountdownMs = 0;
      this.state.checkpointIndex = 0;
      this.state.levelElapsedMs = 0;
      this.state.totalCampaignMs = 0;
      this.state.deathCount = 0;
      const start = this.levelManager.level.startPosition;
      this.checkpointManager?.reset(start);
      this.simulation?.reset(start);
      void this.unlock();
    }
  }

  override onDispose(): void {
    this.simulation?.dispose();
    this.simulation = undefined;
  }

  /** Exposed for unit/integration tests to verify zero Rapier body leaks across level transitions. */
  getPhysicsBodyCount(): number {
    return this.simulation?.world.bodies.len() ?? 0;
  }

  startGame(command?: StartGameCommand): void {
    if (this.state.phase !== 'LOBBY' || this.serverPlayers.size === 0) return;
    void this.lock();
    this.state.levelElapsedMs = 0;
    if (command?.force) {
      this.beginRacing();
      return;
    }
    this.state.phase = 'COUNTDOWN';
    this.state.countdownRemainingMs = COUNTDOWN_DURATION_MS;
  }

  private beginRacing(): void {
    this.state.phase = 'RACING';
    this.state.countdownRemainingMs = 0;
    this.state.startedAtTick = this.state.tick;
    this.broadcast(SERVER_EVENT.started, { startedAtTick: this.state.startedAtTick });
  }

  private selectLevel(command: unknown): void {
    if (
      (this.state.phase !== 'LOBBY' && this.state.phase !== 'CAMPAIGN_COMPLETE') ||
      !command ||
      typeof command !== 'object'
    ) {
      return;
    }
    const { levelId } = command as Partial<SelectLevelCommand>;
    if (typeof levelId !== 'string') return;
    this.loadLevelIntoRoom(levelId);
    this.state.phase = 'LOBBY';
    void this.unlock();
  }

  private loadLevelIntoRoom(levelId: string): void {
    const level = this.levelManager.selectLevel(levelId);
    this.state.levelId = level.id;
    this.state.currentLevelIndex = this.levelManager.currentLevelIndex;
    this.state.totalLevels = this.levelManager.totalLevels;
    this.state.checkpointIndex = 0;
    this.state.levelElapsedMs = 0;
    this.state.raftHealth = this.state.maxRaftHealth;
    this.invulnerableUntilTick = 0;
    this.checkpointManager = new CheckpointManager(level.startPosition, level.checkpoints);
    this.finishZone = new FinishZone(level.finishZone);
    this.simulation?.reloadObstacles(
      this.levelManager.getScaledObstacles(),
      level.startPosition,
      level.trackGeometry.segments,
      level.mesas
    );
    this.syncObstaclesToState();
    this.syncRaftFromSim();

    for (const player of this.serverPlayers.values()) {
      if (player.state.status !== 'disconnected') {
        player.state.status = 'connected';
      }
      player.state.gasActive = false;
      player.state.checkpointIndex = 0;
      player.orbitAngle = characterOrbitAngle(player.state.slotIndex, GAME_CONFIG.room.maxPlayers);
      player.state.orbitAngle = round2(player.orbitAngle);
      player.input = { move: 0, gas: false, sequence: player.input.sequence };
    }
  }

  private advanceToNextLevel(forceImmediate = false): void {
    if (this.state.phase !== 'LEVEL_COMPLETE') return;
    const next = this.levelManager.advanceToNextLevel();
    if (!next) {
      this.state.phase = 'CAMPAIGN_COMPLETE';
      this.broadcast(SERVER_EVENT.campaignComplete, { totalCampaignMs: this.state.totalCampaignMs });
      return;
    }
    this.loadLevelIntoRoom(next.id);
    this.state.nextLevelCountdownMs = 0;
    if (forceImmediate) {
      this.beginRacing();
    } else {
      this.state.phase = 'COUNTDOWN';
      this.state.countdownRemainingMs = COUNTDOWN_DURATION_MS;
    }
  }

  private restartCampaign(): void {
    if (this.state.phase !== 'CAMPAIGN_COMPLETE' && this.state.phase !== 'LEVEL_COMPLETE') return;
    this.state.totalCampaignMs = 0;
    this.loadLevelIntoRoom(this.levelManager.availableLevels[0]!.id);
    this.state.phase = 'COUNTDOWN';
    this.state.countdownRemainingMs = COUNTDOWN_DURATION_MS;
  }

  private selectHat(client: Client, command: unknown): void {
    const player = this.serverPlayers.get(client.sessionId);
    if (!player || this.state.phase !== 'LOBBY' || !command || typeof command !== 'object') return;
    const hat = (command as { hat?: unknown }).hat;
    if (typeof hat === 'string' && VALID_HATS.includes(hat as HippoHat)) {
      player.state.hat = hat as HippoHat;
    }
  }

  private setReady(client: Client, command: unknown): void {
    const player = this.serverPlayers.get(client.sessionId);
    if (!player || this.state.phase !== 'LOBBY' || !command || typeof command !== 'object') return;
    const { ready } = command as Partial<ReadyCommand>;
    if (typeof ready === 'boolean') {
      player.state.ready = ready;
    }
  }

  private simulate(_deltaTime: number): void {
    const stepMs = 1000 / GAME_CONFIG.simulation.tickRateHz;
    this.state.tick += 1;
    this.state.serverTimeMs = Date.now();
    if (!this.simulation) return;

    if (this.state.phase === 'COUNTDOWN') {
      this.state.countdownRemainingMs = Math.max(0, this.state.countdownRemainingMs - stepMs);
      if (this.state.countdownRemainingMs === 0) {
        this.beginRacing();
      }
      return;
    }

    if (this.state.phase === 'LEVEL_COMPLETE') {
      this.state.nextLevelCountdownMs = Math.max(0, this.state.nextLevelCountdownMs - stepMs);
      if (this.state.nextLevelCountdownMs === 0) {
        this.advanceToNextLevel(false);
      }
      return;
    }

    if (this.state.phase === 'DEAD') {
      if (this.state.tick >= this.teamRespawnAtTick) {
        this.state.phase = 'RESPAWNING';
        this.respawnTeam();
      }
      return;
    }

    if (this.state.phase === 'RESPAWNING') {
      this.state.phase = 'RACING';
      return;
    }

    if (this.state.phase !== 'RACING') return;

    this.state.levelElapsedMs += stepMs;
    this.state.totalCampaignMs += stepMs;

    for (const player of this.serverPlayers.values()) {
      if (player.state.status !== 'connected') continue;
      if (player.input.move !== 0) {
        player.orbitAngle +=
          player.input.move * GAME_CONFIG.character.orbitSpeedRadiansPerSecond * GAME_CONFIG.simulation.fixedTimeStepSeconds;
        player.state.orbitAngle = round2(player.orbitAngle);
      }
    }

    const stepResult = this.simulation.step(
      [...this.serverPlayers.values()]
        .filter((player) => player.state.status === 'connected')
        .map((player) => ({ id: player.state.id, orbitAngle: player.orbitAngle, input: player.input }))
    );

    this.syncObstaclesPositionsFromSim();
    this.syncRaftFromSim();
    this.updateRaceState(stepResult.lethalObstacleId);
  }

  private setInput(client: Client, command: unknown): void {
    const player = this.serverPlayers.get(client.sessionId);
    if (!player || this.state.phase !== 'RACING' || !isInputCommand(command) || command.sequence <= player.input.sequence) return;
    player.input = command;
    player.state.gasActive = command.gas;
    player.state.lastProcessedInputSequence = command.sequence;
  }

  private updateRaceState(lethalObstacleId?: string): void {
    const raftPosition = {
      x: this.state.raft.position.x,
      y: this.state.raft.position.y,
      z: this.state.raft.position.z
    };

    if (lethalObstacleId) {
      if (this.state.tick >= this.invulnerableUntilTick) {
        this.invulnerableUntilTick =
          this.state.tick + Math.ceil(GAME_CONFIG.raft.invulnerabilityMs / (1000 / GAME_CONFIG.simulation.tickRateHz));
        this.state.raftHealth = Math.max(0, this.state.raftHealth - 1);
        if (this.simulation) {
          const vel = this.simulation.body.linvel();
          this.simulation.body.setLinvel({ x: -vel.x * 0.7, y: 0, z: -vel.z * 0.7 }, true);
        }
        if (this.state.raftHealth <= 0) {
          this.killTeam(lethalObstacleId);
          return;
        }
      }
    }

    if (this.levelManager.isOutOfBounds(raftPosition)) {
      this.killTeam('out-of-bounds');
      return;
    }

    if (this.finishZone?.isReached(raftPosition, GAME_CONFIG.raft.radius)) {
      this.handleLevelFinish();
      return;
    }

    const currentAngles = new Map<string, number>();
    for (const [id, player] of this.serverPlayers) {
      currentAngles.set(id, player.orbitAngle);
    }

    const cpResult = this.checkpointManager?.checkAdvance(raftPosition, currentAngles);
    if (cpResult?.reached) {
      this.state.checkpointIndex = cpResult.checkpointIndex;
      for (const player of this.serverPlayers.values()) {
        player.state.checkpointIndex = cpResult.checkpointIndex;
        this.broadcast(SERVER_EVENT.checkpoint, {
          playerId: player.state.id,
          checkpointIndex: cpResult.checkpointIndex
        });
      }
    }
  }

  private handleLevelFinish(): void {
    for (const player of this.serverPlayers.values()) {
      if (player.state.status === 'connected') {
        player.state.status = 'finished';
        player.state.gasActive = false;
        player.input = { move: 0, gas: false, sequence: player.input.sequence };
      }
    }
    this.broadcast(SERVER_EVENT.finished, { tick: this.state.tick });

    if (this.levelManager.hasNextLevel()) {
      this.state.phase = 'LEVEL_COMPLETE';
      this.state.nextLevelCountdownMs = LEVEL_COMPLETE_DELAY_MS;
      this.broadcast(SERVER_EVENT.levelComplete, {
        levelId: this.state.levelId,
        levelElapsedMs: this.state.levelElapsedMs,
        totalCampaignMs: this.state.totalCampaignMs
      });
    } else {
      this.state.phase = 'CAMPAIGN_COMPLETE';
      this.state.nextLevelCountdownMs = 0;
      this.broadcast(SERVER_EVENT.campaignComplete, {
        totalCampaignMs: this.state.totalCampaignMs
      });
    }
  }

  private killTeam(hazardId: string): void {
    if (this.state.phase !== 'RACING') return;
    this.state.phase = 'DEAD';
    this.state.deathCount += 1;
    const respawnDelayMs = this.levelManager.level.difficulty.respawnDelayMs;
    this.teamRespawnAtTick = this.state.tick + Math.ceil(respawnDelayMs / (1000 / GAME_CONFIG.simulation.tickRateHz));
    this.simulation?.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.simulation?.body.setAngvel({ x: 0, y: 0, z: 0 }, true);

    for (const player of this.serverPlayers.values()) {
      if (player.state.status !== 'connected') continue;
      player.state.status = 'dead';
      player.state.gasActive = false;
      player.state.respawnAtTick = this.teamRespawnAtTick;
      player.input = { move: 0, gas: false, sequence: player.input.sequence };
      this.broadcast(SERVER_EVENT.died, { playerId: player.state.id, hazardId });
    }
  }

  private respawnTeam(): void {
    const saved = this.checkpointManager?.getRespawnState();
    const respawnPos = saved?.position ?? this.levelManager.level.startPosition;
    this.state.raftHealth = this.state.maxRaftHealth;
    this.invulnerableUntilTick =
      this.state.tick + Math.ceil(GAME_CONFIG.raft.invulnerabilityMs / (1000 / GAME_CONFIG.simulation.tickRateHz));
    this.simulation?.reset(respawnPos);
    this.syncRaftFromSim();

    for (const player of this.serverPlayers.values()) {
      if (player.state.status === 'dead') {
        player.state.status = 'connected';
      }
      player.state.gasActive = false;
      player.input = { move: 0, gas: false, sequence: player.input.sequence };
      const savedAngle = saved?.playerAngles.get(player.state.id);
      player.orbitAngle =
        savedAngle !== undefined
          ? savedAngle
          : characterOrbitAngle(player.state.slotIndex, GAME_CONFIG.room.maxPlayers);
      player.state.orbitAngle = round2(player.orbitAngle);
      this.broadcast(SERVER_EVENT.respawned, { playerId: player.state.id });
    }
  }

  private syncObstaclesToState(): void {
    this.state.obstacles.clear();
    if (!this.simulation) return;
    for (const simObstacle of this.simulation.obstacles) {
      const obstacle = new ObstacleState();
      obstacle.id = simObstacle.id;
      obstacle.type = simObstacle.type;
      obstacle.active = simObstacle.state.active;
      obstacle.rotationY = round2(simObstacle.state.rotationY);
      obstacle.openProgress = round2(simObstacle.state.openProgress);
      setVec3(
        obstacle.position,
        round2(simObstacle.state.position.x),
        round2(simObstacle.state.position.y),
        round2(simObstacle.state.position.z)
      );
      this.state.obstacles.set(simObstacle.id, obstacle);
    }
  }

  private syncObstaclesPositionsFromSim(): void {
    if (!this.simulation) return;
    for (const simObstacle of this.simulation.obstacles) {
      const obstacleState = this.state.obstacles.get(simObstacle.id);
      if (!obstacleState) continue;
      setVec3(
        obstacleState.position,
        round2(simObstacle.state.position.x),
        round2(simObstacle.state.position.y),
        round2(simObstacle.state.position.z)
      );
      obstacleState.rotationY = round2(simObstacle.state.rotationY);
      obstacleState.openProgress = round2(simObstacle.state.openProgress);
      obstacleState.active = simObstacle.state.active;
    }
  }

  private syncRaftFromSim(): void {
    if (!this.simulation) return;
    const position = this.simulation.body.translation();
    const rotation = this.simulation.body.rotation();
    const velocity = this.simulation.body.linvel();
    const angularVelocity = this.simulation.body.angvel();
    setVec3(this.state.raft.position, round2(position.x), round2(position.y), round2(position.z));
    setVec3(this.state.raft.linearVelocity, round2(velocity.x), round2(velocity.y), round2(velocity.z));
    this.state.raft.rotationY = round2(
      Math.atan2(
        2 * (rotation.w * rotation.y + rotation.x * rotation.z),
        1 - 2 * (rotation.y * rotation.y + rotation.z * rotation.z)
      )
    );
    this.state.raft.angularVelocityY = round2(angularVelocity.y);
  }

  private assignColor(): PlayerColor {
    const occupied = new Set([...this.serverPlayers.values()].map((player) => player.state.color));
    return COLORS.find((color) => !occupied.has(color)) ?? COLORS[0]!;
  }

  private assignSlotIndex(): number {
    const occupied = new Set([...this.serverPlayers.values()].map((player) => player.state.slotIndex));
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

function isInputCommand(value: unknown): value is PlayerInputCommand {
  if (!value || typeof value !== 'object') return false;
  const command = value as Partial<PlayerInputCommand>;
  return (command.move === -1 || command.move === 0 || command.move === 1) && typeof command.gas === 'boolean' && Number.isSafeInteger(command.sequence);
}
