import { ArcRotateCamera, Scene, Vector3 } from '@babylonjs/core';
import { DEFAULT_CAMERA_CONFIG, type CameraConfig } from './CameraConfig';
import { cameraAlphaFromForward, smoothAngle, smoothFactor } from './CameraMath';

export interface CameraRaftPort {
  getPosition(): { x: number; y: number; z: number };
  getLinearVelocity(): { x: number; y: number; z: number };
  getForwardDirection(): { x: number; y: number; z: number };
}

export class CameraController {
  readonly camera: ArcRotateCamera;
  private readonly smoothedTarget = Vector3.Zero();
  private trackWidth = Number.POSITIVE_INFINITY;
  private shakeRemaining = 0;
  private shakeIntensity = 0;
  private shakeElapsed = 0;
  private disposed = false;

  constructor(
    private readonly scene: Scene,
    private readonly raft: CameraRaftPort,
    private readonly config: CameraConfig = DEFAULT_CAMERA_CONFIG
  ) {
    this.camera = new ArcRotateCamera(
      'team-follow-camera',
      -Math.PI / 2,
      config.heightAngle,
      config.maximumDistance,
      Vector3.Zero(),
      scene
    );
    this.camera.lowerBetaLimit = config.heightAngle;
    this.camera.upperBetaLimit = config.heightAngle;
    this.camera.lowerRadiusLimit = config.minimumDistance;
    this.camera.upperRadiusLimit = config.maximumDistance;
    this.camera.panningSensibility = 0;
    this.camera.inertia = 0;
    this.camera.checkCollisions = true;
    this.camera.collisionRadius.copyFromFloats(
      config.collisionRadius,
      config.collisionRadius,
      config.collisionRadius
    );
    scene.collisionsEnabled = true;

    const position = raft.getPosition();
    this.smoothedTarget.copyFromFloats(position.x, position.y, position.z);
    this.camera.setTarget(this.smoothedTarget);
  }

  /** Allows a future level/track system to shrink the view in tight corridors. */
  setTrackWidth(width: number): void {
    this.trackWidth = Math.max(width, 0);
  }

  triggerShake(durationSeconds = 0.15, intensity = 0.24): void {
    this.shakeRemaining = Math.max(this.shakeRemaining, durationSeconds);
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
  }

  update(deltaSeconds: number): void {
    if (this.disposed) return;

    const position = this.raft.getPosition();
    const velocity = this.raft.getLinearVelocity();
    const horizontalVelocity = new Vector3(velocity.x, 0, velocity.z);
    const speed = horizontalVelocity.length();
    const forward =
      speed > this.config.movementHeadingThreshold
        ? horizontalVelocity.scale(1 / speed)
        : Vector3.FromArray([
            this.raft.getForwardDirection().x,
            this.raft.getForwardDirection().y,
            this.raft.getForwardDirection().z
          ]);

    const targetDistance = this.getTargetDistance();
    const lookAhead =
      this.config.lookAheadDistance + speed * this.config.movementLookAheadMultiplier;
    const desiredTarget = new Vector3(position.x, position.y, position.z).add(
      forward.scale(lookAhead)
    );
    Vector3.LerpToRef(
      this.smoothedTarget,
      desiredTarget,
      smoothFactor(this.config.targetSmoothing, deltaSeconds),
      this.smoothedTarget
    );
    if (this.shakeRemaining > 0) {
      this.shakeRemaining = Math.max(0, this.shakeRemaining - deltaSeconds);
      this.shakeElapsed += deltaSeconds;
      const decay = this.shakeRemaining / 0.15;
      const ox = Math.sin(this.shakeElapsed * 55) * this.shakeIntensity * decay;
      const oz = Math.cos(this.shakeElapsed * 48) * this.shakeIntensity * decay;
      this.camera.setTarget(this.smoothedTarget.add(new Vector3(ox, 0, oz)));
      if (this.shakeRemaining === 0) this.shakeIntensity = 0;
    } else {
      this.camera.setTarget(this.smoothedTarget);
    }

    const desiredAlpha = cameraAlphaFromForward(forward);
    this.camera.alpha = smoothAngle(
      this.camera.alpha,
      desiredAlpha,
      smoothFactor(this.config.rotationSmoothing, deltaSeconds)
    );
    this.camera.radius +=
      (targetDistance - this.camera.radius) *
      smoothFactor(this.config.distanceSmoothing, deltaSeconds);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.camera.dispose();
  }

  private getTargetDistance(): number {
    if (!Number.isFinite(this.trackWidth)) return this.config.maximumDistance;
    return Math.min(
      this.config.maximumDistance,
      Math.max(this.config.minimumDistance, this.trackWidth * this.config.distancePerTrackWidth)
    );
  }
}
