import { distributeCharacterAngles } from '../characters';
import type { InputManager } from '../input/InputManager';
import { DEFAULT_CONTROL_CONFIG, type ControlConfig } from './ControlConfig';
import { RaftGasSystem } from './RaftGasSystem';
import type { RaftImpulsePort } from './RaftGasSystem';

export class CharacterControlSystem {
  readonly gas: RaftGasSystem;
  private localPlayerId?: string;
  private readonly characters: ConstructorParameters<typeof RaftGasSystem>[1];

  constructor(
    gas: RaftImpulsePort,
    characters: ConstructorParameters<typeof RaftGasSystem>[1],
    seatRadius: number,
    config: ControlConfig = DEFAULT_CONTROL_CONFIG
  ) {
    this.characters = characters;
    this.gas = new RaftGasSystem(
      gas,
      characters,
      seatRadius,
      config.orbitSpeedRadiansPerSecond,
      config.gasImpulsePerSecond
    );
  }

  configurePlayers(ids: readonly string[]): void {
    distributeCharacterAngles(ids.length).forEach((angle, index) =>
      this.gas.addPlayer(ids[index]!, angle)
    );
    this.localPlayerId = ids[0];
  }

  fixedUpdate(input: InputManager, deltaSeconds: number): void {
    if (this.localPlayerId) {
      const axis = input.getMoveAxis();
      this.gas.setMovement(this.localPlayerId, axis, deltaSeconds);
      this.characters.setCharacterMoving(this.localPlayerId, axis !== 0);
      this.gas.setGasActive(this.localPlayerId, input.isPressed('gas'));
    }
    this.gas.fixedUpdate(deltaSeconds);
  }
}
