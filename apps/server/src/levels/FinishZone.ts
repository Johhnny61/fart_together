import type { FinishZoneConfig, SharedVec3 } from '@fart-together/shared';

export class FinishZone {
  constructor(private readonly config: FinishZoneConfig) {}

  isReached(raftPosition: SharedVec3, raftRadius = 0): boolean {
    const dx = raftPosition.x - this.config.position.x;
    const dz = raftPosition.z - this.config.position.z;
    const effectiveRadius = this.config.radius + raftRadius * 0.5;
    if (dx * dx + dz * dz <= effectiveRadius * effectiveRadius) {
      return true;
    }
    return (
      Math.abs(dx) <= this.config.width * 0.5 &&
      Math.abs(dz) <= this.config.depth * 0.5
    );
  }
}
