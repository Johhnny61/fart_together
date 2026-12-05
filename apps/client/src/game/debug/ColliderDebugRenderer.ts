import {
  Color4,
  MeshBuilder,
  Vector3,
  type LinesMesh,
  type Scene
} from '@babylonjs/core';
import RAPIER from '@dimforge/rapier3d-compat';
import { GAME_CONFIG } from '@fart-together/game-config';
import type { LevelConfig, ObstacleConfig, TrackSegmentConfig } from '@fart-together/shared';

function yawQuat(angle: number): { x: number; y: number; z: number; w: number } {
  const half = angle * 0.5;
  return { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) };
}

function yawPitchQuat(yaw: number, pitch: number): { x: number; y: number; z: number; w: number } {
  const hy = yaw * 0.5;
  const hp = pitch * 0.5;
  const sy = Math.sin(hy);
  const cy = Math.cos(hy);
  const sp = Math.sin(hp);
  const cp = Math.cos(hp);
  return {
    x: sy * sp,
    y: sy * cp,
    z: cy * sp,
    w: cy * cp
  };
}

interface DebugDynamicBody {
  kind: 'moving_gates' | 'spinner' | 'pendulum';
  config: ObstacleConfig;
  bodies: RAPIER.RigidBody[];
}

/**
 * Renders live Rapier 3D collider wireframes in Babylon.js when toggled via F3 or `debugColliders`.
 */
export class ColliderDebugRenderer {
  private enabled = false;
  private debugWorld?: RAPIER.World;
  private linesMesh?: LinesMesh;
  private raftBody?: RAPIER.RigidBody;
  private dynamicObstacles: DebugDynamicBody[] = [];
  private level?: LevelConfig;

  constructor(private readonly scene: Scene) {}

  isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    if (!enabled) {
      this.clearVisuals();
      this.freeWorld();
      return;
    }
    if (this.level) {
      this.rebuildWorld(this.level);
    }
  }

  toggle(): boolean {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  setLevel(level: LevelConfig): void {
    this.level = level;
    if (this.enabled) {
      this.rebuildWorld(level);
    }
  }

  update(
    elapsedSeconds: number,
    raftPos: { x: number; y: number; z: number },
    raftRotationY: number
  ): void {
    if (!this.enabled || !this.debugWorld) return;

    this.raftBody?.setTranslation({ x: raftPos.x, y: raftPos.y, z: raftPos.z }, true);
    this.raftBody?.setRotation(yawQuat(raftRotationY), true);

    for (const item of this.dynamicObstacles) {
      if (item.kind === 'moving_gates' && item.config.type === 'moving_gates') {
        const cfg = item.config;
        const cycle = Math.max(0.5, cfg.cycleSeconds);
        const phase = ((elapsedSeconds + (cfg.phaseOffset ?? 0)) / cycle) * Math.PI * 2;
        const openProgress = 0.5 - 0.5 * Math.cos(phase);
        const halfLeafDepth = cfg.depth / 4;
        const offset = halfLeafDepth + (cfg.openGap * 0.5) * openProgress;
        const yaw = cfg.rotationY ?? 0;
        const sin = Math.sin(yaw);
        const cos = Math.cos(yaw);
        item.bodies[0]?.setTranslation(
          { x: cfg.position.x - offset * sin, y: cfg.position.y, z: cfg.position.z - offset * cos },
          true
        );
        item.bodies[1]?.setTranslation(
          { x: cfg.position.x + offset * sin, y: cfg.position.y, z: cfg.position.z + offset * cos },
          true
        );
      } else if (item.kind === 'spinner' && item.config.type === 'spinner') {
        const cfg = item.config;
        const angle = (cfg.rotationY ?? 0) + elapsedSeconds * cfg.angularSpeed;
        item.bodies[0]?.setRotation(yawQuat(angle), true);
      } else if (item.kind === 'pendulum' && item.config.type === 'pendulum') {
        const cfg = item.config;
        const angle =
          cfg.maxAngleRad *
          Math.sin(elapsedSeconds * cfg.frequencyHz * Math.PI * 2 + (cfg.phaseOffset ?? 0));
        item.bodies[0]?.setTranslation(
          {
            x: cfg.position.x + Math.sin(angle) * cfg.length,
            y: cfg.position.y - Math.cos(angle) * cfg.length,
            z: cfg.position.z
          },
          true
        );
      }
    }

    this.debugWorld.step();
    const { vertices, colors } = this.debugWorld.debugRender();
    const lineCount = Math.floor(vertices.length / 6);
    if (lineCount === 0) {
      this.clearVisuals();
      return;
    }

    const lines: Vector3[][] = [];
    const lineColors: Color4[][] = [];
    for (let i = 0; i < lineCount; i += 1) {
      const vIdx = i * 6;
      const cIdx = i * 8;
      lines.push([
        new Vector3(vertices[vIdx]!, vertices[vIdx + 1]!, vertices[vIdx + 2]!),
        new Vector3(vertices[vIdx + 3]!, vertices[vIdx + 4]!, vertices[vIdx + 5]!)
      ]);
      lineColors.push([
        new Color4(colors[cIdx]!, colors[cIdx + 1]!, colors[cIdx + 2]!, 1),
        new Color4(colors[cIdx + 4]!, colors[cIdx + 5]!, colors[cIdx + 6]!, 1)
      ]);
    }

    this.clearVisuals();
    this.linesMesh = MeshBuilder.CreateLineSystem(
      'rapier-debug-colliders',
      { lines, colors: lineColors },
      this.scene
    );
    this.linesMesh.isPickable = false;
    this.linesMesh.alwaysSelectAsActiveMesh = true;
  }

  dispose(): void {
    this.clearVisuals();
    this.freeWorld();
  }

  private clearVisuals(): void {
    this.linesMesh?.dispose();
    this.linesMesh = undefined;
  }

  private freeWorld(): void {
    this.dynamicObstacles = [];
    this.raftBody = undefined;
    if (this.debugWorld) {
      this.debugWorld.free();
      this.debugWorld = undefined;
    }
  }

  private rebuildWorld(level: LevelConfig): void {
    this.freeWorld();
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    this.debugWorld = world;

    this.raftBody = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(
        level.startPosition.x,
        level.startPosition.y + 0.5,
        level.startPosition.z
      )
    );
    world.createCollider(
      RAPIER.ColliderDesc.roundCylinder(GAME_CONFIG.raft.height * 0.5, GAME_CONFIG.raft.radius, 0.14),
      this.raftBody
    );

    this.buildTrackColliders(world, level.trackGeometry.segments);
    this.buildObstacleColliders(world, level.obstacles);
  }

  private buildTrackColliders(world: RAPIER.World, segments: readonly TrackSegmentConfig[]): void {
    if (segments.length === 0) return;

    const first = segments[0]!;
    const fdx = first.to.x - first.from.x;
    const fdz = first.to.z - first.from.z;
    const fLen = Math.hypot(fdx, fdz) || 1;
    const fHeading = Math.atan2(fdz, fdx);
    const capBody = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed()
        .setTranslation(
          first.from.x - (fdx / fLen) * 5.0,
          first.from.y + 0.9,
          first.from.z - (fdz / fLen) * 5.0
        )
        .setRotation(yawPitchQuat(-fHeading + Math.PI / 2, -Math.PI / 2))
    );
    world.createCollider(RAPIER.ColliderDesc.capsule(first.width * 0.5, 0.7), capBody);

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
      indices.push(l0, l1, r0, r0, l1, r1);
    }
    if (indices.length > 0) {
      const floorBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
      world.createCollider(
        RAPIER.ColliderDesc.trimesh(new Float32Array(vertices), new Uint32Array(indices)),
        floorBody
      );
    }

    for (const seg of segments) {
      if ((seg.edgeType ?? 'walled') !== 'walled') continue;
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
      const railRadius = 0.7;
      const halfRailOffset = seg.width * 0.5 + railRadius;
      const nx = -dz / horizLen;
      const nz = dx / horizLen;
      const railQuat = yawPitchQuat(-heading, pitch - Math.PI / 2);

      for (const side of [1, -1]) {
        const railBody = world.createRigidBody(
          RAPIER.RigidBodyDesc.fixed()
            .setTranslation(midX + nx * halfRailOffset * side, midY + 0.85, midZ + nz * halfRailOffset * side)
            .setRotation(railQuat)
        );
        world.createCollider(RAPIER.ColliderDesc.capsule(totalLen * 0.5 + 0.15, railRadius), railBody);
      }
    }
  }

  private buildObstacleColliders(world: RAPIER.World, obstacles: readonly ObstacleConfig[]): void {
    for (const cfg of obstacles) {
      if (cfg.type === 'spike_wall' || cfg.type === 'safe_wall') {
        const body = world.createRigidBody(
          RAPIER.RigidBodyDesc.fixed()
            .setTranslation(cfg.position.x, cfg.position.y, cfg.position.z)
            .setRotation(yawQuat(cfg.rotationY ?? 0))
        );
        world.createCollider(
          RAPIER.ColliderDesc.cuboid(cfg.size.width / 2, cfg.size.height / 2, cfg.size.depth / 2)
            .setSensor(cfg.type === 'spike_wall'),
          body
        );
      } else if (cfg.type === 'moving_gates') {
        const halfLeafDepth = cfg.depth / 4;
        const yaw = cfg.rotationY ?? 0;
        const sin = Math.sin(yaw);
        const cos = Math.cos(yaw);
        const rot = yawQuat(yaw);
        const leftBody = world.createRigidBody(
          RAPIER.RigidBodyDesc.fixed()
            .setTranslation(cfg.position.x - halfLeafDepth * sin, cfg.position.y, cfg.position.z - halfLeafDepth * cos)
            .setRotation(rot)
        );
        const rightBody = world.createRigidBody(
          RAPIER.RigidBodyDesc.fixed()
            .setTranslation(cfg.position.x + halfLeafDepth * sin, cfg.position.y, cfg.position.z + halfLeafDepth * cos)
            .setRotation(rot)
        );
        world.createCollider(RAPIER.ColliderDesc.cuboid(cfg.width / 2, cfg.height / 2, halfLeafDepth), leftBody);
        world.createCollider(RAPIER.ColliderDesc.cuboid(cfg.width / 2, cfg.height / 2, halfLeafDepth), rightBody);
        this.dynamicObstacles.push({ kind: 'moving_gates', config: cfg, bodies: [leftBody, rightBody] });
      } else if (cfg.type === 'spinner') {
        const body = world.createRigidBody(
          RAPIER.RigidBodyDesc.fixed()
            .setTranslation(cfg.position.x, cfg.position.y, cfg.position.z)
            .setRotation(yawQuat(cfg.rotationY ?? 0))
        );
        world.createCollider(
          RAPIER.ColliderDesc.cuboid(cfg.armLength / 2, cfg.height / 2, cfg.armThickness / 2),
          body
        );
        world.createCollider(
          RAPIER.ColliderDesc.cuboid(cfg.armThickness / 2, cfg.height / 2, cfg.armLength / 2),
          body
        );
        this.dynamicObstacles.push({ kind: 'spinner', config: cfg, bodies: [body] });
      } else if (cfg.type === 'pendulum') {
        const body = world.createRigidBody(
          RAPIER.RigidBodyDesc.fixed().setTranslation(cfg.position.x, cfg.position.y - cfg.length, cfg.position.z)
        );
        world.createCollider(RAPIER.ColliderDesc.ball(cfg.bobRadius), body);
        this.dynamicObstacles.push({ kind: 'pendulum', config: cfg, bodies: [body] });
      } else if (cfg.type === 'rock' || cfg.type === 'bumper') {
        const body = world.createRigidBody(
          RAPIER.RigidBodyDesc.fixed().setTranslation(cfg.position.x, cfg.position.y, cfg.position.z)
        );
        world.createCollider(RAPIER.ColliderDesc.cylinder(cfg.height / 2, cfg.radius), body);
      } else if (cfg.type === 'wall_spikes') {
        const body = world.createRigidBody(
          RAPIER.RigidBodyDesc.fixed()
            .setTranslation(cfg.position.x, cfg.position.y, cfg.position.z)
            .setRotation(yawQuat(cfg.rotationY ?? 0))
        );
        world.createCollider(
          RAPIER.ColliderDesc.cuboid(cfg.length / 2, (cfg.height ?? 1.4) / 2, (cfg.depth ?? 0.95) / 2).setSensor(true),
          body
        );
      } else if (cfg.type === 'spiked_shell_mine' || cfg.type === 'patrol_mine') {
        const body = world.createRigidBody(
          RAPIER.RigidBodyDesc.fixed().setTranslation(cfg.position.x, cfg.position.y, cfg.position.z)
        );
        world.createCollider(RAPIER.ColliderDesc.ball(cfg.radius).setSensor(true), body);
      } else if (cfg.type === 'curved_spike_log') {
        const yaw = cfg.rotationY ?? 0;
        const tubeRadius = cfg.tubeRadius ?? 0.55;
        const body = world.createRigidBody(
          RAPIER.RigidBodyDesc.fixed().setTranslation(cfg.position.x, cfg.position.y, cfg.position.z)
        );
        const sinY = Math.sin(yaw);
        const cosY = Math.cos(yaw);
        for (let i = 0; i < 7; i += 1) {
          const t = i / 6 - 0.5;
          const a = t * cfg.arcAngleRad;
          const lx = Math.sin(a) * cfg.arcRadius;
          const lz = (Math.cos(a) - 1) * cfg.arcRadius;
          const wx = lx * cosY + lz * sinY;
          const wz = -lx * sinY + lz * cosY;
          world.createCollider(
            RAPIER.ColliderDesc.ball(tubeRadius).setTranslation(wx, 0, wz).setSensor(true),
            body
          );
        }
      } else if (cfg.type === 'spinning_cross') {
        const body = world.createRigidBody(
          RAPIER.RigidBodyDesc.fixed()
            .setTranslation(cfg.position.x, cfg.position.y, cfg.position.z)
            .setRotation(yawQuat(cfg.rotationY ?? 0))
        );
        world.createCollider(RAPIER.ColliderDesc.cuboid(cfg.armLength / 2, cfg.height / 2, cfg.armThickness / 2), body);
        world.createCollider(RAPIER.ColliderDesc.cuboid(cfg.armThickness / 2, cfg.height / 2, cfg.armLength / 2), body);
      } else if (cfg.type === 'pendulum_hammer') {
        const body = world.createRigidBody(
          RAPIER.RigidBodyDesc.fixed().setTranslation(cfg.position.x, cfg.position.y - cfg.length, cfg.position.z)
        );
        world.createCollider(RAPIER.ColliderDesc.ball(cfg.hammerRadius), body);
      } else if (cfg.type === 'timed_doors') {
        const halfLeafDepth = cfg.depth / 4;
        const yaw = cfg.rotationY ?? 0;
        const sin = Math.sin(yaw);
        const cos = Math.cos(yaw);
        const rot = yawQuat(yaw);
        const leftBody = world.createRigidBody(
          RAPIER.RigidBodyDesc.fixed()
            .setTranslation(cfg.position.x - halfLeafDepth * sin, cfg.position.y, cfg.position.z - halfLeafDepth * cos)
            .setRotation(rot)
        );
        const rightBody = world.createRigidBody(
          RAPIER.RigidBodyDesc.fixed()
            .setTranslation(cfg.position.x + halfLeafDepth * sin, cfg.position.y, cfg.position.z + halfLeafDepth * cos)
            .setRotation(rot)
        );
        world.createCollider(RAPIER.ColliderDesc.cuboid(cfg.width / 2, cfg.height / 2, halfLeafDepth), leftBody);
        world.createCollider(RAPIER.ColliderDesc.cuboid(cfg.width / 2, cfg.height / 2, halfLeafDepth), rightBody);
      }
    }
  }
}
