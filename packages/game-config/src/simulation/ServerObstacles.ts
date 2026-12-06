import RAPIER from '@dimforge/rapier3d-compat';
import type {
  BoosterConfig,
  BumperConfig,
  CurrentZoneConfig,
  MovingGatesConfig,
  ObstacleConfig,
  ObstacleType,
  PatrolMineConfig,
  PendulumConfig,
  PendulumHammerConfig,
  CurvedSpikeLogConfig,
  RockConfig,
  SafeWallConfig,
  SharedVec3,
  SpikeWallConfig,
  SpikedShellMineConfig,
  SpinnerConfig,
  SpinningCrossConfig,
  TimedDoorsConfig,
  WallSpikesConfig,
  WaterSlideConfig,
  WhirlpoolButtonArenaConfig,
  WhirlpoolConfig
} from '@fart-together/shared';

export interface ServerObstacleContext {
  triggerDoor(doorId: string, durationSeconds: number): void;
}

export interface ServerObstacleState {
  position: SharedVec3;
  rotationY: number;
  openProgress: number;
  active: boolean;
}

export interface ObstacleStepResult {
  lethalHit?: boolean;
  boostActive?: boolean;
}

export interface ServerObstacle {
  readonly id: string;
  readonly type: ObstacleType;
  readonly config: ObstacleConfig;
  readonly state: ServerObstacleState;
  update(elapsedSeconds: number, dt: number, raftBody: RAPIER.RigidBody, raftRadius: number): ObstacleStepResult;
  dispose(): void;
}

function yawQuaternion(angle: number): { x: number; y: number; z: number; w: number } {
  const half = angle * 0.5;
  return { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) };
}

function yawPitchQuaternion(yaw: number, pitch: number): { x: number; y: number; z: number; w: number } {
  const hy = yaw * 0.5;
  const hp = pitch * 0.5;
  const sy = Math.sin(hy);
  const cy = Math.cos(hy);
  const sp = Math.sin(hp);
  const cp = Math.cos(hp);
  // qY(yaw) * qZ(pitch)
  return {
    x: sy * sp,
    y: sy * cp,
    z: cy * sp,
    w: cy * cp
  };
}

function circleIntersectsRotatedBox(
  cx: number,
  cz: number,
  radius: number,
  bx: number,
  bz: number,
  halfW: number,
  halfD: number,
  rotationY = 0
): boolean {
  const dx = cx - bx;
  const dz = cz - bz;
  const cos = Math.cos(rotationY);
  const sin = Math.sin(rotationY);
  const localX = dx * cos - dz * sin;
  const localZ = dx * sin + dz * cos;
  const clampedX = Math.max(-halfW, Math.min(halfW, localX));
  const clampedZ = Math.max(-halfD, Math.min(halfD, localZ));
  const distX = localX - clampedX;
  const distZ = localZ - clampedZ;
  return distX * distX + distZ * distZ <= radius * radius;
}

export class SpikeWallObstacle implements ServerObstacle {
  readonly id: string;
  readonly type = 'spike_wall' as const;
  readonly state: ServerObstacleState;
  private readonly body: RAPIER.RigidBody;

  constructor(
    readonly config: SpikeWallConfig,
    private readonly world: RAPIER.World
  ) {
    this.id = config.id;
    this.state = {
      position: { ...config.position },
      rotationY: config.rotationY ?? 0,
      openProgress: 0,
      active: true
    };
    this.body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed()
        .setTranslation(config.position.x, config.position.y, config.position.z)
        .setRotation(yawQuaternion(this.state.rotationY))
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(config.size.width / 2, config.size.height / 2, config.size.depth / 2)
        .setSensor(true),
      this.body
    );
  }

  update(_elapsedSeconds: number, _dt: number, raftBody: RAPIER.RigidBody, raftRadius: number): ObstacleStepResult {
    if (!this.state.active) return {};
    const pos = raftBody.translation();
    const hit = circleIntersectsRotatedBox(
      pos.x,
      pos.z,
      raftRadius,
      this.config.position.x,
      this.config.position.z,
      this.config.size.width / 2,
      this.config.size.depth / 2,
      this.state.rotationY
    );
    return hit ? { lethalHit: true } : {};
  }

  dispose(): void {
    this.world.removeRigidBody(this.body);
  }
}

export class SafeWallObstacle implements ServerObstacle {
  readonly id: string;
  readonly type = 'safe_wall' as const;
  readonly state: ServerObstacleState;
  private readonly body: RAPIER.RigidBody;

