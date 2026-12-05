import { describe, expect, it } from 'vitest';
import { StateInterpolationBuffer, lerpAngle } from './StateInterpolationBuffer';

describe('StateInterpolationBuffer', () => {
  it('interpolates raft position and shortest-arc angles across variable client FPS', () => {
    const buffer = new StateInterpolationBuffer();
    buffer.push({
      receivedAtMs: 1000,
      serverTick: 10,
      raft: {
        position: { x: 0, y: 0.78, z: 0 },
        linearVelocity: { x: 2, y: 0, z: 0 },
        rotationY: 0,
        angularVelocityY: 0
      },
      players: new Map([
        ['p1', { id: 'p1', orbitAngle: 0, gasActive: false, status: 'connected', lastProcessedInputSequence: 1 }]
      ]),
      obstacles: new Map([
        ['spin-1', { id: 'spin-1', position: { x: 5, y: 0.78, z: 0 }, rotationY: 0, openProgress: 0, active: true }]
      ])
    });
    buffer.push({
      receivedAtMs: 1020,
      serverTick: 11,
      raft: {
        position: { x: 2, y: 0.78, z: 4 },
        linearVelocity: { x: 2, y: 0, z: 0 },
        rotationY: 1,
        angularVelocityY: 0
      },
      players: new Map([
        ['p1', { id: 'p1', orbitAngle: 0.5, gasActive: true, status: 'connected', lastProcessedInputSequence: 2 }]
      ]),
      obstacles: new Map([
        ['spin-1', { id: 'spin-1', position: { x: 5, y: 0.78, z: 0 }, rotationY: 0.4, openProgress: 1, active: true }]
      ])
    });

    // Midpoint at renderTime = 1010 (nowMs = 1090, delay = 80)
    const sampled = buffer.sample(1090, 80)!;
    expect(sampled.raft.position.x).toBeCloseTo(1, 5);
    expect(sampled.raft.position.z).toBeCloseTo(2, 5);
    expect(sampled.raft.rotationY).toBeCloseTo(0.5, 5);
    expect(sampled.players.get('p1')!.orbitAngle).toBeCloseTo(0.25, 5);
    expect(sampled.obstacles.get('spin-1')!.rotationY).toBeCloseTo(0.2, 5);
    expect(sampled.obstacles.get('spin-1')!.openProgress).toBeCloseTo(0.5, 5);
  });

  it('wraps shortest-arc angle interpolation across -PI/PI', () => {
    const mid = lerpAngle(Math.PI - 0.1, -Math.PI + 0.1, 0.5);
    expect(Math.abs(mid)).toBeCloseTo(Math.PI, 4);
  });

  it('performs bounded extrapolation when packets are delayed', () => {
    const buffer = new StateInterpolationBuffer(32, 100);
    buffer.push({
      receivedAtMs: 1000,
      serverTick: 1,
      raft: { position: { x: 0, y: 0.78, z: 0 }, linearVelocity: { x: 5, y: 0, z: 0 }, rotationY: 0, angularVelocityY: 0 },
      players: new Map(),
      obstacles: new Map()
    });
    buffer.push({
      receivedAtMs: 1020,
      serverTick: 2,
      raft: { position: { x: 1, y: 0.78, z: 0 }, linearVelocity: { x: 5, y: 0, z: 0 }, rotationY: 0, angularVelocityY: 0 },
      players: new Map(),
      obstacles: new Map()
    });

    // renderTime = 1150 -> 130ms past latest, clamped to maxExtrapolationMs (100ms = 0.1s)
    const sampled = buffer.sample(1230, 80)!;
    expect(sampled.raft.position.x).toBeCloseTo(1.5, 5);
  });
});
