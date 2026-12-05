export interface CameraConfig {
  heightAngle: number;
  minimumDistance: number;
  maximumDistance: number;
  distancePerTrackWidth: number;
  lookAheadDistance: number;
  movementLookAheadMultiplier: number;
  targetSmoothing: number;
  rotationSmoothing: number;
  distanceSmoothing: number;
  movementHeadingThreshold: number;
  collisionRadius: number;
}

export const DEFAULT_CAMERA_CONFIG: Readonly<CameraConfig> = {
  heightAngle: 0.96,
  minimumDistance: 15,
  maximumDistance: 24,
  distancePerTrackWidth: 1.55,
  lookAheadDistance: 12,
  movementLookAheadMultiplier: 1.0,
  targetSmoothing: 4.8,
  rotationSmoothing: 3.6,
  distanceSmoothing: 3.2,
  movementHeadingThreshold: 0.15,
  collisionRadius: 0.65
};