  constructor(
    readonly config: SafeWallConfig,
    private readonly world: RAPIER.World
  ) {
    this.id = config.id;
    this.state = {
      position: { ...config.position },
      rotationY: config.rotationY ?? 0,
      openProgress: 0,
      active: true
    };
    this.body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed()
        .setTranslation(config.position.x, config.position.y, config.position.z)
        .setRotation(yawQuaternion(this.state.rotationY))
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(config.size.width / 2, config.size.height / 2, config.size.depth / 2)
        .setRestitution(config.restitution ?? 0.75)
        .setFriction(0.1),
      this.body
    );
  }

  update(): ObstacleStepResult {
    return {};
  }

  dispose(): void {
    this.world.removeRigidBody(this.body);
  }
}

export class MovingGatesObstacle implements ServerObstacle {
  readonly id: string;
  readonly type = 'moving_gates' as const;
  readonly state: ServerObstacleState;
  private readonly leftBody: RAPIER.RigidBody;
  private readonly rightBody: RAPIER.RigidBody;

  constructor(
    readonly config: MovingGatesConfig,
    private readonly world: RAPIER.World
  ) {
    this.id = config.id;
    this.state = {
      position: { ...config.position },
      rotationY: config.rotationY ?? 0,
      openProgress: 0,
      active: true
    };
    const halfLeafDepth = config.depth / 4;
    const sin = Math.sin(this.state.rotationY);
    const cos = Math.cos(this.state.rotationY);
    const rot = yawQuaternion(this.state.rotationY);
    this.leftBody = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(config.position.x - halfLeafDepth * sin, config.position.y, config.position.z - halfLeafDepth * cos)
        .setRotation(rot)
    );
    this.rightBody = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(config.position.x + halfLeafDepth * sin, config.position.y, config.position.z + halfLeafDepth * cos)
        .setRotation(rot)
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(config.width / 2, config.height / 2, halfLeafDepth)
        .setRestitution(0.72)
        .setFriction(0.1),
      this.leftBody
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(config.width / 2, config.height / 2, halfLeafDepth)
        .setRestitution(0.72)
        .setFriction(0.1),
      this.rightBody
    );
  }

  update(elapsedSeconds: number, _dt: number, raftBody: RAPIER.RigidBody, raftRadius: number): ObstacleStepResult {
    if (!this.state.active) return {};
    const cycle = Math.max(0.5, this.config.cycleSeconds);
    const phase = ((elapsedSeconds + (this.config.phaseOffset ?? 0)) / cycle) * Math.PI * 2;
    const openProgress = 0.5 - 0.5 * Math.cos(phase);
    this.state.openProgress = openProgress;

    const halfLeafDepth = this.config.depth / 4;
    const offset = halfLeafDepth + (this.config.openGap * 0.5) * openProgress;
    const sin = Math.sin(this.state.rotationY);
    const cos = Math.cos(this.state.rotationY);
    const leftX = this.config.position.x - offset * sin;
    const leftZ = this.config.position.z - offset * cos;
    const rightX = this.config.position.x + offset * sin;
    const rightZ = this.config.position.z + offset * cos;
    this.leftBody.setNextKinematicTranslation({
      x: leftX,
      y: this.config.position.y,
      z: leftZ
    });
    this.rightBody.setNextKinematicTranslation({
      x: rightX,
      y: this.config.position.y,
      z: rightZ
    });

    if (this.config.lethalWhenClosed && openProgress < 0.25) {
      const pos = raftBody.translation();
      const hitLeft = circleIntersectsRotatedBox(pos.x, pos.z, raftRadius, leftX, leftZ, this.config.width / 2, halfLeafDepth, this.state.rotationY);
      const hitRight = circleIntersectsRotatedBox(pos.x, pos.z, raftRadius, rightX, rightZ, this.config.width / 2, halfLeafDepth, this.state.rotationY);
      if (hitLeft || hitRight) return { lethalHit: true };
    }
    return {};
  }

  dispose(): void {
    this.world.removeRigidBody(this.leftBody);
    this.world.removeRigidBody(this.rightBody);
  }
}

export class SpinnerObstacle implements ServerObstacle {
  readonly id: string;
  readonly type = 'spinner' as const;
  readonly state: ServerObstacleState;
  private readonly body: RAPIER.RigidBody;

  constructor(
    readonly config: SpinnerConfig,
    private readonly world: RAPIER.World
  ) {
    this.id = config.id;
    this.state = {
      position: { ...config.position },
      rotationY: config.rotationY ?? 0,
      openProgress: 0,
      active: true
    };
    this.body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(config.position.x, config.position.y, config.position.z)
        .setRotation(yawQuaternion(this.state.rotationY))
    );
    const halfArm = config.armLength / 2;
    const halfThick = config.armThickness / 2;
    const halfH = config.height / 2;
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(halfArm, halfH, halfThick).setRestitution(0.75).setFriction(0.1), this.body);
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(halfThick, halfH, halfArm).setRestitution(0.75).setFriction(0.1), this.body);
  }

  update(elapsedSeconds: number, _dt: number, raftBody: RAPIER.RigidBody, raftRadius: number): ObstacleStepResult {
    if (!this.state.active) return {};
    const angle = (this.config.rotationY ?? 0) + elapsedSeconds * this.config.angularSpeed;
    this.state.rotationY = angle;
    this.body.setNextKinematicRotation(yawQuaternion(angle));

    if (this.config.lethal !== false) {
      const pos = raftBody.translation();
      const halfArm = this.config.armLength / 2;
      const halfThick = this.config.armThickness / 2;
      const hitA = circleIntersectsRotatedBox(pos.x, pos.z, raftRadius, this.config.position.x, this.config.position.z, halfArm, halfThick, angle);
      const hitB = circleIntersectsRotatedBox(pos.x, pos.z, raftRadius, this.config.position.x, this.config.position.z, halfThick, halfArm, angle);
      if (hitA || hitB) return { lethalHit: true };
    }
    return {};
  }

  dispose(): void {
    this.world.removeRigidBody(this.body);
  }
}

