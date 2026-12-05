export type QualityLevel = 'low' | 'medium' | 'high';

export interface QualityProfile {
  level: QualityLevel;
  hardwareScalingLevel: number;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  waterSubdivisions: number;
  particleDensity: number;
}

export const QUALITY_PROFILES: Readonly<Record<QualityLevel, QualityProfile>> = {
  low: {
    level: 'low',
    hardwareScalingLevel: 1.5,
    shadowsEnabled: false,
    shadowMapSize: 512,
    waterSubdivisions: 8,
    particleDensity: 0.4
  },
  medium: {
    level: 'medium',
    hardwareScalingLevel: 1.0,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    waterSubdivisions: 20,
    particleDensity: 0.75
  },
  high: {
    level: 'high',
    hardwareScalingLevel: 1.0,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    waterSubdivisions: 36,
    particleDensity: 1.0
  }
};
