export interface Vec3Like {
  x: number;
  y?: number;
  z: number;
}

/** Evenly distributes up to four players around the circumference, starting at the forward side. */
export function distributeCharacterAngles(count: number): number[] {
  if (!Number.isInteger(count) || count < 1 || count > 4) {
    throw new RangeError('Character count must be an integer from 1 to 4.');
  }

  const startAngle = -Math.PI / 2;
  return Array.from({ length: count }, (_, index) => startAngle + (index / count) * Math.PI * 2);
}

export function calculateCharacterPosition(
  centerX: number,
  centerZ: number,
  radius: number,
  angle: number
): { x: number; z: number } {
  return {
    x: centerX + radius * Math.cos(angle),
    z: centerZ + radius * Math.sin(angle)
  };
}

/**
 * In Babylon.js left-handed coordinates, rotation.y = yaw maps local +Z to (sin(yaw), 0, cos(yaw)).
 * Returns the exact yaw so local +Z points strictly from the seat position toward raftCenter.
 */
export function calculateInwardYaw(angle: number): number {
  return Math.atan2(-Math.cos(angle), -Math.sin(angle));
}

export function calculateLookAtYaw(position: Vec3Like, target: Vec3Like): number {
  return Math.atan2(target.x - position.x, target.z - position.z);
}

export function calculateOutwardDirection(
  anchorPosition: Vec3Like,
  raftCenter: Vec3Like = { x: 0, z: 0 }
): { x: number; y: number; z: number } {
  const dx = anchorPosition.x - raftCenter.x;
  const dz = anchorPosition.z - raftCenter.z;
  const len = Math.hypot(dx, dz) || 1;
  return { x: dx / len, y: 0, z: dz / len };
}

export function shortestAngleDelta(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

export function dampAngle(from: number, to: number, speed: number, dt: number): number {
  const alpha = 1 - Math.exp(-speed * Math.max(0, dt));
  return from + shortestAngleDelta(from, to) * alpha;
}

export function calculateGasSpawnPosition(
  anchorPosition: Vec3Like,
  raftCenter: Vec3Like = { x: 0, z: 0 },
  tailOffset = 0.45
): { x: number; y: number; z: number } {
  const outward = calculateOutwardDirection(anchorPosition, raftCenter);
  return {
    x: anchorPosition.x + outward.x * tailOffset,
    y: anchorPosition.y ?? 0,
    z: anchorPosition.z + outward.z * tailOffset
  };
}