export class PendulumObstacle implements ServerObstacle {
  readonly id: string;
  readonly type = 'pendulum' as const;
  readonly state: ServerObstacleState;
  private readonly body: RAPIER.RigidBody;

  constructor(
    readonly config: PendulumConfig,
    private readonly world: RAPIER.World
  ) {
    this.id = config.id;
    this.state = {
      position: {
        x: config.position.x,
        y: config.position.y - config.length,
        z: config.position.z
      },
      rotationY: 0,
      openProgress: 0,
      active: true
    };
    this.body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
        this.state.position.x,
        this.state.position.y,
        this.state.position.z
      )
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.ball(config.bobRadius).setRestitution(0.65),
      this.body
    );
  }

  update(elapsedSeconds: number, _dt: number, raftBody: RAPIER.RigidBody, raftRadius: number): ObstacleStepResult {
    if (!this.state.active) return {};
    const angle =
      this.config.maxAngleRad *
      Math.sin(elapsedSeconds * this.config.frequencyHz * Math.PI * 2 + (this.config.phaseOffset ?? 0));
    this.state.openProgress = angle;
    const bobX = this.config.position.x + Math.sin(angle) * this.config.length;
    const bobY = this.config.position.y - Math.cos(angle) * this.config.length;
    const bobZ = this.config.position.z;
    this.state.position.x = bobX;
    this.state.position.y = bobY;
    this.state.position.z = bobZ;
    this.body.setNextKinematicTranslation({ x: bobX, y: bobY, z: bobZ });

    if (this.config.lethal !== false && bobY <= this.config.position.y - this.config.length + 1.8) {
      const pos = raftBody.translation();
      const dx = pos.x - bobX;
      const dz = pos.z - bobZ;
      const hitDist = raftRadius + this.config.bobRadius;
      if (dx * dx + dz * dz <= hitDist * hitDist) {
        return { lethalHit: true };
      }
    }
    return {};
  }

  dispose(): void {
    this.world.removeRigidBody(this.body);
  }
}

export class BoosterObstacle implements ServerObstacle {
  readonly id: string;
  readonly type = 'booster' as const;
  readonly state: ServerObstacleState;

  constructor(readonly config: BoosterConfig) {
    this.id = config.id;
    this.state = {
      position: { ...config.position },
      rotationY: config.rotationY ?? 0,
      openProgress: 0,
      active: true
    };
  }

  update(_elapsedSeconds: number, dt: number, raftBody: RAPIER.RigidBody, raftRadius: number): ObstacleStepResult {
    if (!this.state.active) return {};
    const pos = raftBody.translation();
    const inside = circleIntersectsRotatedBox(
      pos.x,
      pos.z,
      raftRadius * 0.5,
      this.config.position.x,
      this.config.position.z,
      this.config.size.width / 2,
      this.config.size.depth / 2,
      this.state.rotationY
    );
    if (inside) {
      const len = Math.hypot(this.config.direction.x, this.config.direction.z) || 1;
      const nx = this.config.direction.x / len;
      const nz = this.config.direction.z / len;
      const boostImpulse = this.config.impulse * 2.5 * dt;
      raftBody.applyImpulse(
        { x: nx * boostImpulse, y: 0, z: nz * boostImpulse },
        true
      );
      return { boostActive: true };
    }
    return {};
  }

  dispose(): void {}
}

export class WaterSlideObstacle implements ServerObstacle {
  readonly id: string;
  readonly type = 'water_slide' as const;
  readonly state: ServerObstacleState;

  constructor(readonly config: WaterSlideConfig) {
    this.id = config.id;
    this.state = {
      position: { ...config.position },
      rotationY: config.rotationY ?? 0,
      openProgress: 0,
      active: true
    };
  }

  update(_elapsedSeconds: number, _dt: number, raftBody: RAPIER.RigidBody): ObstacleStepResult {
    if (!this.state.active) return {};
    const pos = raftBody.translation();
    const dx = Math.abs(pos.x - this.config.position.x);
    const dz = Math.abs(pos.z - this.config.position.z);
    const inSlideLength = dx <= this.config.length / 2;
    const outOfLateralBounds = dz > this.config.width / 2;
    if (inSlideLength && outOfLateralBounds) {
      return { lethalHit: true };
    }
    return {};
  }

