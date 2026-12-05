import { LEVELS, getLevelById } from '@fart-together/game-config';
import type { LevelConfig, ObstacleConfig, SharedVec3 } from '@fart-together/shared';

export class LevelManager {
  private currentLevel: LevelConfig;

  constructor(initialLevelId = 'training') {
    this.currentLevel = getLevelById(initialLevelId);
  }

  get level(): LevelConfig {
    return this.currentLevel;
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
    const { minX, maxX, minZ, maxZ } = this.currentLevel.bounds;
    return position.x < minX || position.x > maxX || position.z < minZ || position.z > maxZ;
  }
}
