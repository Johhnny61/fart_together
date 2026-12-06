import RAPIER from '@dimforge/rapier3d-compat';
import { GAME_CONFIG } from '../index.js';
import {
  radialGasReaction,
  type CanyonMesaConfig,
  type ObstacleConfig,
  type PlayerInputCommand,
  type TrackSegmentConfig
} from '@fart-together/shared';
import {
  createServerObstacle,
  TimedDoorsObstacle,
  type ServerObstacle,
  type ServerObstacleContext
} from './ServerObstacles.js';

export interface SimulationPlayer {
  id: string;
  orbitAngle: number;
  input: PlayerInputCommand;
}

export interface SimulationStepResult {
  lethalObstacleId?: string;
  superBoostActive?: boolean;
}

function yawPitchQuat(yaw: number, pitch: number): { x: number; y: number; z: number; w: number } {
  const hy = yaw * 0.5;
  const hp = pitch * 0.5;
  const sy = Math.sin(hy);
  const cy = Math.cos(hy);
  const sp = Math.sin(hp);
  const cp = Math.cos(hp);
  return { x: sy * sp, y: sy * cp, z: cy * sp, w: cy * cp };
}

export class RaftSimulation {
  readonly world: RAPIER.World;
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  obstacles: ServerObstacle[];
  private floorBodies: RAPIER.RigidBody[] = [];
  private trackSegments: readonly TrackSegmentConfig[];
  private elapsedSeconds = 0;
  private superBoostRemaining = 0;
  private jumpLaunchCooldown = 0;
  private airborneRemaining = 0;
  private readonly prevGasByPlayer = new Map<string, boolean>();
  private readonly tapHistoryByPlayer = new Map<string, number[]>();
  private boostDecay = 0;
  private disposed = false;