  dispose(): void {}
}

export class RockObstacle implements ServerObstacle {
  readonly id: string;
  readonly type = 'rock' as const;
  readonly state: ServerObstacleState;
  private readonly body: RAPIER.RigidBody;

  constructor(
    readonly config: RockConfig,
    private readonly world: RAPIER.World
  ) {
    this.id = config.id;
    this.state = {
      position: { ...config.position },
      rotationY: config.rotationY ?? 0,
      openProgress: 0,
      active: true
    };
    this.body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(config.position.x, config.position.y, config.position.z)
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.cylinder(config.height / 2, config.radius).setRestitution(0.72).setFriction(0.1),
      this.body
    );
  }

  update(): ObstacleStepResult {
    return {};
  }

  dispose(): void {
    this.world.removeRigidBody(this.body);
  }
}

export class CurrentZoneObstacle implements ServerObstacle {
  readonly id: string;
  readonly type = 'current_zone' as const;
  readonly state: ServerObstacleState;

  constructor(readonly config: CurrentZoneConfig) {
    this.id = config.id;
    this.state = {
      position: { ...config.position },
      rotationY: config.rotationY ?? 0,
      openProgress: 0,
      active: true
    };
  }

  update(_elapsedSeconds: number, dt: number, raftBody: RAPIER.RigidBody, raftRadius: number): ObstacleStepResult {
    if (!this.state.active) return {};
    const pos = raftBody.translation();
    const inside = circleIntersectsRotatedBox(
      pos.x,
      pos.z,
      raftRadius * 0.6,
      this.config.position.x,
      this.config.position.z,
      this.config.size.width / 2,
      this.config.size.depth / 2,
      this.state.rotationY
    );
    if (inside) {
      const len = Math.hypot(this.config.direction.x, this.config.direction.z) || 1;
      raftBody.applyImpulse(
        {
          x: (this.config.direction.x / len) * this.config.force * dt,
          y: 0,
          z: (this.config.direction.z / len) * this.config.force * dt
        },
        true
      );
    }
    return {};
  }

  dispose(): void {}
}

export class BumperObstacle implements ServerObstacle {
  readonly id: string;
  readonly type = 'bumper' as const;
  readonly state: ServerObstacleState;
  private readonly body: RAPIER.RigidBody;
  private cooldown = 0;

  constructor(
    readonly config: BumperConfig,
    private readonly world: RAPIER.World
  ) {
    this.id = config.id;
    this.state = {
      position: { ...config.position },
      rotationY: config.rotationY ?? 0,
      openProgress: 0,
      active: true
    };
    this.body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(config.position.x, config.position.y, config.position.z)
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.cylinder(config.height / 2, config.radius).setRestitution(0.9).setFriction(0.05),
      this.body
    );
  }

  update(_elapsedSeconds: number, dt: number, raftBody: RAPIER.RigidBody, raftRadius: number): ObstacleStepResult {
    if (!this.state.active) return {};
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.state.openProgress = Math.max(0, this.state.openProgress - dt * 4);
    const pos = raftBody.translation();
    const dx = pos.x - this.config.position.x;
    const dz = pos.z - this.config.position.z;
    const dist = Math.hypot(dx, dz);
    const hitDist = this.config.radius + raftRadius + 0.12;
    if (dist <= hitDist && this.cooldown <= 0) {
      const nx = dist > 0.001 ? dx / dist : 1;
      const nz = dist > 0.001 ? dz / dist : 0;
      raftBody.applyImpulse(
        { x: nx * this.config.bounceImpulse, y: 0, z: nz * this.config.bounceImpulse },
        true
      );
      this.cooldown = 0.25;
      this.state.openProgress = 1;
    }
    return {};
  }

  dispose(): void {
    this.world.removeRigidBody(this.body);
  }
}

export class WhirlpoolObstacle implements ServerObstacle {
  readonly id: string;
  readonly type = 'whirlpool' as const;
  readonly state: ServerObstacleState;

  constructor(readonly config: WhirlpoolConfig) {
    this.id = config.id;
    this.state = {
      position: { ...config.position },
      rotationY: 0,
      openProgress: 0,
      active: true
    };
  }

