import { calculateCharacterPosition } from '../characters';

export interface RaftImpulsePort {
  applyImpulseAtLocalPoint(
    impulse: { x: number; y: number; z: number },
    point: { x: number; y: number; z: number }
  ): void;
}

export interface CharacterMotionPort {
  setCharacterOrbit(id: string, angle: number, facingSign: number): void;
  setCharacterGasActive(id: string, active: boolean): void;
  setCharacterMoving(id: string, active: boolean): void;
}

export interface GasPlayerState {
  angle: number;
  facingSign: number;
  gasActive: boolean;
}

/**
 * Fixed-step, pure-input gameplay layer. It deliberately has no DOM or Babylon dependency.
 * Each active player produces an independent impulse at their own local raft point.
 */
export class RaftGasSystem {
  private readonly players = new Map<string, GasPlayerState>();

  constructor(
    private readonly raft: RaftImpulsePort,
    private readonly characters: CharacterMotionPort,
    private readonly seatRadius: number,
    private readonly orbitSpeedRadiansPerSecond: number,
    private readonly gasImpulsePerSecond: number
  ) {}

  addPlayer(id: string, angle: number): void {
    this.players.set(id, { angle, facingSign: 1, gasActive: false });
    this.syncCharacter(id);
  }

  setMovement(id: string, axis: number, deltaSeconds: number): void {
    const state = this.players.get(id);
    if (!state || axis === 0) return;
    state.facingSign = Math.sign(axis);
    state.angle += axis * this.orbitSpeedRadiansPerSecond * deltaSeconds;
    this.syncCharacter(id);
  }

  setGasActive(id: string, active: boolean): void {
    const state = this.players.get(id);
    if (!state) return;
    state.gasActive = active;
    this.characters.setCharacterGasActive(id, active);
  }

  setPlayerAngle(id: string, angle: number): void {
    const state = this.players.get(id);
    if (!state) return;
    state.angle = angle;
    this.syncCharacter(id);
  }

  setFacingDirection(id: string, sign: number): void {
    const state = this.players.get(id);
    if (!state || sign === 0) return;
    state.facingSign = Math.sign(sign);
    this.syncCharacter(id);
  }

  getPlayerAngle(id: string): number | undefined {
    return this.players.get(id)?.angle;
  }

  fixedUpdate(deltaSeconds: number): void {
    this.players.forEach((state) => {
      if (!state.gasActive) return;

      const point = calculateCharacterPosition(0, 0, this.seatRadius, state.angle);
      const inwardX = -Math.cos(state.angle);
      const inwardZ = -Math.sin(state.angle);
      const magnitude = this.gasImpulsePerSecond * deltaSeconds;

      this.raft.applyImpulseAtLocalPoint(
        { x: inwardX * magnitude, y: 0, z: inwardZ * magnitude },
        { x: point.x, y: 0, z: point.z }
      );
    });
  }

  private syncCharacter(id: string): void {
    const state = this.players.get(id);
    if (state) this.characters.setCharacterOrbit(id, state.angle, state.facingSign);
  }
}
