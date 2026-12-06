import type { Scene, ShadowGenerator, TransformNode } from '@babylonjs/core';
import { Vector3 } from '@babylonjs/core';
import type { NetworkPlayerMeta } from '../network/NetworkClient';
import type { RaftConfig } from '../raft';
import type { CharacterConfig } from './CharacterConfig';
import {
  calculateCharacterPosition,
  calculateInwardYaw,
  distributeCharacterAngles
} from './CharacterPlacement';
import type { CharacterModelProvider } from './CharacterVisual';
import { CharacterVisual } from './CharacterVisual';

export class CharacterManager {
  private readonly characters = new Map<string, CharacterVisual>();
  private readonly movementDirections = new Map<string, Vector3>();
  private modelProvider?: CharacterModelProvider;

  constructor(
    private readonly scene: Scene,
    private readonly raftRoot: TransformNode,
    private readonly shadowGenerator: ShadowGenerator,
    private readonly raftConfig: RaftConfig
  ) {}

  setCharacters(configurations: readonly Omit<CharacterConfig, 'angle'>[]): void {
    if (configurations.length < 1 || configurations.length > 4) {
      throw new RangeError('Fart Together supports from one to four characters.');
    }
    if (new Set(configurations.map((character) => character.id)).size !== configurations.length) {
      throw new Error('Character IDs must be unique.');
    }

    this.clear();
    const seatRadius = this.raftConfig.radius + this.raftConfig.tubeThickness * 1.15;
    distributeCharacterAngles(configurations.length).forEach((angle, index) => {
      const configuration = { ...configurations[index]!, angle };
      const visual = new CharacterVisual(this.scene, this.shadowGenerator, configuration);
      visual.root.parent = this.raftRoot;
      const position = calculateCharacterPosition(0, 0, seatRadius, angle);
      visual.setPlacement(
        new Vector3(position.x, this.raftConfig.hullHeight * 0.5, position.z),
        calculateInwardYaw(angle)
      );
      this.characters.set(configuration.id, visual);
      if (this.modelProvider) void visual.replaceModel(this.modelProvider);
    });
  }

  setMovementDirection(id: string, direction?: { x: number; z: number }): void {
    if (!this.characters.has(id)) return;
    if (!direction || (direction.x === 0 && direction.z === 0)) {
      this.movementDirections.delete(id);
      this.characters.get(id)?.setMoving(false);
      return;
    }
    this.movementDirections.set(id, new Vector3(direction.x, 0, direction.z).normalize());
    this.characters.get(id)?.setMoving(true);
  }

  async useModelProvider(provider: CharacterModelProvider): Promise<void> {
    this.modelProvider = provider;
    await Promise.all(
      [...this.characters.values()].map((character) => character.replaceModel(provider))
    );
  }

  setCharacterOrbit(id: string, angle: number, facingSign: number): void {
    const visual = this.characters.get(id);
    if (!visual) return;
    const seatRadius = this.raftConfig.radius + this.raftConfig.tubeThickness * 1.15;
    const position = calculateCharacterPosition(0, 0, seatRadius, angle);
    const yaw = calculateInwardYaw(angle);
    visual.setOrbitPlacement(
      new Vector3(position.x, this.raftConfig.hullHeight * 0.5, position.z),
      yaw,
      facingSign
    );
  }

  setCharacterGasActive(id: string, active: boolean): void {
    this.characters.get(id)?.setGasActive(active);
  }

  setCharacterSuperBoost(id: string, active: boolean): void {
    this.characters.get(id)?.setSuperBoost(active);
  }

  setCharacterMoving(id: string, active: boolean): void {
    this.characters.get(id)?.setMoving(active);
  }

  syncNetworkPlayers(players: readonly NetworkPlayerMeta[]): void {
    const incomingIds = new Set(players.map((p) => p.id));
    for (const [id, visual] of this.characters) {
      if (!incomingIds.has(id)) {
        visual.dispose();
        this.characters.delete(id);
        this.movementDirections.delete(id);
      }
    }

    const seatRadius = this.raftConfig.radius + this.raftConfig.tubeThickness * 1.15;
    const angles = distributeCharacterAngles(Math.max(1, players.length));
    players.forEach((player, index) => {
      let visual = this.characters.get(player.id);
      if (!visual) {
        const angle = angles[index] ?? 0;
        visual = new CharacterVisual(this.scene, this.shadowGenerator, {
          id: player.id,
          nickname: player.nickname,
          color: player.color,
          angle
        });
        visual.root.parent = this.raftRoot;
        const pos = calculateCharacterPosition(0, 0, seatRadius, angle);
        visual.setPlacement(
          new Vector3(pos.x, this.raftConfig.hullHeight * 0.5, pos.z),
          calculateInwardYaw(angle)
        );
        this.characters.set(player.id, visual);
        if (this.modelProvider) void visual.replaceModel(this.modelProvider);
      }
      visual.setColor(player.color);
      visual.setHat(player.hat ?? 'none');
      visual.setDead(player.status === 'dead');
      visual.root.setEnabled(player.status !== 'disconnected');
    });
  }

  update(deltaSeconds: number): void {
    this.characters.forEach((visual) => {
      visual.update(deltaSeconds);
    });
  }

  get count(): number {
    return this.characters.size;
  }

  dispose(): void {
    this.clear();
  }

  private clear(): void {
    this.characters.forEach((visual) => visual.dispose());
    this.characters.clear();
    this.movementDirections.clear();
  }
}