  constructor(
    obstacleConfigs: readonly ObstacleConfig[] = GAME_CONFIG.race.obstacles,
    startPosition: { x: number; y: number; z: number } = { x: 0, y: 0.78, z: 0 },
    trackSegments: readonly TrackSegmentConfig[] = [],
    mesas: readonly CanyonMesaConfig[] = []
  ) {
    this.world = new RAPIER.World({ x: 0, y: -14, z: 0 });
    this.world.timestep = GAME_CONFIG.simulation.fixedTimeStepSeconds;
    this.body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(startPosition.x, startPosition.y, startPosition.z)
        .enabledTranslations(true, true, true)
        .enabledRotations(false, true, false)
        .setLinearDamping(GAME_CONFIG.raft.linearDamping)
        .setAngularDamping(GAME_CONFIG.raft.angularDamping)
        .setAdditionalMass(GAME_CONFIG.raft.mass)
    );
    this.collider = this.world.createCollider(
      RAPIER.ColliderDesc.roundCylinder(GAME_CONFIG.raft.height / 2, GAME_CONFIG.raft.radius, 0.14)
        .setFriction(GAME_CONFIG.raft.friction)
        .setRestitution(GAME_CONFIG.raft.restitution),
      this.body
    );
    this.trackSegments = trackSegments;
    this.buildTrackFloors(trackSegments);
    this.buildMesaColliders(mesas);
    this.obstacles = this.buildObstacles(obstacleConfigs);
  }

  private buildObstacles(configs: readonly ObstacleConfig[]): ServerObstacle[] {
    const context: ServerObstacleContext = {
      triggerDoor: (doorId, durationSeconds) => {
        for (const obstacle of this.obstacles) {
          if (obstacle.id === doorId && obstacle instanceof TimedDoorsObstacle) {
            obstacle.triggerOpen(durationSeconds);
          }
        }
      }
    };
    return configs.map((config) => createServerObstacle(config, this.world, context));
  }

  step(players: Iterable<SimulationPlayer>): SimulationStepResult {
    if (this.disposed) return {};
    const dt = GAME_CONFIG.simulation.fixedTimeStepSeconds;
    this.elapsedSeconds += dt;
    this.superBoostRemaining = Math.max(0, this.superBoostRemaining - dt);
    this.jumpLaunchCooldown = Math.max(0, this.jumpLaunchCooldown - dt);
    if (this.airborneRemaining > 0) {
      this.airborneRemaining = Math.max(0, this.airborneRemaining - dt);
      if (this.airborneRemaining === 0) {
        this.body.setLinearDamping(GAME_CONFIG.raft.linearDamping);
      }
    }

    const playerList = Array.from(players);
    let activeGasCount = 0;
    const tapWindowSec = GAME_CONFIG.gas.superBoostTapWindowMs / 1000;
    for (const player of playerList) {
      const wasGas = this.prevGasByPlayer.get(player.id) ?? false;
      if (player.input.gas) {
        activeGasCount += 1;
        if (!wasGas) {
          const history = (this.tapHistoryByPlayer.get(player.id) ?? []).filter(
            (t) => this.elapsedSeconds - t <= tapWindowSec
          );
          history.push(this.elapsedSeconds);
          this.tapHistoryByPlayer.set(player.id, history);
          if (history.length >= 3) {
            this.superBoostRemaining = GAME_CONFIG.gas.superBoostDurationMs / 1000;
            this.tapHistoryByPlayer.set(player.id, []);
          }
        }
      }
      this.prevGasByPlayer.set(player.id, player.input.gas);
    }

    const superBoostActive = activeGasCount >= 2 || this.superBoostRemaining > 0;
    const boostMult = superBoostActive ? GAME_CONFIG.gas.superBoostMultiplier : 1;

    for (const player of playerList) {
      if (!player.input.gas) continue;
      const reaction = radialGasReaction(player.orbitAngle);
      const magnitude = GAME_CONFIG.gas.impulsePerSecond * boostMult * dt;
      const localPoint = {
        x: Math.cos(player.orbitAngle) * GAME_CONFIG.character.seatRadius,
        y: 0,
        z: Math.sin(player.orbitAngle) * GAME_CONFIG.character.seatRadius
      };
      const rotation = this.body.rotation();
      const position = this.body.translation();
      const impulse = rotate(reaction.x * magnitude, reaction.y, reaction.z * magnitude, rotation);
      const offset = rotate(localPoint.x, localPoint.y, localPoint.z, rotation);
      this.body.applyImpulseAtPoint(
        impulse,
        { x: position.x + offset.x, y: position.y + offset.y, z: position.z + offset.z },
        true
      );
    }

    let lethalObstacleId: string | undefined;
    let boosterTriggered = false;
    for (const obstacle of this.obstacles) {
      const result = obstacle.update(this.elapsedSeconds, dt, this.body, GAME_CONFIG.raft.radius);
      if (result.lethalHit && !lethalObstacleId) {
        lethalObstacleId = obstacle.id;
      }
      if (result.boostActive) {
        boosterTriggered = true;
      }
    }

    if (boosterTriggered) {
      this.boostDecay = 1;
      this.body.setLinearDamping(0.35);
    } else if (this.boostDecay > 0) {
      this.boostDecay = Math.max(0, this.boostDecay - GAME_CONFIG.raft.boostDecayPerSecond * dt);
      if (this.boostDecay === 0 && this.airborneRemaining === 0) {
        this.body.setLinearDamping(GAME_CONFIG.raft.linearDamping);
      }
    }

    this.applyAqueductFlow(dt);
    this.applyWallRepulsion(dt);

    this.world.step();
    this.applyJumpRampLaunch();
    const effectiveMaxSpeed =
      GAME_CONFIG.raft.maxLinearSpeed + GAME_CONFIG.raft.boostExtraSpeed * this.boostDecay;
    this.limitHorizontalVelocity(this.body.linvel(), effectiveMaxSpeed, (velocity) =>
      this.body.setLinvel(velocity, true)
    );
    this.limitVelocity(this.body.angvel(), GAME_CONFIG.raft.maxAngularSpeed, (velocity) =>
      this.body.setAngvel(velocity, true)
    );
    return { lethalObstacleId, superBoostActive };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const obstacle of this.obstacles) {
      obstacle.dispose();
    }
    this.clearTrackFloors();
    this.world.free();
  }

  reloadObstacles(
    obstacleConfigs: readonly ObstacleConfig[],
    startPosition: { x: number; y: number; z: number },
    trackSegments: readonly TrackSegmentConfig[] = this.trackSegments,
    mesas: readonly CanyonMesaConfig[] = []
  ): void {
    if (this.disposed) return;
    for (const obstacle of this.obstacles) {
      obstacle.dispose();
    }
    this.clearTrackFloors();
    this.trackSegments = trackSegments;
    this.buildTrackFloors(trackSegments);
    this.buildMesaColliders(mesas);
    this.elapsedSeconds = 0;
    this.jumpLaunchCooldown = 0;
    this.airborneRemaining = 0;
    this.body.setLinearDamping(GAME_CONFIG.raft.linearDamping);
    this.reset(startPosition);
    this.obstacles = this.buildObstacles(obstacleConfigs);
  }

  private buildTrackFloors(segments: readonly TrackSegmentConfig[]): void {
    if (segments.length === 0) {
      // Fallback flat water plane for isolated unit tests
      const flat = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.4, 0)
      );
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(120, 0.4, 120).setFriction(0.04).setRestitution(0.1),
        flat
      );
      this.floorBodies.push(flat);
      return;
    }

    // Start cap capsule behind first segment so raft cannot drift backwards
    const first = segments[0]!;
    const fdx = first.to.x - first.from.x;
    const fdz = first.to.z - first.from.z;
    const fLen = Math.hypot(fdx, fdz) || 1;
    const fHeading = Math.atan2(fdz, fdx);
    const capBody = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed()
        .setTranslation(
          first.from.x - (fdx / fLen) * 5.0,
          first.from.y + 0.9,
          first.from.z - (fdz / fLen) * 5.0
        )
        .setRotation(yawPitchQuat(-fHeading + Math.PI / 2, -Math.PI / 2))
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.capsule(first.width * 0.5, 0.7).setFriction(0.0).setRestitution(0.7),
      capBody
    );
    this.floorBodies.push(capBody);

    // Build a single seamless TriMesh floor from spline cross-sections (no protruding cuboid corners)
    const vertices: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= segments.length; i += 1) {
      const seg = i < segments.length ? segments[i]! : segments[segments.length - 1]!;
      const prev = i > 0 ? segments[i - 1]! : seg;
      const basePos = i < segments.length ? seg.from : seg.to;
      const dx = i < segments.length ? seg.to.x - seg.from.x : prev.to.x - prev.from.x;
      const dz = i < segments.length ? seg.to.z - seg.from.z : prev.to.z - prev.from.z;
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len;
      const nz = dx / len;
      const isWalled = (seg.edgeType ?? 'walled') === 'walled';
      const halfW = seg.width * 0.5 + (isWalled ? 0.25 : 0);

      // Extend the very first cross-section slightly behind start so the raft is always supported at spawn
      const backOffset = i === 0 ? 3.5 : 0;
      const px = basePos.x - (dx / len) * backOffset;
      const pz = basePos.z - (dz / len) * backOffset;

      vertices.push(px + nx * halfW, basePos.y, pz + nz * halfW);
      vertices.push(px - nx * halfW, basePos.y, pz - nz * halfW);
    }

    for (let i = 0; i < segments.length; i += 1) {
      if (segments[i]!.edgeType === 'jump_gap') continue;
      const l0 = i * 2;
      const r0 = i * 2 + 1;
      const l1 = (i + 1) * 2;
      const r1 = (i + 1) * 2 + 1;
      indices.push(l0, l1, r0);
      indices.push(r0, l1, r1);
    }

    if (indices.length > 0) {
      const floorBody = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
      this.world.createCollider(
        RAPIER.ColliderDesc.trimesh(new Float32Array(vertices), new Uint32Array(indices))
          .setFriction(0.0)
          .setRestitution(0.1),
        floorBody
      );
      this.floorBodies.push(floorBody);
    }

    for (const seg of segments) {
      const dx = seg.to.x - seg.from.x;
      const dy = seg.to.y - seg.from.y;
      const dz = seg.to.z - seg.from.z;
      const horizLen = Math.hypot(dx, dz);
      if (horizLen < 0.01) continue;
      const totalLen = Math.hypot(horizLen, dy);
      const heading = Math.atan2(dz, dx);
      const pitch = Math.atan2(dy, horizLen);
      const midX = (seg.from.x + seg.to.x) * 0.5;
      const midY = (seg.from.y + seg.to.y) * 0.5;
      const midZ = (seg.from.z + seg.to.z) * 0.5;

      if ((seg.edgeType ?? 'walled') === 'walled') {
        const railRadius = 0.7;
        const halfRailOffset = seg.width * 0.5 + railRadius;
        const nx = -dz / horizLen;
        const nz = dx / horizLen;
        const railQuat = yawPitchQuat(-heading, pitch - Math.PI / 2);

        for (const side of [1, -1]) {
          const railBody = this.world.createRigidBody(
            RAPIER.RigidBodyDesc.fixed()
              .setTranslation(midX + nx * halfRailOffset * side, midY + 0.85, midZ + nz * halfRailOffset * side)
              .setRotation(railQuat)
          );
          this.world.createCollider(
            RAPIER.ColliderDesc.capsule(totalLen * 0.5 + 0.15, railRadius)
              .setFriction(0.0)
              .setRestitution(0.75),
            railBody
          );
          this.floorBodies.push(railBody);
        }
      }
    }
  }

  private buildMesaColliders(mesas: readonly CanyonMesaConfig[]): void {
    for (const mesa of mesas) {
      const mesaBody = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(
          mesa.position.x,
          mesa.position.y + mesa.height * 0.5,
          mesa.position.z
        )
      );
      this.world.createCollider(
        RAPIER.ColliderDesc.cylinder(mesa.height * 0.5, mesa.radius * 0.92)
          .setFriction(0.0)
          .setRestitution(0.5),
        mesaBody
      );
      this.floorBodies.push(mesaBody);
    }
  }

  private clearTrackFloors(): void {
    for (const body of this.floorBodies) {
      this.world.removeRigidBody(body);
    }
    this.floorBodies = [];
  }

  private applyJumpRampLaunch(): void {
    if (this.jumpLaunchCooldown > 0 || this.trackSegments.length < 2) return;
    const pos = this.body.translation();
    const vel = this.body.linvel();
    for (let i = 0; i < this.trackSegments.length - 1; i += 1) {
      const seg = this.trackSegments[i]!;
      const next = this.trackSegments[i + 1]!;
      if (seg.edgeType === 'jump_gap' || next.edgeType !== 'jump_gap') continue;
      const dx = seg.to.x - seg.from.x;
      const dz = seg.to.z - seg.from.z;
      const horizSq = dx * dx + dz * dz;
      if (horizSq < 0.01) continue;
      const t = ((pos.x - seg.from.x) * dx + (pos.z - seg.from.z) * dz) / horizSq;
      if (t < 0.78 || t > 1.12) continue;
      const clampedT = Math.min(1, t);
      const projX = seg.from.x + dx * clampedT;
      const projZ = seg.from.z + dz * clampedT;
      const lateralDist = Math.hypot(pos.x - projX, pos.z - projZ);
      if (lateralDist > seg.width * 0.55 || Math.abs(pos.y - seg.to.y) > 2.2) continue;

      const horizLen = Math.sqrt(horizSq);
      const vFwd = (vel.x * dx + vel.z * dz) / horizLen;
      if (vFwd >= 9.0) {
        const launchVy = Math.max(vel.y, Math.min(10.0, vFwd * 0.75));
        this.body.setLinvel({ x: vel.x, y: launchVy, z: vel.z }, true);
        this.body.setLinearDamping(0.15);
        this.airborneRemaining = 0.85;
        this.jumpLaunchCooldown = 0.9;
      }
      break;
    }
  }

  private applyAqueductFlow(dt: number): void {
    if (this.trackSegments.length === 0) return;
    const pos = this.body.translation();
    for (let i = 0; i < this.trackSegments.length; i += 1) {
      const seg = this.trackSegments[i]!;
      const dx = seg.to.x - seg.from.x;
      const dy = seg.to.y - seg.from.y;
      const dz = seg.to.z - seg.from.z;
      const horizSq = dx * dx + dz * dz;
      if (horizSq < 0.01) continue;
      const t = ((pos.x - seg.from.x) * dx + (pos.z - seg.from.z) * dz) / horizSq;
      if (t < -0.05 || t > 1.05) continue;
      const clampedT = Math.max(0, Math.min(1, t));
      const projX = seg.from.x + dx * clampedT;
      const projZ = seg.from.z + dz * clampedT;
      const lateralDist = Math.hypot(pos.x - projX, pos.z - projZ);
      if (lateralDist <= seg.width * 0.55) {
        const horizLen = Math.sqrt(horizSq);
        const slope = dy / horizLen;
        let isPreGapRamp = false;
        for (let k = 1; k <= 5 && i + k < this.trackSegments.length; k += 1) {
          if (this.trackSegments[i + k]!.edgeType === 'jump_gap') {
            isPreGapRamp = true;
            break;
          }
        }
        // +38% faster base current + slope gravity (no backward drag on pre-jump upward ramps)
        const baseCurrent = 20.0;
        const slopeGravity =
          isPreGapRamp && slope > 0 ? 0 : slope < 0 ? Math.abs(slope) * 170 : -slope * 185;
        const netFlow = (baseCurrent + slopeGravity) * 2.2;
        this.body.applyImpulse(
          { x: (dx / horizLen) * netFlow * dt, y: 0, z: (dz / horizLen) * netFlow * dt },
          true
        );
        break;
      }
    }
  }

  private applyWallRepulsion(dt: number): void {
    if (this.trackSegments.length === 0) return;
    const pos = this.body.translation();
    for (const seg of this.trackSegments) {
      if ((seg.edgeType ?? 'walled') !== 'walled') continue;
      const dx = seg.to.x - seg.from.x;
      const dz = seg.to.z - seg.from.z;
      const horizSq = dx * dx + dz * dz;
      if (horizSq < 0.01) continue;
      const t = ((pos.x - seg.from.x) * dx + (pos.z - seg.from.z) * dz) / horizSq;
      if (t < 0 || t > 1) continue;
      const horizLen = Math.sqrt(horizSq);
      const nx = -dz / horizLen;
      const nz = dx / horizLen;
      const projX = seg.from.x + dx * t;
      const projZ = seg.from.z + dz * t;
      const signedLateral = (pos.x - projX) * nx + (pos.z - projZ) * nz;
      const maxLateral = Math.max(1.0, seg.width * 0.5 - GAME_CONFIG.raft.radius - 0.15);
      if (Math.abs(signedLateral) > maxLateral) {
        const pushSign = -Math.sign(signedLateral);
        const penetration = Math.abs(signedLateral) - maxLateral;
        const pushForce = (45 + penetration * 80) * dt;
        this.body.applyImpulse({ x: nx * pushSign * pushForce, y: 0, z: nz * pushSign * pushForce }, true);
        break;
      }
    }
  }

  private limitHorizontalVelocity(
    velocity: { x: number; y: number; z: number },
    maximum: number,
    write: (velocity: { x: number; y: number; z: number }) => void
  ): void {
    const horiz = Math.hypot(velocity.x, velocity.z);
    if (horiz <= maximum) return;
    const scale = maximum / horiz;
    write({ x: velocity.x * scale, y: velocity.y, z: velocity.z * scale });
  }

  reset(position: { x: number; y: number; z: number }): void {
    if (this.disposed) return;
    this.boostDecay = 0;
    this.airborneRemaining = 0;
    this.superBoostRemaining = 0;
    this.jumpLaunchCooldown = 0;
    this.body.setTranslation(position, true);
    this.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  private limitVelocity(
    velocity: { x: number; y: number; z: number },
    maximum: number,
    write: (velocity: { x: number; y: number; z: number }) => void
  ): void {
    const length = Math.hypot(velocity.x, velocity.y, velocity.z);
    if (length <= maximum) return;
    const scale = maximum / length;
    write({ x: velocity.x * scale, y: velocity.y * scale, z: velocity.z * scale });
  }
}

function rotate(x: number, y: number, z: number, quaternion: { x: number; y: number; z: number; w: number }) {
  const ix = quaternion.w * x + quaternion.y * z - quaternion.z * y;
  const iy = quaternion.w * y + quaternion.z * x - quaternion.x * z;
  const iz = quaternion.w * z + quaternion.x * y - quaternion.y * x;
  const iw = -quaternion.x * x - quaternion.y * y - quaternion.z * z;
  return {
    x: ix * quaternion.w + iw * -quaternion.x + iy * -quaternion.z - iz * -quaternion.y,
    y: iy * quaternion.w + iw * -quaternion.y + iz * -quaternion.x - ix * -quaternion.z,
    z: iz * quaternion.w + iw * -quaternion.z + ix * -quaternion.y - iy * -quaternion.x
  };
}
