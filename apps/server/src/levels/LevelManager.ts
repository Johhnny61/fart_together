import { LEVELS, getLevelById } from '@fart-together/game-config';
import type { LevelConfig, ObstacleConfig, SharedVec3 } from '@fart-together/shared';

export class LevelManager {
  private currentLevel: LevelConfig;

  constructor(initialLevelId = LEVELS[0]!.id) {
    this.currentLevel = getLevelById(initialLevelId);
  }

  get level(): LevelConfig {
    return this.currentLevel;
  }

  get currentLevelIndex(): number {
    const idx = LEVELS.findIndex((l) => l.id === this.currentLevel.id);
    return idx >= 0 ? idx : 0;
  }

  get totalLevels(): number {
    return LEVELS.length;
  }

  hasNextLevel(): boolean {
    return this.currentLevelIndex < LEVELS.length - 1;
  }

  advanceToNextLevel(): LevelConfig | undefined {
    const next = LEVELS[this.currentLevelIndex + 1];
    if (!next) return undefined;
    this.currentLevel = next;
    return next;
  }

  get availableLevels(): readonly LevelConfig[] {
    return LEVELS;
  }

  selectLevel(levelId: string): LevelConfig {
    this.currentLevel = getLevelById(levelId);
    return this.currentLevel;
  }

  getScaledObstacles(): ObstacleConfig[] {
    const mult = this.currentLevel.difficulty.hazardSpeedMultiplier;
    return this.currentLevel.obstacles.map((obs) => {
      if (obs.type === 'moving_gates') {
        return { ...obs, cycleSeconds: obs.cycleSeconds / mult };
      }
      if (obs.type === 'spinner') {
        return { ...obs, angularSpeed: obs.angularSpeed * mult };
      }
      if (obs.type === 'pendulum') {
        return { ...obs, frequencyHz: obs.frequencyHz * mult };
      }
      return { ...obs };
    });
  }

  isOutOfBounds(position: SharedVec3): boolean {
    const { minX, maxX, minZ, maxZ, minY } = this.currentLevel.bounds;
    if (minY !== undefined && position.y < minY) return true;
    return position.x < minX || position.x > maxX || position.z < minZ || position.z > maxZ;
  }
}
