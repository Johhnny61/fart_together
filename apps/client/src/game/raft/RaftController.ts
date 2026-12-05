import { Quaternion, type Scene, type ShadowGenerator } from '@babylonjs/core';
import type RAPIER from '@dimforge/rapier3d-compat';
import { dampAngle } from '../characters/CharacterPlacement';
import { DEFAULT_RAFT_CONFIG, type RaftConfig, type RaftVector3 } from './RaftConfig';
import { RaftPhysics } from './RaftPhysics';
import { RaftVisual } from './RaftVisual';

export interface RaftControllerOptions {
  scene: Scene;
  shadowGenerator: ShadowGenerator;
  world: RAPIER.World;
  config?: RaftConfig;
}

/**
 * Public bridge for gameplay systems. The controller is the only class that
 * synchronizes a Rapier rigid body with a Babylon visual hierarchy.
 */
export class RaftController {
  readonly visual: RaftVisual;
  readonly physics: RaftPhysics;
  readonly config: RaftConfig;
  private disposed = false;
  private authoritativePose?: {
    targetPosition: RaftVector3;
    targetRotationY: number;
    currentPosition: RaftVector3;
    currentRotationY: number;
    linearVelocity: RaftVector3;
  };
  private waveElapsed = 0;

  constructor(options: RaftControllerOptions) {
    this.config = options.config ?? DEFAULT_RAFT_CONFIG;
    this.physics = new RaftPhysics(options.world, this.config);
    this.visual = new RaftVisual(options.scene, options.shadowGenerator, this.config);
    this.syncVisual();
  }

  update(): void {
    if (!this.disposed) this.syncVisual();
  }

  setAuthoritativePose(
    position: RaftVector3,
    rotationY: number,
    linearVelocity: RaftVector3
  ): void {
    if (this.disposed) return;
    if (!this.authoritativePose) {
      this.authoritativePose = {
        targetPosition: { ...position },
        targetRotationY: rotationY,
        currentPosition: { ...position },
        currentRotationY: rotationY,
        linearVelocity: { ...linearVelocity }
      };
      this.applyVisualPose(position, rotationY);
      return;
    }
    this.authoritativePose.targetPosition = { ...position };
    this.authoritativePose.targetRotationY = rotationY;
    this.authoritativePose.linearVelocity = { ...linearVelocity };
  }

  updateAuthoritativeSmoothing(deltaSeconds: number): void {
    if (this.disposed || !this.authoritativePose) return;
    this.waveElapsed += deltaSeconds;
    const alpha = 1 - Math.exp(-18 * Math.max(0, deltaSeconds));
    const pose = this.authoritativePose;
    pose.currentPosition.x += (pose.targetPosition.x - pose.currentPosition.x) * alpha;
    pose.currentPosition.y += (pose.targetPosition.y - pose.currentPosition.y) * alpha;
    pose.currentPosition.z += (pose.targetPosition.z - pose.currentPosition.z) * alpha;
    pose.currentRotationY = dampAngle(pose.currentRotationY, pose.targetRotationY, 18, deltaSeconds);
    this.applyVisualPose(pose.currentPosition, pose.currentRotationY);
  }

  private applyVisualPose(position: RaftVector3, rotationY: number): void {
    const pitchX = Math.sin(this.waveElapsed * 2.1) * 0.025;
    const rollZ = Math.cos(this.waveElapsed * 1.7) * 0.025;
    const rotation = Quaternion.FromEulerAngles(pitchX, rotationY, rollZ);
    this.visual.sync(position, { x: rotation.x, y: rotation.y, z: rotation.z, w: rotation.w });
  }

  applyImpulse(impulse: RaftVector3): void {
    this.physics.applyImpulse(impulse);
  }

  applyForce(force: RaftVector3): void {
    this.physics.applyForce(force);
  }

  applyTorqueImpulse(torque: RaftVector3): void {
    this.physics.applyTorqueImpulse(torque);
  }

  applyImpulseAtLocalPoint(impulse: RaftVector3, point: RaftVector3): void {
    this.physics.applyLocalImpulseAtPoint(impulse, point);
  }

  limitVelocities(): void {
    this.physics.limitVelocities();
  }

  setLinearVelocity(velocity: RaftVector3): void {
    this.physics.setLinearVelocity(velocity);
  }

  setAngularVelocity(velocity: RaftVector3): void {
    this.physics.setAngularVelocity(velocity);
  }

  getPosition(): RaftVector3 {
    return this.authoritativePose?.currentPosition ?? this.physics.getPosition();
  }

  getLinearVelocity(): RaftVector3 {
    return this.authoritativePose?.linearVelocity ?? this.physics.getLinearVelocity();
  }

  getForwardDirection(): RaftVector3 {
    if (this.authoritativePose) {
      const yaw = this.authoritativePose.currentRotationY;
      return { x: Math.sin(yaw), y: 0, z: Math.cos(yaw) };
    }
    return this.physics.getForwardDirection();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.visual.dispose();
    this.physics.dispose();
  }

  private syncVisual(): void {
    this.visual.sync(this.physics.getPosition(), this.physics.getRotation());
  }
}