  update(elapsedSeconds: number, dt: number, raftBody: RAPIER.RigidBody): ObstacleStepResult {
    if (!this.state.active) return {};
    this.state.rotationY = elapsedSeconds * (this.config.spinForce >= 0 ? 2.2 : -2.2);
    const pos = raftBody.translation();
    const dx = this.config.position.x - pos.x;
    const dz = this.config.position.z - pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.2 && dist <= this.config.radius) {
      const falloff = 1 - dist / this.config.radius;
      const rx = dx / dist;
      const rz = dz / dist;
      const tx = -rz;
      const tz = rx;
      raftBody.applyImpulse(
        {
          x: (rx * this.config.pullForce + tx * this.config.spinForce) * falloff * dt,
          y: 0,
          z: (rz * this.config.pullForce + tz * this.config.spinForce) * falloff * dt
        },
        true
      );
    }
    return {};
  }

  dispose(): void {}
}

export class WallSpikesObstacle implements ServerObstacle {
  readonly id: string;
  readonly type = 'wall_spikes' as const;
  readonly state: ServerObstacleState;
  private readonly body: RAPIER.RigidBody;

  constructor(
    readonly config: WallSpikesConfig,
    private readonly world: RAPIER.World
  ) {
    this.id = config.id;
    this.state = {
      position: { ...config.position },
      rotationY: config.rotationY ?? 0,
      openProgress: 0,
      active: true
    };
    const height = config.height ?? 1.4;
    const depth = config.depth ?? 0.95;
    this.body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed()
        .setTranslation(config.position.x, config.position.y, config.position.z)
        .setRotation(yawQuaternion(this.state.rotationY))
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(config.length / 2, height / 2, depth / 2).setSensor(true),
      this.body
    );
  }

  update(_elapsedSeconds: number, _dt: number, raftBody: RAPIER.RigidBody, raftRadius: number): ObstacleStepResult {
    if (!this.state.active) return {};
    const pos = raftBody.translation();
    const depth = this.config.depth ?? 0.95;
    if (Math.abs(pos.y - this.config.position.y) > 2.4) return {};
    const hit = circleIntersectsRotatedBox(
      pos.x,
      pos.z,
      raftRadius,
      this.config.position.x,
      this.config.position.z,
      this.config.length / 2,
      depth / 2,
      this.state.rotationY
    );
    return hit ? { lethalHit: true } : {};
  }

  dispose(): void {
    this.world.removeRigidBody(this.body);
  }
}

export class SpikedShellMineObstacle implements ServerObstacle {
  readonly id: string;
  readonly type = 'spiked_shell_mine' as const;
  readonly state: ServerObstacleState;
  private readonly body: RAPIER.RigidBody;

  constructor(
    readonly config: SpikedShellMineConfig,
    private readonly world: RAPIER.World
  ) {
    this.id = config.id;
    this.state = {
      position: { ...config.position },
      rotationY: config.rotationY ?? 0,
      openProgress: 0,
      active: true
    };
    this.body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
        config.position.x,
        config.position.y,
        config.position.z
      )
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.ball(config.radius).setSensor(true),
      this.body
    );
  }

  update(elapsedSeconds: number, _dt: number, raftBody: RAPIER.RigidBody, raftRadius: number): ObstacleStepResult {
    if (!this.state.active) return {};
    const amp = this.config.driftAmplitude ?? 0;
    const speed = this.config.driftSpeed ?? 1.2;
    const axis = this.config.driftAxis ?? { x: 0, z: 1 };
    const axisLen = Math.hypot(axis.x, axis.z) || 1;
    const offset = amp > 0 ? Math.sin(elapsedSeconds * speed + (this.config.phaseOffset ?? 0)) * amp : 0;
    const x = this.config.position.x + (axis.x / axisLen) * offset;
    const z = this.config.position.z + (axis.z / axisLen) * offset;
    this.state.position.x = x;
    this.state.position.z = z;
    this.body.setNextKinematicTranslation({ x, y: this.config.position.y, z });

    const pos = raftBody.translation();
    if (Math.abs(pos.y - this.config.position.y) > 2.4) return {};
    const hitDist = raftRadius + this.config.radius * 0.88;
    const dx = pos.x - x;
    const dz = pos.z - z;
    return dx * dx + dz * dz <= hitDist * hitDist ? { lethalHit: true } : {};
  }

  dispose(): void {
    this.world.removeRigidBody(this.body);
  }
}

export class SpinningCrossObstacle implements ServerObstacle {
  readonly id: string;
  readonly type = 'spinning_cross' as const;
  readonly state: ServerObstacleState;
  private readonly body: RAPIER.RigidBody;

