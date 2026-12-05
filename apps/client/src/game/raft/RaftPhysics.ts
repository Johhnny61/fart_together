import RAPIER from '@dimforge/rapier3d-compat';
import type { RaftConfig, RaftVector3 } from './RaftConfig';

export interface RaftRotation {
  x: number;
  y: number;
  z: number;
  w: number;
}

/** Rapier-only representation. It never imports Babylon or render types. */
export class RaftPhysics {
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  private disposed = false;

  constructor(
    private readonly world: RAPIER.World,
    private readonly config: RaftConfig
  ) {
    const bodyDescription = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(config.initialPosition.x, config.initialPosition.y, config.initialPosition.z)
      .setRotation(config.initialRotation)
      .setLinearDamping(config.linearDamping)
      .setAngularDamping(config.angularDamping)
      .setAdditionalMass(config.mass);

    this.body = world.createRigidBody(bodyDescription);
    this.collider = world.createCollider(
      RAPIER.ColliderDesc.cylinder(config.hullHeight / 2, config.radius)
        .setRestitution(0.18)
        .setFriction(0.7),
      this.body
    );
  }

  applyImpulse(impulse: RaftVector3): void {
    this.body.applyImpulse(impulse, true);
  }

  applyForce(force: RaftVector3): void {
    this.body.addForce(force, true);
  }

  applyTorqueImpulse(torque: RaftVector3): void {
    this.body.applyTorqueImpulse(torque, true);
  }

  applyImpulseAtPoint(impulse: RaftVector3, point: RaftVector3): void {
    this.body.applyImpulseAtPoint(impulse, point, true);
  }

  applyLocalImpulseAtPoint(localImpulse: RaftVector3, localPoint: RaftVector3): void {
    const rotation = this.getRotation();
    const position = this.getPosition();
    const impulse = this.rotateVector(localImpulse, rotation);
    const offset = this.rotateVector(localPoint, rotation);
    this.applyImpulseAtPoint(impulse, {
      x: position.x + offset.x,
      y: position.y + offset.y,
      z: position.z + offset.z
    });
  }

  limitVelocities(): void {
    this.limitVelocity(this.body.linvel(), this.config.maxLinearSpeed, (velocity) =>
      this.body.setLinvel(velocity, true)
    );
    this.limitVelocity(this.body.angvel(), this.config.maxAngularSpeed, (velocity) =>
      this.body.setAngvel(velocity, true)
    );
  }

  setLinearVelocity(velocity: RaftVector3): void {
    this.body.setLinvel(velocity, true);
  }

  setAngularVelocity(velocity: RaftVector3): void {
    this.body.setAngvel(velocity, true);
  }

  getPosition(): RaftVector3 {
    const translation = this.body.translation();
    return { x: translation.x, y: translation.y, z: translation.z };
  }

  getRotation(): RaftRotation {
    const rotation = this.body.rotation();
    return { x: rotation.x, y: rotation.y, z: rotation.z, w: rotation.w };
  }

  getLinearVelocity(): RaftVector3 {
    const velocity = this.body.linvel();
    return { x: velocity.x, y: velocity.y, z: velocity.z };
  }

  getForwardDirection(): RaftVector3 {
    return this.rotateVector({ x: 0, y: 0, z: 1 }, this.getRotation());
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.world.removeRigidBody(this.body);
  }

  private limitVelocity(
    velocity: RaftVector3,
    maximum: number,
    write: (value: RaftVector3) => void
  ): void {
    const length = Math.hypot(velocity.x, velocity.y, velocity.z);
    if (length > maximum) {
      const scale = maximum / length;
      write({ x: velocity.x * scale, y: velocity.y * scale, z: velocity.z * scale });
    }
  }

  private rotateVector(vector: RaftVector3, rotation: RaftRotation): RaftVector3 {
    const { x, y, z, w } = rotation;
    const ix = w * vector.x + y * vector.z - z * vector.y;
    const iy = w * vector.y + z * vector.x - x * vector.z;
    const iz = w * vector.z + x * vector.y - y * vector.x;
    const iw = -x * vector.x - y * vector.y - z * vector.z;
    return {
      x: ix * w + iw * -x + iy * -z - iz * -y,
      y: iy * w + iw * -y + iz * -x - ix * -z,
      z: iz * w + iw * -z + ix * -y - iy * -x
    };
  }
}
