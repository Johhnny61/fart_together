import type { PlayerStatus, SharedVec3 } from '@fart-together/shared';

export interface InterpolatedRaftState {
  position: SharedVec3;
  linearVelocity: SharedVec3;
  rotationY: number;
  angularVelocityY: number;
}

export interface InterpolatedPlayerState {
  id: string;
  orbitAngle: number;
  gasActive: boolean;
  status: PlayerStatus;
  lastProcessedInputSequence: number;
}

export interface InterpolatedObstacleState {
  id: string;
  position: SharedVec3;
  rotationY: number;
  openProgress: number;
  active: boolean;
}

export interface SnapshotFrame {
  receivedAtMs: number;
  serverTick: number;
  raft: InterpolatedRaftState;
  players: Map<string, InterpolatedPlayerState>;
  obstacles: Map<string, InterpolatedObstacleState>;
}

export interface SampledWorldState {
  serverTick: number;
  raft: InterpolatedRaftState;
  players: Map<string, InterpolatedPlayerState>;
  obstacles: Map<string, InterpolatedObstacleState>;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerpAngle(a: number, b: number, t: number): number {
  const twoPi = Math.PI * 2;
  let diff = ((b - a + Math.PI) % twoPi + twoPi) % twoPi - Math.PI;
  if (diff < -Math.PI) diff += twoPi;
  return a + diff * t;
}

function lerpVec3(a: SharedVec3, b: SharedVec3, t: number): SharedVec3 {
  return {
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    z: lerp(a.z, b.z, t)
  };
}

export class StateInterpolationBuffer {
  private readonly frames: SnapshotFrame[] = [];

  constructor(
    private readonly maxFrames = 32,
    private readonly maxExtrapolationMs = 120
  ) {}

  push(frame: SnapshotFrame): void {
    const last = this.frames[this.frames.length - 1];
    if (last && frame.receivedAtMs < last.receivedAtMs) {
      return;
    }
    this.frames.push(frame);
    if (this.frames.length > this.maxFrames) {
      this.frames.shift();
    }
  }

  clear(): void {
    this.frames.length = 0;
  }

  get size(): number {
    return this.frames.length;
  }

  sample(nowMs: number, interpolationDelayMs = 65): SampledWorldState | undefined {
    if (this.frames.length === 0) return undefined;
    const latest = this.frames[this.frames.length - 1]!;
    if (this.frames.length === 1) {
      return {
        serverTick: latest.serverTick,
        raft: latest.raft,
        players: latest.players,
        obstacles: latest.obstacles
      };
    }

    const renderTime = nowMs - interpolationDelayMs;
    if (renderTime <= this.frames[0]!.receivedAtMs) {
      const first = this.frames[0]!;
      return {
        serverTick: first.serverTick,
        raft: first.raft,
        players: first.players,
        obstacles: first.obstacles
      };
    }

    if (renderTime >= latest.receivedAtMs) {
      const extrapSeconds = Math.min(renderTime - latest.receivedAtMs, this.maxExtrapolationMs) / 1000;
      return {
        serverTick: latest.serverTick,
        raft: {
          position: {
            x: latest.raft.position.x + latest.raft.linearVelocity.x * extrapSeconds,
            y: latest.raft.position.y + latest.raft.linearVelocity.y * extrapSeconds,
            z: latest.raft.position.z + latest.raft.linearVelocity.z * extrapSeconds
          },
          linearVelocity: latest.raft.linearVelocity,
          rotationY: latest.raft.rotationY + latest.raft.angularVelocityY * extrapSeconds,
          angularVelocityY: latest.raft.angularVelocityY
        },
        players: latest.players,
        obstacles: latest.obstacles
      };
    }

    for (let index = this.frames.length - 2; index >= 0; index -= 1) {
      const prev = this.frames[index]!;
      const next = this.frames[index + 1]!;
      if (renderTime >= prev.receivedAtMs && renderTime <= next.receivedAtMs) {
        const span = Math.max(1, next.receivedAtMs - prev.receivedAtMs);
        const alpha = Math.max(0, Math.min(1, (renderTime - prev.receivedAtMs) / span));
        return this.interpolateFrames(prev, next, alpha);
      }
    }

    return {
      serverTick: latest.serverTick,
      raft: latest.raft,
      players: latest.players,
      obstacles: latest.obstacles
    };
  }

  private interpolateFrames(prev: SnapshotFrame, next: SnapshotFrame, alpha: number): SampledWorldState {
    const players = new Map<string, InterpolatedPlayerState>();
    next.players.forEach((nextPlayer, id) => {
      const prevPlayer = prev.players.get(id);
      players.set(id, {
        id,
        orbitAngle: prevPlayer ? lerpAngle(prevPlayer.orbitAngle, nextPlayer.orbitAngle, alpha) : nextPlayer.orbitAngle,
        gasActive: nextPlayer.gasActive,
        status: nextPlayer.status,
        lastProcessedInputSequence: nextPlayer.lastProcessedInputSequence
      });
    });

    const obstacles = new Map<string, InterpolatedObstacleState>();
    next.obstacles.forEach((nextObs, id) => {
      const prevObs = prev.obstacles.get(id);
      obstacles.set(id, {
        id,
        position: prevObs ? lerpVec3(prevObs.position, nextObs.position, alpha) : nextObs.position,
        rotationY: prevObs ? lerpAngle(prevObs.rotationY, nextObs.rotationY, alpha) : nextObs.rotationY,
        openProgress: prevObs ? lerp(prevObs.openProgress, nextObs.openProgress, alpha) : nextObs.openProgress,
        active: nextObs.active
      });
    });

    return {
      serverTick: Math.round(lerp(prev.serverTick, next.serverTick, alpha)),
      raft: {
        position: lerpVec3(prev.raft.position, next.raft.position, alpha),
        linearVelocity: lerpVec3(prev.raft.linearVelocity, next.raft.linearVelocity, alpha),
        rotationY: lerpAngle(prev.raft.rotationY, next.raft.rotationY, alpha),
        angularVelocityY: lerp(prev.raft.angularVelocityY, next.raft.angularVelocityY, alpha)
      },
      players,
      obstacles
    };
  }
}