  constructor(
    readonly config: SpinningCrossConfig,
    private readonly world: RAPIER.World
  ) {
    this.id = config.id;
    this.state = {
      position: { ...config.position },
      rotationY: config.rotationY ?? 0,
      openProgress: 0,
      active: true
    };
    this.body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(config.position.x, config.position.y, config.position.z)
        .setRotation(yawQuaternion(this.state.rotationY))
    );
    const halfArm = config.armLength / 2;
    const halfThick = config.armThickness / 2;
    const halfH = config.height / 2;
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(halfArm, halfH, halfThick).setRestitution(0.75).setFriction(0.1),
      this.body
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(halfThick, halfH, halfArm).setRestitution(0.75).setFriction(0.1),
      this.body
    );
  }

  update(elapsedSeconds: number, _dt: number, raftBody: RAPIER.RigidBody, raftRadius: number): ObstacleStepResult {
    if (!this.state.active) return {};
    const angle = (this.config.rotationY ?? 0) + elapsedSeconds * this.config.angularSpeed;
    this.state.rotationY = angle;
    this.body.setNextKinematicRotation(yawQuaternion(angle));

    if (this.config.lethal !== false) {
      const pos = raftBody.translation();
      if (Math.abs(pos.y - this.config.position.y) > 2.4) return {};
      const halfArm = this.config.armLength / 2;
      const halfThick = this.config.armThickness / 2;
      const hitA = circleIntersectsRotatedBox(pos.x, pos.z, raftRadius, this.config.position.x, this.config.position.z, halfArm, halfThick, angle);
      const hitB = circleIntersectsRotatedBox(pos.x, pos.z, raftRadius, this.config.position.x, this.config.position.z, halfThick, halfArm, angle);
      if (hitA || hitB) return { lethalHit: true };
    }
    return {};
  }

  dispose(): void {
    this.world.removeRigidBody(this.body);
  }
}

export class PendulumHammerObstacle implements ServerObstacle {
  readonly id: string;
  readonly type = 'pendulum_hammer' as const;
  readonly state: ServerObstacleState;
  private readonly body: RAPIER.RigidBody;

  constructor(
    readonly config: PendulumHammerConfig,
    private readonly world: RAPIER.World
  ) {
    this.id = config.id;
    this.state = {
      position: {
        x: config.position.x,
        y: config.position.y - config.length,
        z: config.position.z
      },
      rotationY: config.rotationY ?? 0,
      openProgress: 0,
      active: true
    };
    this.body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(this.state.position.x, this.state.position.y, this.state.position.z)
        .setRotation(yawQuaternion(this.state.rotationY))
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.ball(config.hammerRadius).setRestitution(0.7),
      this.body
    );
  }

  update(elapsedSeconds: number, _dt: number, raftBody: RAPIER.RigidBody, raftRadius: number): ObstacleStepResult {
    if (!this.state.active) return {};
    const angle =
      this.config.maxAngleRad *
      Math.sin(elapsedSeconds * this.config.frequencyHz * Math.PI * 2 + (this.config.phaseOffset ?? 0));
    this.state.openProgress = angle;
    const swingOffset = Math.sin(angle) * this.config.length;
    const yaw = this.state.rotationY;
    const bobX = this.config.position.x + Math.cos(yaw) * swingOffset;
    const bobY = this.config.position.y - Math.cos(angle) * this.config.length;
    const bobZ = this.config.position.z - Math.sin(yaw) * swingOffset;
    this.state.position.x = bobX;
    this.state.position.y = bobY;
    this.state.position.z = bobZ;
    this.body.setNextKinematicTranslation({ x: bobX, y: bobY, z: bobZ });

    if (this.config.lethal !== false && bobY <= this.config.position.y - this.config.length + 1.9) {
      const pos = raftBody.translation();
      const dx = pos.x - bobX;
      const dz = pos.z - bobZ;
      const hitDist = raftRadius + this.config.hammerRadius;
      if (dx * dx + dz * dz <= hitDist * hitDist) {
        return { lethalHit: true };
      }
    }
    return {};
  }

  dispose(): void {
    this.world.removeRigidBody(this.body);
  }
}

export class TimedDoorsObstacle implements ServerObstacle {
  readonly id: string;
  readonly type = 'timed_doors' as const;
  readonly state: ServerObstacleState;
  private readonly leftBody: RAPIER.RigidBody;
  private readonly rightBody: RAPIER.RigidBody;
  private openTimer = 0;

