import RAPIER from '@dimforge/rapier3d-compat';
import {
  CheckpointManager,
  FinishZone,
  GAME_CONFIG,
  LevelManager,
  RaftSimulation
} from '@fart-together/game-config';
import {
  SERVER_EVENT,
  startSideOrbitAngle,
  type NetworkWorldSnapshot,
  type PlayerInputCommand,
  type PlayerStatus,
  type RoomPhase,
  type StartSide
} from '@fart-together/shared';
import type { SampledWorldState } from './StateInterpolationBuffer';

const LEVEL_COMPLETE_DELAY_MS = 5000;

let rapierInitPromise: Promise<void> | undefined;

function ensureRapierInit(): Promise<void> {
  rapierInitPromise ??= RAPIER.init();
  return rapierInitPromise;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export interface HostPlayerMeta {
  id: string;
  slotIndex: number;
  startSide: StartSide;
  status: PlayerStatus;
}

interface HostPlayerRuntime {
  id: string;
  slotIndex: number;
  startSide: StartSide;
  status: PlayerStatus;
  orbitAngle: number;
  gasActive: boolean;
  checkpointIndex: number;
  input: PlayerInputCommand;
}

export interface HostSimulationCallbacks {
  onEvent?: (type: string, payload: unknown) => void;
}

export class HostSimulationRunner {
  private simulation?: RaftSimulation;
  private levelManager = new LevelManager();
  private checkpointManager?: CheckpointManager;
  private finishZone?: FinishZone;
  private readonly players = new Map<string, HostPlayerRuntime>();
  private ready = false;
  private initializing = false;
  private accumulator = 0;

  private phase: RoomPhase = 'LOBBY';
  private tick = 0;
  private checkpointIndex = 0;
  private levelElapsedMs = 0;
  private totalCampaignMs = 0;
  private countdownRemainingMs = 0;
  private nextLevelCountdownMs = 0;
  private raftHealth: number = GAME_CONFIG.raft.maxHealth;
  private readonly maxRaftHealth: number = GAME_CONFIG.raft.maxHealth;
  private deathCount = 0;
  private teamRespawnAtTick = 0;
  private invulnerableUntilTick = 0;

  constructor(private readonly callbacks: HostSimulationCallbacks = {}) {}

  get isReady(): boolean {
    return this.ready;
  }

  get currentLevelId(): string {
    return this.levelManager.level.id;
  }

  get currentPhase(): RoomPhase {
    return this.phase;
  }

  async init(levelId: string): Promise<void> {
    if (this.initializing) return;
    this.initializing = true;
    await ensureRapierInit();
    this.levelManager = new LevelManager(levelId);
    const level = this.levelManager.level;
    this.checkpointManager = new CheckpointManager(level.startPosition, level.checkpoints);
    this.finishZone = new FinishZone(level.finishZone);
    this.simulation = new RaftSimulation(
      this.levelManager.getScaledObstacles(),
      level.startPosition,
      level.trackGeometry.segments,
      level.mesas
    );
    this.ready = true;
    this.initializing = false;
  }

  syncRoomMeta(
    phase: RoomPhase,
    levelId: string,
    playersMeta: readonly HostPlayerMeta[],
    preservedState?: {
      checkpointIndex?: number;
      deathCount?: number;
      raftHealth?: number;
      levelElapsedMs?: number;
      totalCampaignMs?: number;
    }
  ): void {
    const prevPhase = this.phase;
    if (this.phase === 'LOBBY' || this.phase === 'COUNTDOWN' || phase === 'LOBBY') {
      this.phase = phase;
    }

    if (levelId !== this.levelManager.level.id) {
      this.loadLevel(levelId, false);
    }

    const activeIds = new Set(playersMeta.map((p) => p.id));
    for (const id of [...this.players.keys()]) {
      if (!activeIds.has(id)) {
        this.players.delete(id);
      }
    }

    for (const meta of playersMeta) {
      const existing = this.players.get(meta.id);
      if (existing) {
        existing.slotIndex = meta.slotIndex;
        existing.startSide = meta.startSide;
        if (this.phase === 'LOBBY' || meta.status === 'disconnected') {
          existing.status = meta.status;
        } else if (existing.status === 'disconnected' && meta.status === 'connected') {
          existing.status = 'connected';
        }
      } else {
        this.players.set(meta.id, {
          id: meta.id,
          slotIndex: meta.slotIndex,
          startSide: meta.startSide,
          status: meta.status,
          orbitAngle: startSideOrbitAngle(meta.startSide),
          gasActive: false,
          checkpointIndex: preservedState?.checkpointIndex ?? 0,
          input: { move: 0, gas: false, sequence: 0 }
        });
      }
    }

    if (phase === 'LOBBY') {
      this.assignSideAngles();
    } else if (prevPhase === 'LOBBY' && (phase === 'COUNTDOWN' || phase === 'RACING')) {
      this.assignSideAngles();
      if (preservedState?.deathCount !== undefined) this.deathCount = preservedState.deathCount;
      if (preservedState?.raftHealth !== undefined) this.raftHealth = preservedState.raftHealth;
      if (preservedState?.levelElapsedMs !== undefined) this.levelElapsedMs = preservedState.levelElapsedMs;
      if (preservedState?.totalCampaignMs !== undefined) this.totalCampaignMs = preservedState.totalCampaignMs;
    }
  }

  setInput(playerId: string, command: PlayerInputCommand): void {
    const player = this.players.get(playerId);
    if (!player || this.phase !== 'RACING') return;
    if (command.sequence <= player.input.sequence) return;
    player.input = command;
    player.gasActive = command.gas;
  }

  restartLevel(): void {
    this.loadLevel(this.levelManager.level.id, true);
    this.phase = 'RACING';
    this.callbacks.onEvent?.(SERVER_EVENT.restarted, { levelId: this.levelManager.level.id });
  }

  respawnAtCheckpoint(): void {
    if (this.phase !== 'RACING') return;
    this.respawnTeam();
  }

  advanceToNextLevel(): void {
    const next = this.levelManager.advanceToNextLevel();
    if (!next) {
      this.phase = 'CAMPAIGN_COMPLETE';
      this.nextLevelCountdownMs = 0;
      this.callbacks.onEvent?.(SERVER_EVENT.campaignComplete, { totalCampaignMs: this.totalCampaignMs });
      return;
    }
    this.loadLevel(next.id, false);
    this.phase = 'RACING';
    this.callbacks.onEvent?.(SERVER_EVENT.started, { startedAtTick: this.tick });
  }

  restartCampaign(): void {
    const first = this.levelManager.availableLevels[0];
    if (!first) return;
    this.deathCount = 0;
    this.totalCampaignMs = 0;
    this.loadLevel(first.id, true);
    this.phase = 'RACING';
    this.callbacks.onEvent?.(SERVER_EVENT.started, { startedAtTick: this.tick });
  }

  step(deltaSeconds: number): boolean {
    if (!this.ready || !this.simulation) return false;
    if (this.phase === 'LOBBY' || this.phase === 'COUNTDOWN' || this.phase === 'CAMPAIGN_COMPLETE') {
      return false;
    }
    const fixedDt = GAME_CONFIG.simulation.fixedTimeStepSeconds;
    this.accumulator = Math.min(this.accumulator + deltaSeconds, 0.1);
    let stepped = false;

    while (this.accumulator >= fixedDt) {
      this.fixedTick(fixedDt);
      this.accumulator -= fixedDt;
      stepped = true;
    }

    return stepped;
  }

  getSnapshot(): NetworkWorldSnapshot {
    const sim = this.simulation;
    const pos = sim ? sim.body.translation() : this.levelManager.level.startPosition;
    const rot = sim ? sim.body.rotation() : { x: 0, y: 0, z: 0, w: 1 };
    const vel = sim ? sim.body.linvel() : { x: 0, y: 0, z: 0 };
    const ang = sim ? sim.body.angvel() : { x: 0, y: 0, z: 0 };
    const yaw = Math.atan2(
      2 * (rot.w * rot.y + rot.x * rot.z),
      1 - 2 * (rot.y * rot.y + rot.z * rot.z)
    );

    return {
      tick: this.tick,
      phase: this.phase,
      levelId: this.levelManager.level.id,
      checkpointIndex: this.checkpointIndex,
      levelElapsedMs: Math.round(this.levelElapsedMs),
      totalCampaignMs: Math.round(this.totalCampaignMs),
      countdownRemainingMs: Math.round(this.countdownRemainingMs),
      nextLevelCountdownMs: Math.round(this.nextLevelCountdownMs),
      raftHealth: this.raftHealth,
      maxRaftHealth: this.maxRaftHealth,
      deathCount: this.deathCount,
      raft: {
        position: { x: round2(pos.x), y: round2(pos.y), z: round2(pos.z) },
        linearVelocity: { x: round2(vel.x), y: round2(vel.y), z: round2(vel.z) },
        rotationY: round2(yaw),
        angularVelocityY: round2(ang.y)
      },
      players: [...this.players.values()].map((p) => ({
        id: p.id,
        orbitAngle: round2(p.orbitAngle),
        gasActive: p.gasActive,
        status: p.status,
        checkpointIndex: p.checkpointIndex,
        lastProcessedInputSequence: p.input.sequence
      })),
      obstacles: (sim?.obstacles ?? []).map((o) => ({
        id: o.id,
        position: {
          x: round2(o.state.position.x),
          y: round2(o.state.position.y),
          z: round2(o.state.position.z)
        },
        rotationY: round2(o.state.rotationY),
        openProgress: round2(o.state.openProgress),
        active: o.state.active
      }))
    };
  }

  getSampledWorldState(): SampledWorldState | undefined {
    if (!this.ready || !this.simulation) return undefined;
    const pos = this.simulation.body.translation();
    const rot = this.simulation.body.rotation();
    const vel = this.simulation.body.linvel();
    const ang = this.simulation.body.angvel();
    const yaw = Math.atan2(
      2 * (rot.w * rot.y + rot.x * rot.z),
      1 - 2 * (rot.y * rot.y + rot.z * rot.z)
    );

    const players = new Map<string, {
      id: string;
      orbitAngle: number;
      gasActive: boolean;
      status: PlayerStatus;
      lastProcessedInputSequence: number;
    }>();
    this.players.forEach((p, id) => {
      players.set(id, {
        id,
        orbitAngle: p.orbitAngle,
        gasActive: p.gasActive,
        status: p.status,
        lastProcessedInputSequence: p.input.sequence
      });
    });

    const obstacles = new Map<string, {
      id: string;
      position: { x: number; y: number; z: number };
      rotationY: number;
      openProgress: number;
      active: boolean;
    }>();
    for (const obs of this.simulation.obstacles) {
      obstacles.set(obs.id, {
        id: obs.id,
        position: { ...obs.state.position },
        rotationY: obs.state.rotationY,
        openProgress: obs.state.openProgress,
        active: obs.state.active
      });
    }

    return {
      serverTick: this.tick,
      raft: {
        position: { x: pos.x, y: pos.y, z: pos.z },
        linearVelocity: { x: vel.x, y: vel.y, z: vel.z },
        rotationY: yaw,
        angularVelocityY: ang.y
      },
      players,
      obstacles
    };
  }

  dispose(): void {
    this.simulation?.dispose();
    this.simulation = undefined;
    this.ready = false;
  }

  private fixedTick(dt: number): void {
    if (!this.simulation) return;
    this.tick += 1;
    const stepMs = dt * 1000;

    if (this.phase === 'LEVEL_COMPLETE') {
      this.nextLevelCountdownMs = Math.max(0, this.nextLevelCountdownMs - stepMs);
      if (this.nextLevelCountdownMs === 0) {
        this.advanceToNextLevel();
      }
      return;
    }

    if (this.phase === 'DEAD') {
      if (this.tick >= this.teamRespawnAtTick) {
        this.phase = 'RESPAWNING';
        this.respawnTeam();
      }
      return;
    }

    if (this.phase === 'RESPAWNING') {
      this.phase = 'RACING';
      return;
    }

    if (this.phase !== 'RACING') return;

    this.levelElapsedMs += stepMs;
    this.totalCampaignMs += stepMs;

    for (const player of this.players.values()) {
      if (player.status !== 'connected') continue;
      if (player.input.move !== 0) {
        player.orbitAngle +=
          player.input.move * GAME_CONFIG.character.orbitSpeedRadiansPerSecond * dt;
      }
    }

    const stepResult = this.simulation.step(
      [...this.players.values()]
        .filter((p) => p.status === 'connected')
        .map((p) => ({ id: p.id, orbitAngle: p.orbitAngle, input: p.input }))
    );

    const pos = this.simulation.body.translation();
    const raftPosition = { x: pos.x, y: pos.y, z: pos.z };

    if (stepResult.lethalObstacleId && this.tick >= this.invulnerableUntilTick) {
      this.invulnerableUntilTick =
        this.tick + Math.ceil(GAME_CONFIG.raft.invulnerabilityMs / (1000 / GAME_CONFIG.simulation.tickRateHz));
      this.raftHealth = Math.max(0, this.raftHealth - 1);
      const vel = this.simulation.body.linvel();
      this.simulation.body.setLinvel({ x: -vel.x * 0.7, y: 0, z: -vel.z * 0.7 }, true);
      if (this.raftHealth <= 0) {
        this.killTeam(stepResult.lethalObstacleId);
        return;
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
    this.players.forEach((p, id) => currentAngles.set(id, p.orbitAngle));

    const cpResult = this.checkpointManager?.checkAdvance(raftPosition, currentAngles);
    if (cpResult?.reached) {
      this.checkpointIndex = cpResult.checkpointIndex;
      for (const player of this.players.values()) {
        player.checkpointIndex = cpResult.checkpointIndex;
        this.callbacks.onEvent?.(SERVER_EVENT.checkpoint, {
          playerId: player.id,
          checkpointIndex: cpResult.checkpointIndex
        });
      }
    }
  }

  private loadLevel(levelId: string, resetTimers: boolean): void {
    const level = this.levelManager.selectLevel(levelId);
    this.checkpointIndex = 0;
    this.nextLevelCountdownMs = 0;
    this.raftHealth = this.maxRaftHealth;
    this.invulnerableUntilTick = 0;
    if (resetTimers) {
      this.levelElapsedMs = 0;
    } else {
      this.levelElapsedMs = 0;
    }
    this.checkpointManager = new CheckpointManager(level.startPosition, level.checkpoints);
    this.finishZone = new FinishZone(level.finishZone);
    this.simulation?.reloadObstacles(
      this.levelManager.getScaledObstacles(),
      level.startPosition,
      level.trackGeometry.segments,
      level.mesas
    );
    this.assignSideAngles();
    for (const player of this.players.values()) {
      if (player.status !== 'disconnected') {
        player.status = 'connected';
      }
      player.gasActive = false;
      player.checkpointIndex = 0;
      player.input = { move: 0, gas: false, sequence: player.input.sequence };
    }
  }

  private assignSideAngles(): void {
    const bySide = new Map<StartSide, HostPlayerRuntime[]>();
    this.players.forEach((p) => {
      const list = bySide.get(p.startSide) ?? [];
      list.push(p);
      bySide.set(p.startSide, list);
    });
    bySide.forEach((group, side) => {
      group.sort((a, b) => a.slotIndex - b.slotIndex);
      group.forEach((p, idx) => {
        p.orbitAngle = startSideOrbitAngle(side, idx, group.length);
      });
    });
  }

  private killTeam(hazardId: string): void {
    if (this.phase !== 'RACING') return;
    console.info('[HostSim] killTeam', { hazardId, tick: this.tick, deathCount: this.deathCount + 1 });
    this.phase = 'DEAD';
    this.deathCount += 1;
    const respawnDelayMs = this.levelManager.level.difficulty.respawnDelayMs;
    this.teamRespawnAtTick =
      this.tick + Math.ceil(respawnDelayMs / (1000 / GAME_CONFIG.simulation.tickRateHz));
    this.simulation?.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.simulation?.body.setAngvel({ x: 0, y: 0, z: 0 }, true);

    for (const player of this.players.values()) {
      if (player.status !== 'connected') continue;
      player.status = 'dead';
      player.gasActive = false;
      player.input = { move: 0, gas: false, sequence: player.input.sequence };
      this.callbacks.onEvent?.(SERVER_EVENT.died, { playerId: player.id, hazardId });
    }
  }

  private respawnTeam(): void {
    const saved = this.checkpointManager?.getRespawnState();
    const respawnPos = saved?.position ?? this.levelManager.level.startPosition;
    console.info('[HostSim] respawnTeam', { checkpointIndex: this.checkpointIndex, respawnPos });
    this.raftHealth = this.maxRaftHealth;
    this.invulnerableUntilTick =
      this.tick + Math.ceil(GAME_CONFIG.raft.invulnerabilityMs / (1000 / GAME_CONFIG.simulation.tickRateHz));
    this.simulation?.reset(respawnPos);

    if (this.checkpointIndex === 0) {
      this.assignSideAngles();
    }

    for (const player of this.players.values()) {
      if (player.status === 'dead') {
        player.status = 'connected';
      }
      player.gasActive = false;
      player.input = { move: 0, gas: false, sequence: player.input.sequence };
      const savedAngle = saved?.playerAngles.get(player.id);
      if (savedAngle !== undefined) {
        player.orbitAngle = savedAngle;
      } else {
        player.orbitAngle = startSideOrbitAngle(player.startSide);
      }
      this.callbacks.onEvent?.(SERVER_EVENT.respawned, { playerId: player.id });
    }
  }

  private handleLevelFinish(): void {
    for (const player of this.players.values()) {
      if (player.status === 'connected') {
        player.status = 'finished';
        player.gasActive = false;
        player.input = { move: 0, gas: false, sequence: player.input.sequence };
      }
    }
    this.callbacks.onEvent?.(SERVER_EVENT.finished, { tick: this.tick });

    if (this.levelManager.hasNextLevel()) {
      this.phase = 'LEVEL_COMPLETE';
      this.nextLevelCountdownMs = LEVEL_COMPLETE_DELAY_MS;
      this.callbacks.onEvent?.(SERVER_EVENT.levelComplete, {
        levelId: this.levelManager.level.id,
        levelElapsedMs: this.levelElapsedMs,
        totalCampaignMs: this.totalCampaignMs
      });
    } else {
      this.phase = 'CAMPAIGN_COMPLETE';
      this.nextLevelCountdownMs = 0;
      this.callbacks.onEvent?.(SERVER_EVENT.campaignComplete, {
        totalCampaignMs: this.totalCampaignMs
      });
    }
  }
}
