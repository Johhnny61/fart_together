import { describe, expect, it } from 'vitest';
import { RaftGasSystem, type CharacterMotionPort, type RaftImpulsePort } from './RaftGasSystem';

interface AppliedImpulse {
  impulse: { x: number; y: number; z: number };
  point: { x: number; y: number; z: number };
}

class TestRaft implements RaftImpulsePort {
  readonly impulses: AppliedImpulse[] = [];

  applyImpulseAtLocalPoint(
    impulse: AppliedImpulse['impulse'],
    point: AppliedImpulse['point']
  ): void {
    this.impulses.push({ impulse, point });
  }
}

const characters: CharacterMotionPort = {
  setCharacterOrbit: () => undefined,
  setCharacterGasActive: () => undefined,
  setCharacterMoving: () => undefined
};

function createSystem(): { raft: TestRaft; gas: RaftGasSystem } {
  const raft = new TestRaft();
  return { raft, gas: new RaftGasSystem(raft, characters, 1.5, 2, 30) };
}

function total(impulses: AppliedImpulse[]): { x: number; z: number; torqueY: number } {
  return impulses.reduce(
    (sum, entry) => ({
      x: sum.x + entry.impulse.x,
      z: sum.z + entry.impulse.z,
      torqueY: sum.torqueY + entry.point.z * entry.impulse.x - entry.point.x * entry.impulse.z
    }),
    { x: 0, z: 0, torqueY: 0 }
  );
}

describe('RaftGasSystem', () => {
  it('applies one strictly inward radial impulse at the player position', () => {
    const { raft, gas } = createSystem();
    gas.addPlayer('one', -Math.PI / 2);
    gas.setGasActive('one', true);
    gas.fixedUpdate(1 / 60);

    expect(raft.impulses).toHaveLength(1);
    expect(raft.impulses[0]!.impulse.z).toBeGreaterThan(0);
    expect(total(raft.impulses).torqueY).toBeCloseTo(0, 6);
  });

  it('adds two players from the same side along the same radial direction', () => {
    const { raft, gas } = createSystem();
    gas.addPlayer('first', -Math.PI / 2);
    gas.addPlayer('second', -Math.PI / 2);
    gas.setGasActive('first', true);
    gas.setGasActive('second', true);
    gas.fixedUpdate(1 / 60);
    expect(total(raft.impulses).z).toBeCloseTo(1, 6);
  });

  it('cancels translation and produces no torque for opposite raft sides', () => {
    const { raft, gas } = createSystem();
    gas.addPlayer('north', -Math.PI / 2);
    gas.addPlayer('south', Math.PI / 2);
    gas.setGasActive('north', true);
    gas.setGasActive('south', true);
    gas.fixedUpdate(1 / 60);
    const result = total(raft.impulses);
    expect(result.x).toBeCloseTo(0, 6);
    expect(result.z).toBeCloseTo(0, 6);
    expect(result.torqueY).toBeCloseTo(0, 6);
  });

  it('accumulates four radial impulses without a rotational moment', () => {
    const { raft, gas } = createSystem();
    [-Math.PI / 2, 0, Math.PI / 2, Math.PI].forEach((angle, index) => {
      const id = String(index);
      gas.addPlayer(id, angle);
      gas.setGasActive(id, true);
    });
    gas.fixedUpdate(1 / 60);
    const result = total(raft.impulses);
    expect(result.x).toBeCloseTo(0, 6);
    expect(result.z).toBeCloseTo(0, 6);
    expect(result.torqueY).toBeCloseTo(0, 6);
  });

  it('keeps gas radial even when players move in opposite directions', () => {
    const { raft, gas } = createSystem();
    gas.addPlayer('a', 0);
    gas.addPlayer('b', 0);
    gas.setFacingDirection('b', -1);
    gas.setGasActive('a', true);
    gas.setGasActive('b', true);
    gas.fixedUpdate(1 / 60);
    const result = total(raft.impulses);
    expect(result.x).toBeCloseTo(-1, 6);
    expect(result.z).toBeCloseTo(0, 6);
    expect(result.torqueY).toBeCloseTo(0, 6);
  });

  it('keeps gas impulse stable across fixed simulation rates', () => {
    const at60 = createSystem();
    const at30 = createSystem();
    at60.gas.addPlayer('one', 0);
    at30.gas.addPlayer('one', 0);
    at60.gas.setGasActive('one', true);
    at30.gas.setGasActive('one', true);
    for (let index = 0; index < 60; index += 1) at60.gas.fixedUpdate(1 / 60);
    for (let index = 0; index < 30; index += 1) at30.gas.fixedUpdate(1 / 30);
    expect(total(at60.raft.impulses).z).toBeCloseTo(total(at30.raft.impulses).z, 6);
  });

  it('keeps orbit motion continuous when it crosses a full turn', () => {
    const { gas } = createSystem();
    gas.addPlayer('one', Math.PI * 2 - 0.01);
    gas.setMovement('one', 1, 0.1);
    expect(gas.getPlayerAngle('one')).toBeGreaterThan(Math.PI * 2);
  });
});