  constructor(
    readonly config: TimedDoorsConfig,
    private readonly world: RAPIER.World
  ) {
    this.id = config.id;
    this.state = {
      position: { ...config.position },
      rotationY: config.rotationY ?? 0,
      openProgress: 0,
      active: true
    };
    const halfLeafDepth = config.depth / 4;
    const sin = Math.sin(this.state.rotationY);
    const cos = Math.cos(this.state.rotationY);
    const rot = yawQuaternion(this.state.rotationY);
    this.leftBody = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(config.position.x - halfLeafDepth * sin, config.position.y, config.position.z - halfLeafDepth * cos)
        .setRotation(rot)
    );
    this.rightBody = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(config.position.x + halfLeafDepth * sin, config.position.y, config.position.z + halfLeafDepth * cos)
        .setRotation(rot)
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(config.width / 2, config.height / 2, halfLeafDepth)
        .setRestitution(0.6)
        .setFriction(0.1),
      this.leftBody
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(config.width / 2, config.height / 2, halfLeafDepth)
        .setRestitution(0.6)
        .setFriction(0.1),
      this.rightBody
    );
  }

  triggerOpen(durationSeconds?: number): void {
    this.openTimer = Math.max(this.openTimer, durationSeconds ?? this.config.openDurationSeconds ?? 10);
  }

  update(elapsedSeconds: number, dt: number): ObstacleStepResult {
    if (!this.state.active) return {};
    if (this.config.cycleSeconds && this.config.cycleSeconds > 0 && this.openTimer <= 0) {
      const cycle = Math.max(0.8, this.config.cycleSeconds);
      const phase = (elapsedSeconds / cycle) * Math.PI * 2;
      this.state.openProgress = 0.5 - 0.5 * Math.cos(phase);
    } else if (this.openTimer > 0) {
      this.openTimer = Math.max(0, this.openTimer - dt);
      this.state.openProgress = Math.min(1, this.state.openProgress + dt * 2.5);
    } else {
      this.state.openProgress = Math.max(0, this.state.openProgress - dt * 1.6);
    }
    const halfLeafDepth = this.config.depth / 4;
    const offset = halfLeafDepth + (this.config.openGap * 0.5) * this.state.openProgress;
    const sin = Math.sin(this.state.rotationY);
    const cos = Math.cos(this.state.rotationY);
    this.leftBody.setNextKinematicTranslation({
      x: this.config.position.x - offset * sin,
      y: this.config.position.y,
      z: this.config.position.z - offset * cos
    });
    this.rightBody.setNextKinematicTranslation({
      x: this.config.position.x + offset * sin,
      y: this.config.position.y,
      z: this.config.position.z + offset * cos
    });
    return {};
  }

  dispose(): void {
    this.world.removeRigidBody(this.leftBody);
    this.world.removeRigidBody(this.rightBody);
  }
}

export class WhirlpoolButtonArenaObstacle implements ServerObstacle {
  readonly id: string;
  readonly type = 'whirlpool_button_arena' as const;
  readonly state: ServerObstacleState;
  private triggeredTimer = 0;

  constructor(
    readonly config: WhirlpoolButtonArenaConfig,
    private readonly context?: ServerObstacleContext
  ) {
    this.id = config.id;
    this.state = {
      position: { ...config.position },
      rotationY: 0,
      openProgress: 0,
      active: true
    };
  }

  update(elapsedSeconds: number, dt: number, raftBody: RAPIER.RigidBody, raftRadius: number): ObstacleStepResult {
    if (!this.state.active) return {};
    this.state.rotationY = elapsedSeconds * (this.config.spinForce >= 0 ? 2.2 : -2.2);
    if (this.triggeredTimer > 0) {
      this.triggeredTimer = Math.max(0, this.triggeredTimer - dt);
    }
    this.state.openProgress = this.triggeredTimer > 0 ? 1 : 0;

    const pos = raftBody.translation();
    const dx = this.config.position.x - pos.x;
    const dz = this.config.position.z - pos.z;
    const dist = Math.hypot(dx, dz);

    const buttonRadius = this.config.buttonRadius ?? 1.8;
    if (dist <= buttonRadius + raftRadius) {
      const duration = this.config.openDurationSeconds ?? 10;
      this.triggeredTimer = duration;
      this.state.openProgress = 1;
      this.context?.triggerDoor(this.config.targetDoorId, duration);
    }

    if (dist > 0.2 && dist <= this.config.radius) {
      const falloff = 1 - dist / this.config.radius;
      const rx = dx / dist;
      const rz = dz / dist;
      const tx = -rz;
      const tz = rx;
      raftBody.applyImpulse(
        {
          x: (rx * this.config.pullForce + tx * this.config.spinForce) * falloff * dt,
          y: 0,
          z: (rz * this.config.pullForce + tz * this.config.spinForce) * falloff * dt
        },
        true
      );
    }
    return {};
  }

  dispose(): void {}
}

export class PatrolMineObstacle implements ServerObstacle {
  readonly id: string;
  readonly type = 'patrol_mine' as const;
  readonly state: ServerObstacleState;
  private readonly body: RAPIER.RigidBody;

