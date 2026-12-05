import RAPIER from '@dimforge/rapier3d-compat';
import type {
  BoosterConfig,
  MovingGatesConfig,
  ObstacleConfig,
  ObstacleType,
  PendulumConfig,
  RockConfig,
  SafeWallConfig,
  SharedVec3,
  SpikeWallConfig,
  SpinnerConfig,
  WaterSlideConfig
} from '@fart-together/shared';

export interface ServerObstacleState {
  position: SharedVec3;
  rotationY: number;
  openProgress: number;
  active: boolean;
}

export interface ObstacleStepResult {
  lethalHit?: boolean;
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
  const cos = Math.cos(-rotationY);
  const sin = Math.sin(-rotationY);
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
    this.leftBody = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(config.position.x, config.position.y, config.position.z - halfLeafDepth)
    );
    this.rightBody = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(config.position.x, config.position.y, config.position.z + halfLeafDepth)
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
    this.leftBody.setNextKinematicTranslation({
      x: this.config.position.x,
      y: this.config.position.y,
      z: this.config.position.z - offset
    });
    this.rightBody.setNextKinematicTranslation({
      x: this.config.position.x,
      y: this.config.position.y,
      z: this.config.position.z + offset
    });

    if (this.config.lethalWhenClosed && openProgress < 0.25) {
      const pos = raftBody.translation();
      const hitLeft = circleIntersectsRotatedBox(pos.x, pos.z, raftRadius, this.config.position.x, this.config.position.z - offset, this.config.width / 2, halfLeafDepth);
      const hitRight = circleIntersectsRotatedBox(pos.x, pos.z, raftRadius, this.config.position.x, this.config.position.z + offset, this.config.width / 2, halfLeafDepth);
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

    if (this.config.lethal !== false && bobY <= 1.8) {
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
      raftBody.applyImpulse(
        { x: nx * this.config.impulse * dt, y: 0, z: nz * this.config.impulse * dt },
        true
      );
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

export function createServerObstacle(config: ObstacleConfig, world: RAPIER.World): ServerObstacle {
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
  }
}
