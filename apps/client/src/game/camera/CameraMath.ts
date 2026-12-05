import { Vector3 } from '@babylonjs/core';

export function smoothFactor(rate: number, deltaSeconds: number): number {
  return 1 - Math.exp(-rate * deltaSeconds);
}

export function smoothAngle(current: number, target: number, factor: number): number {
  const delta = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + delta * factor;
}

export function cameraAlphaFromForward(forward: Vector3): number {
  return Math.atan2(-forward.z, -forward.x);
}