  constructor(
    readonly config: PatrolMineConfig,
    private readonly world: RAPIER.World
  ) {
    this.id = config.id;
    this.state = {
      position: { ...config.position },
      rotationY: config.rotationY ?? 0,
      openProgress: 0,
      active: true
    };
    this.body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
        config.position.x,
        config.position.y,
        config.position.z
      )
    );
    this.world.createCollider(RAPIER.ColliderDesc.ball(config.radius).setSensor(true), this.body);
  }

  update(elapsedSeconds: number, _dt: number, raftBody: RAPIER.RigidBody, raftRadius: number): ObstacleStepResult {
    if (!this.state.active) return {};
    const amp = this.config.driftAmplitude ?? 3.5;
    const speed = this.config.driftSpeed ?? 1.6;
    const axis = this.config.driftAxis ?? { x: 0, z: 1 };
    const axisLen = Math.hypot(axis.x, axis.z) || 1;
    const offset = Math.sin(elapsedSeconds * speed + (this.config.phaseOffset ?? 0)) * amp;
    const x = this.config.position.x + (axis.x / axisLen) * offset;
    const z = this.config.position.z + (axis.z / axisLen) * offset;
    this.state.position.x = x;
    this.state.position.z = z;
    this.body.setNextKinematicTranslation({ x, y: this.config.position.y, z });

    const pos = raftBody.translation();
    if (Math.abs(pos.y - this.config.position.y) > 2.4) return {};
    const hitDist = raftRadius + this.config.radius * 0.88;
    const dx = pos.x - x;
    const dz = pos.z - z;
    return dx * dx + dz * dz <= hitDist * hitDist ? { lethalHit: true } : {};
  }

  dispose(): void {
    this.world.removeRigidBody(this.body);
  }
}

export class CurvedSpikeLogObstacle implements ServerObstacle {
  readonly id: string;
  readonly type = 'curved_spike_log' as const;
  readonly state: ServerObstacleState;
  private readonly body: RAPIER.RigidBody;
  private readonly samplePoints: Array<{ x: number; z: number }>;

  constructor(
    readonly config: CurvedSpikeLogConfig,
    private readonly world: RAPIER.World
  ) {
    this.id = config.id;
    const yaw = config.rotationY ?? 0;
    this.state = {
      position: { ...config.position },
      rotationY: yaw,
      openProgress: 0,
      active: true
    };
    const tubeRadius = config.tubeRadius ?? 0.55;
    this.body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(config.position.x, config.position.y, config.position.z)
    );
    this.samplePoints = [];
    const steps = 7;
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);
    for (let i = 0; i < steps; i += 1) {
      const t = i / (steps - 1) - 0.5;
      const a = t * config.arcAngleRad;
      const lx = Math.sin(a) * config.arcRadius;
      const lz = (Math.cos(a) - 1) * config.arcRadius;
      const wx = config.position.x + lx * cosY + lz * sinY;
      const wz = config.position.z - lx * sinY + lz * cosY;
      this.samplePoints.push({ x: wx, z: wz });
      this.world.createCollider(
        RAPIER.ColliderDesc.ball(tubeRadius)
          .setTranslation(wx - config.position.x, 0, wz - config.position.z)
          .setSensor(true),
        this.body
      );
    }
  }

  update(_elapsedSeconds: number, _dt: number, raftBody: RAPIER.RigidBody, raftRadius: number): ObstacleStepResult {
    if (!this.state.active || this.config.lethal === false) return {};
    const pos = raftBody.translation();
    if (Math.abs(pos.y - this.config.position.y) > 2.4) return {};
    const hitDist = raftRadius + (this.config.tubeRadius ?? 0.55) * 0.9;
    const hitDistSq = hitDist * hitDist;
    for (const pt of this.samplePoints) {
      const dx = pos.x - pt.x;
      const dz = pos.z - pt.z;
      if (dx * dx + dz * dz <= hitDistSq) {
        return { lethalHit: true };
      }
    }
    return {};
  }

  dispose(): void {
    this.world.removeRigidBody(this.body);
  }
}

export function createServerObstacle(
  config: ObstacleConfig,
  world: RAPIER.World,
  context?: ServerObstacleContext
): ServerObstacle {
  switch (config.type) {
    case 'spike_wall':
      return new SpikeWallObstacle(config, world);
    case 'safe_wall':
      return new SafeWallObstacle(config, world);
    case 'moving_gates':
      return new MovingGatesObstacle(config, world);
    case 'spinner':
      return new SpinnerObstacle(config, world);
    case 'pendulum':
      return new PendulumObstacle(config, world);
    case 'booster':
      return new BoosterObstacle(config);
    case 'water_slide':
      return new WaterSlideObstacle(config);
    case 'rock':
      return new RockObstacle(config, world);
    case 'current_zone':
      return new CurrentZoneObstacle(config);
    case 'bumper':
      return new BumperObstacle(config, world);
    case 'whirlpool':
      return new WhirlpoolObstacle(config);
    case 'wall_spikes':
      return new WallSpikesObstacle(config, world);
    case 'spiked_shell_mine':
      return new SpikedShellMineObstacle(config, world);
    case 'spinning_cross':
      return new SpinningCrossObstacle(config, world);
    case 'pendulum_hammer':
      return new PendulumHammerObstacle(config, world);
    case 'timed_doors':
      return new TimedDoorsObstacle(config, world);
    case 'whirlpool_button_arena':
      return new WhirlpoolButtonArenaObstacle(config, context);
    case 'patrol_mine':
      return new PatrolMineObstacle(config, world);
    case 'curved_spike_log':
      return new CurvedSpikeLogObstacle(config, world);
  }
}
