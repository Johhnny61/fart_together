import { Vector3 } from '@babylonjs/core';
import { describe, expect, it } from 'vitest';
import { cameraAlphaFromForward, smoothAngle, smoothFactor } from './CameraMath';

describe('team camera math', () => {
  it('places the camera behind forward movement', () => {
    expect(cameraAlphaFromForward(new Vector3(0, 0, 1))).toBeCloseTo(-Math.PI / 2);
    expect(Math.abs(cameraAlphaFromForward(new Vector3(1, 0, 0)))).toBeCloseTo(Math.PI);
  });

  it('takes the shortest smooth turn across the -π/π boundary', () => {
    const value = smoothAngle(Math.PI - 0.05, -Math.PI + 0.05, 0.5);
    expect(Math.abs(value)).toBeGreaterThan(3);
  });

  it('creates FPS-independent exponential smoothing factors', () => {
    const at30 = 1 - (1 - smoothFactor(5, 1 / 30)) ** 30;
    const at60 = 1 - (1 - smoothFactor(5, 1 / 60)) ** 60;
    expect(at30).toBeCloseTo(at60, 8);
  });
});
