import type { CheckpointConfig, SharedVec3 } from '@fart-together/shared';

export interface SavedTeamCheckpoint {
  index: number;
  position: SharedVec3;
  playerAngles: Map<string, number>;
}

export class CheckpointManager {
  private currentIndex = 0;
  private savedPosition: SharedVec3;
  private savedPlayerAngles = new Map<string, number>();

  constructor(
    private readonly startPosition: SharedVec3,
    private readonly checkpoints: readonly CheckpointConfig[]
  ) {
    this.savedPosition = { ...startPosition };
  }

  get index(): number {
    return this.currentIndex;
  }

  reset(startPosition: SharedVec3 = this.startPosition): void {
    this.currentIndex = 0;
    this.savedPosition = { ...startPosition };
    this.savedPlayerAngles.clear();
  }

  checkAdvance(
    raftPosition: SharedVec3,
    currentAngles: ReadonlyMap<string, number>
  ): { reached: boolean; checkpointIndex: number } {
    const next = this.checkpoints[this.currentIndex];
    if (!next) return { reached: false, checkpointIndex: this.currentIndex };

    const dx = raftPosition.x - next.position.x;
    const dz = raftPosition.z - next.position.z;
    if (dx * dx + dz * dz <= next.radius * next.radius) {
      this.currentIndex += 1;
      this.savedPosition = { ...next.position };
      this.savedPlayerAngles = new Map(currentAngles);
      return { reached: true, checkpointIndex: this.currentIndex };
    }
    return { reached: false, checkpointIndex: this.currentIndex };
  }

  getRespawnState(): SavedTeamCheckpoint {
    return {
      index: this.currentIndex,
      position: { ...this.savedPosition },
      playerAngles: new Map(this.savedPlayerAngles)
    };
  }
}
