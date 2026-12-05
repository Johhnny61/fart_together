import {
  Color3,
  MeshBuilder,
  StandardMaterial,
  TransformNode,
  Vector3,
  type Scene,
  type ShadowGenerator
} from '@babylonjs/core';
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
import type { InterpolatedObstacleState } from '../network/StateInterpolationBuffer';

export interface ClientObstacleVisual {
  readonly id: string;
  readonly type: ObstacleType;
  readonly config: ObstacleConfig;
  readonly root: TransformNode;
  update(elapsedSeconds: number, netState?: InterpolatedObstacleState): void;
  dispose(): void;
}

function makeMaterial(
  scene: Scene,
  name: string,
  diffuseHex: string,
  emissiveHex = '#000000',
  alpha = 1
): StandardMaterial {
  const mat = new StandardMaterial(name, scene);
  mat.diffuseColor = Color3.FromHexString(diffuseHex);
  mat.emissiveColor = Color3.FromHexString(emissiveHex);
  mat.alpha = alpha;
  return mat;
}

export class SpikeWallVisual implements ClientObstacleVisual {
  readonly id: string;
  readonly type = 'spike_wall' as const;
  readonly root: TransformNode;
  private readonly spikeMat: StandardMaterial;

  constructor(
    readonly config: SpikeWallConfig,
    private readonly scene: Scene,
    shadows: ShadowGenerator
  ) {
    this.id = config.id;
    this.root = new TransformNode(`obstacle-${config.id}`, scene);
    this.root.position = new Vector3(config.position.x, config.position.y, config.position.z);
    this.root.rotation.y = config.rotationY ?? 0;

    const wall = MeshBuilder.CreateBox(
      `${config.id}-wall`,
      { width: config.size.width, height: config.size.height, depth: config.size.depth },
      scene
    );
    wall.parent = this.root;
    wall.material = makeMaterial(scene, `${config.id}-wall-mat`, '#5c1f2b', '#22050a');
    shadows.addShadowCaster(wall);

    this.spikeMat = makeMaterial(scene, `${config.id}-spike-mat`, '#ff4252', '#660812');
    const spikeCount = 3;
    for (let i = 0; i < spikeCount; i += 1) {
      const zOffset = ((i / (spikeCount - 1)) - 0.5) * (config.size.depth * 0.7);
      const spike = MeshBuilder.CreateCylinder(
        `${config.id}-spike-${i}`,
        { diameterTop: 0, diameterBottom: 0.42, height: 0.75, tessellation: 8 },
        scene
      );
      spike.parent = this.root;
      spike.position = new Vector3(config.size.width * 0.5 + 0.3, 0, zOffset);
      spike.rotation.z = -Math.PI / 2;
      spike.material = this.spikeMat;
      shadows.addShadowCaster(spike);
    }
  }

  update(elapsedSeconds: number, netState?: InterpolatedObstacleState): void {
    if (netState) {
      this.root.setEnabled(netState.active);
    }
    const pulse = 0.28 + Math.sin(elapsedSeconds * 5) * 0.14;
    this.spikeMat.emissiveColor = new Color3(pulse, 0.03, 0.06);
  }

  dispose(): void {
    this.root.dispose(false, true);
  }
}

export class SafeWallVisual implements ClientObstacleVisual {
  readonly id: string;
  readonly type = 'safe_wall' as const;
  readonly root: TransformNode;

  constructor(
    readonly config: SafeWallConfig,
    scene: Scene,
    shadows: ShadowGenerator
  ) {
    this.id = config.id;
    this.root = new TransformNode(`obstacle-${config.id}`, scene);
    this.root.position = new Vector3(config.position.x, config.position.y, config.position.z);
    this.root.rotation.y = config.rotationY ?? 0;
    this.root.rotation.z = config.pitch ?? 0;

    // Orange terracotta base
    const base = MeshBuilder.CreateBox(
      `${config.id}-base`,
      { width: config.size.width, height: config.size.height * 0.55, depth: config.size.depth },
      scene
    );
    base.parent = this.root;
    base.position.y = -config.size.height * 0.22;
    base.material = makeMaterial(scene, `${config.id}-mat`, '#e87a3d', '#5c2208');
    shadows.addShadowCaster(base);

    // Thick green tubular bumper along the top edge
    const tube = MeshBuilder.CreateCylinder(
      `${config.id}-tube`,
      { diameter: config.size.depth * 0.92, height: config.size.width, tessellation: 14 },
      scene
    );
    tube.parent = this.root;
    tube.rotation.z = Math.PI / 2;
    tube.position.y = config.size.height * 0.28;
    tube.material = makeMaterial(scene, `${config.id}-tube-mat`, '#52c44d', '#154d13');
    shadows.addShadowCaster(tube);
  }

  update(_elapsedSeconds: number, netState?: InterpolatedObstacleState): void {
    if (netState) this.root.setEnabled(netState.active);
  }

  dispose(): void {
    this.root.dispose(false, true);
  }
}

export class MovingGatesVisual implements ClientObstacleVisual {
  readonly id: string;
  readonly type = 'moving_gates' as const;
  readonly root: TransformNode;
  private readonly leftLeaf: TransformNode;
  private readonly rightLeaf: TransformNode;

  constructor(
    readonly config: MovingGatesConfig,
    scene: Scene,
    shadows: ShadowGenerator
  ) {
    this.id = config.id;
    this.root = new TransformNode(`obstacle-${config.id}`, scene);
    this.root.position = new Vector3(config.position.x, config.position.y, config.position.z);
    this.root.rotation.y = config.rotationY ?? 0;

    const leafDepth = config.depth / 2;
    const mat = makeMaterial(scene, `${config.id}-mat`, '#ffae38', '#4d2800');

    this.leftLeaf = new TransformNode(`${config.id}-left`, scene);
    this.leftLeaf.parent = this.root;
    const leftMesh = MeshBuilder.CreateBox(
      `${config.id}-left-mesh`,
      { width: config.width, height: config.height, depth: leafDepth },
      scene
    );
    leftMesh.parent = this.leftLeaf;
    leftMesh.material = mat;
    shadows.addShadowCaster(leftMesh);

    this.rightLeaf = new TransformNode(`${config.id}-right`, scene);
    this.rightLeaf.parent = this.root;
    const rightMesh = MeshBuilder.CreateBox(
      `${config.id}-right-mesh`,
      { width: config.width, height: config.height, depth: leafDepth },
      scene
    );
    rightMesh.parent = this.rightLeaf;
    rightMesh.material = mat;
    shadows.addShadowCaster(rightMesh);
  }

  update(elapsedSeconds: number, netState?: InterpolatedObstacleState): void {
    if (netState) this.root.setEnabled(netState.active);
    const openProgress =
      netState?.openProgress ??
      0.5 - 0.5 * Math.cos(((elapsedSeconds + (this.config.phaseOffset ?? 0)) / Math.max(0.5, this.config.cycleSeconds)) * Math.PI * 2);
    const halfLeafDepth = this.config.depth / 4;
    const offset = halfLeafDepth + (this.config.openGap * 0.5) * openProgress;
    this.leftLeaf.position.z = -offset;
    this.rightLeaf.position.z = offset;
  }

  dispose(): void {
    this.root.dispose(false, true);
  }
}

export class SpinnerVisual implements ClientObstacleVisual {
  readonly id: string;
  readonly type = 'spinner' as const;
  readonly root: TransformNode;

  constructor(
    readonly config: SpinnerConfig,
    scene: Scene,
    shadows: ShadowGenerator
  ) {
    this.id = config.id;
    this.root = new TransformNode(`obstacle-${config.id}`, scene);
    this.root.position = new Vector3(config.position.x, config.position.y, config.position.z);

    const armMat = makeMaterial(scene, `${config.id}-arm-mat`, '#b56e3b', '#3b1e08');
    const armA = MeshBuilder.CreateCylinder(
      `${config.id}-arm-a`,
      { diameter: config.armThickness, height: config.armLength, tessellation: 12 },
      scene
    );
    armA.parent = this.root;
    armA.rotation.z = Math.PI / 2;
    armA.material = armMat;
    shadows.addShadowCaster(armA);

    const armB = MeshBuilder.CreateCylinder(
      `${config.id}-arm-b`,
      { diameter: config.armThickness, height: config.armLength, tessellation: 12 },
      scene
    );
    armB.parent = this.root;
    armB.rotation.x = Math.PI / 2;
    armB.material = armMat;
    shadows.addShadowCaster(armB);

    const hub = MeshBuilder.CreateCylinder(
      `${config.id}-hub`,
      { diameter: config.armThickness * 1.8, height: config.height * 1.25, tessellation: 12 },
      scene
    );
    hub.parent = this.root;
    hub.material = makeMaterial(scene, `${config.id}-hub-mat`, '#ffd166', '#4a3500');
    shadows.addShadowCaster(hub);
  }

  update(elapsedSeconds: number, netState?: InterpolatedObstacleState): void {
    if (netState) {
      this.root.setEnabled(netState.active);
      this.root.rotation.y = netState.rotationY;
      return;
    }
    this.root.rotation.y = (this.config.rotationY ?? 0) + elapsedSeconds * this.config.angularSpeed;
  }

  dispose(): void {
    this.root.dispose(false, true);
  }
}

export class PendulumVisual implements ClientObstacleVisual {
  readonly id: string;
  readonly type = 'pendulum' as const;
  readonly root: TransformNode;
  private readonly armPivot: TransformNode;

  constructor(
    readonly config: PendulumConfig,
    scene: Scene,
    shadows: ShadowGenerator
  ) {
    this.id = config.id;
    this.root = new TransformNode(`obstacle-${config.id}`, scene);
    this.root.position = new Vector3(config.position.x, config.position.y, config.position.z);

    this.armPivot = new TransformNode(`${config.id}-pivot`, scene);
    this.armPivot.parent = this.root;

    const rod = MeshBuilder.CreateCylinder(
      `${config.id}-rod`,
      { diameter: 0.16, height: config.length, tessellation: 8 },
      scene
    );
    rod.parent = this.armPivot;
    rod.position = new Vector3(0, -config.length / 2, 0);
    rod.material = makeMaterial(scene, `${config.id}-rod-mat`, '#d9e2ec', '#243b53');

    const bob = MeshBuilder.CreateSphere(
      `${config.id}-bob`,
      { diameter: config.bobRadius * 2, segments: 14 },
      scene
    );
    bob.parent = this.armPivot;
    bob.position = new Vector3(0, -config.length, 0);
    bob.material = makeMaterial(scene, `${config.id}-bob-mat`, '#ff4d4d', '#5c0f0f');
    shadows.addShadowCaster(bob);
  }

  update(elapsedSeconds: number, netState?: InterpolatedObstacleState): void {
    if (netState) {
      this.root.setEnabled(netState.active);
      this.armPivot.rotation.z = netState.openProgress;
      return;
    }
    const angle =
      this.config.maxAngleRad *
      Math.sin(elapsedSeconds * this.config.frequencyHz * Math.PI * 2 + (this.config.phaseOffset ?? 0));
    this.armPivot.rotation.z = angle;
  }

  dispose(): void {
    this.root.dispose(false, true);
  }
}

export class BoosterVisual implements ClientObstacleVisual {
  readonly id: string;
  readonly type = 'booster' as const;
  readonly root: TransformNode;
  private readonly padMat: StandardMaterial;

  constructor(
    readonly config: BoosterConfig,
    scene: Scene
  ) {
    this.id = config.id;
    this.root = new TransformNode(`obstacle-${config.id}`, scene);
    this.root.position = new Vector3(config.position.x, config.position.y, config.position.z);
    this.root.rotation.y = config.rotationY ?? 0;

    const pad = MeshBuilder.CreateBox(
      `${config.id}-pad`,
      { width: config.size.width, height: config.size.height, depth: config.size.depth },
      scene
    );
    pad.parent = this.root;
    this.padMat = makeMaterial(scene, `${config.id}-pad-mat`, '#22f2a0', '#0a6e47', 0.72);
    pad.material = this.padMat;

    const arrowMat = makeMaterial(scene, `${config.id}-arrow-mat`, '#ffffff', '#6bffc8');
    for (const xOffset of [-0.5, 0.35]) {
      const arrow = MeshBuilder.CreateCylinder(
        `${config.id}-arrow-${xOffset}`,
        { diameterTop: 0, diameterBottom: 0.75, height: 0.75, tessellation: 4 },
        scene
      );
      arrow.parent = this.root;
      arrow.position = new Vector3(xOffset, config.size.height * 0.5 + 0.08, 0);
      arrow.rotation.z = -Math.PI / 2;
      arrow.scaling = new Vector3(0.25, 1, 1);
      arrow.material = arrowMat;
    }
  }

  update(elapsedSeconds: number, netState?: InterpolatedObstacleState): void {
    if (netState) this.root.setEnabled(netState.active);
    const glow = 0.35 + Math.sin(elapsedSeconds * 7) * 0.2;
    this.padMat.emissiveColor = new Color3(0.05, glow, glow * 0.65);
  }

  dispose(): void {
    this.root.dispose(false, true);
  }
}

export class WaterSlideVisual implements ClientObstacleVisual {
  readonly id: string;
  readonly type = 'water_slide' as const;
  readonly root: TransformNode;

  constructor(
    readonly config: WaterSlideConfig,
    scene: Scene
  ) {
    this.id = config.id;
    this.root = new TransformNode(`obstacle-${config.id}`, scene);
    this.root.position = new Vector3(config.position.x, config.position.y, config.position.z);
    this.root.rotation.y = config.rotationY ?? 0;

    const chute = MeshBuilder.CreateBox(
      `${config.id}-chute`,
      { width: config.length, height: 0.16, depth: config.width },
      scene
    );
    chute.parent = this.root;
    chute.material = makeMaterial(scene, `${config.id}-chute-mat`, '#38d9f5', '#0a485e', 0.55);

    const railMat = makeMaterial(scene, `${config.id}-rail-mat`, '#ffe066', '#5e4900');
    const railHeight = config.bankHeight ?? 1.0;
    for (const sign of [-1, 1]) {
      const rail = MeshBuilder.CreateBox(
        `${config.id}-rail-${sign}`,
        { width: config.length, height: railHeight, depth: 0.25 },
        scene
      );
      rail.parent = this.root;
      rail.position = new Vector3(0, railHeight * 0.5, sign * (config.width * 0.5 + 0.125));
      rail.material = railMat;
    }
  }

  update(_elapsedSeconds: number, netState?: InterpolatedObstacleState): void {
    if (netState) this.root.setEnabled(netState.active);
  }

  dispose(): void {
    this.root.dispose(false, true);
  }
}

export class RockVisual implements ClientObstacleVisual {
  readonly id: string;
  readonly type = 'rock' as const;
  readonly root: TransformNode;

  constructor(
    readonly config: RockConfig,
    scene: Scene,
    shadows: ShadowGenerator
  ) {
    this.id = config.id;
    this.root = new TransformNode(`obstacle-${config.id}`, scene);
    this.root.position = new Vector3(config.position.x, config.position.y, config.position.z);

    const rock = MeshBuilder.CreateCylinder(
      `${config.id}-rock`,
      {
        diameterTop: config.radius * 1.5,
        diameterBottom: config.radius * 2,
        height: config.height,
        tessellation: 10
      },
      scene
    );
    rock.parent = this.root;
    rock.material = makeMaterial(scene, `${config.id}-rock-mat`, '#8d7b68', '#2a241e');
    shadows.addShadowCaster(rock);
  }

  update(_elapsedSeconds: number, netState?: InterpolatedObstacleState): void {
    if (netState) this.root.setEnabled(netState.active);
  }

  dispose(): void {
    this.root.dispose(false, true);
  }
}

export class CurrentZoneVisual implements ClientObstacleVisual {
  readonly id: string;
  readonly type = 'current_zone' as const;
  readonly root: TransformNode;
  private readonly arrows: TransformNode[] = [];

  constructor(
    readonly config: CurrentZoneConfig,
    scene: Scene
  ) {
    this.id = config.id;
    this.root = new TransformNode(`obstacle-${config.id}`, scene);
    this.root.position = new Vector3(config.position.x, config.position.y, config.position.z);
    const angle = Math.atan2(config.direction.z, config.direction.x);
    this.root.rotation.y = -angle;

    const strip = MeshBuilder.CreateBox(
      `${config.id}-strip`,
      { width: config.size.width, height: 0.08, depth: config.size.depth },
      scene
    );
    strip.parent = this.root;
    strip.material = makeMaterial(scene, `${config.id}-strip-mat`, '#48e5ff', '#0f7fa8', 0.42);

    const arrowMat = makeMaterial(scene, `${config.id}-arrow-mat`, '#ffffff', '#94f7ff', 0.9);
    for (let i = 0; i < 3; i += 1) {
      const holder = new TransformNode(`${config.id}-arrow-holder-${i}`, scene);
      holder.parent = this.root;
      const chevron = MeshBuilder.CreateCylinder(
        `${config.id}-chevron-${i}`,
        { diameterTop: 0, diameterBottom: 1.0, height: 0.9, tessellation: 4 },
        scene
      );
      chevron.parent = holder;
      chevron.rotation.z = -Math.PI / 2;
      chevron.scaling = new Vector3(0.18, 1, 1);
      chevron.position.y = 0.09;
      chevron.material = arrowMat;
      this.arrows.push(holder);
    }
  }

  update(elapsedSeconds: number, netState?: InterpolatedObstacleState): void {
    if (netState) this.root.setEnabled(netState.active);
    const span = this.config.size.width * 0.85;
    this.arrows.forEach((arrow, i) => {
      const phase = (elapsedSeconds * 0.85 + i / this.arrows.length) % 1;
      arrow.position.x = (phase - 0.5) * span;
    });
  }

  dispose(): void {
    this.root.dispose(false, true);
  }
}

export class BumperVisual implements ClientObstacleVisual {
  readonly id: string;
  readonly type = 'bumper' as const;
  readonly root: TransformNode;
  private readonly cap: TransformNode;

  constructor(
    readonly config: BumperConfig,
    scene: Scene,
    shadows: ShadowGenerator
  ) {
    this.id = config.id;
    this.root = new TransformNode(`obstacle-${config.id}`, scene);
    this.root.position = new Vector3(config.position.x, config.position.y, config.position.z);

    this.cap = new TransformNode(`${config.id}-cap`, scene);
    this.cap.parent = this.root;

    const stem = MeshBuilder.CreateCylinder(
      `${config.id}-stem`,
      { diameter: config.radius * 1.1, height: config.height * 0.7, tessellation: 16 },
      scene
    );
    stem.parent = this.cap;
    stem.material = makeMaterial(scene, `${config.id}-stem-mat`, '#fff1d0', '#4a3f28');
    shadows.addShadowCaster(stem);

    const dome = MeshBuilder.CreateSphere(
      `${config.id}-dome`,
      { diameter: config.radius * 2.1, segments: 18 },
      scene
    );
    dome.parent = this.cap;
    dome.position.y = config.height * 0.35;
    dome.scaling = new Vector3(1, 0.55, 1);
    dome.material = makeMaterial(scene, `${config.id}-dome-mat`, '#ff5ca8', '#780f45');
    shadows.addShadowCaster(dome);
  }

  update(elapsedSeconds: number, netState?: InterpolatedObstacleState): void {
    if (netState) this.root.setEnabled(netState.active);
    const bounce = netState?.openProgress ?? 0;
    const scaleXZ = 1 + bounce * 0.25 + Math.sin(elapsedSeconds * 4) * 0.03;
    const scaleY = 1 - bounce * 0.2;
    this.cap.scaling.set(scaleXZ, scaleY, scaleXZ);
  }

  dispose(): void {
    this.root.dispose(false, true);
  }
}

export class WhirlpoolVisual implements ClientObstacleVisual {
  readonly id: string;
  readonly type = 'whirlpool' as const;
  readonly root: TransformNode;

  constructor(
    readonly config: WhirlpoolConfig,
    scene: Scene
  ) {
    this.id = config.id;
    this.root = new TransformNode(`obstacle-${config.id}`, scene);
    this.root.position = new Vector3(config.position.x, config.position.y, config.position.z);

    const ringMat = makeMaterial(scene, `${config.id}-ring-mat`, '#b5f3ff', '#1b6d96', 0.62);
    for (let i = 0; i < 3; i += 1) {
      const r = config.radius * (0.35 + i * 0.28);
      const ring = MeshBuilder.CreateTorus(
        `${config.id}-vortex-${i}`,
        { diameter: r * 2, thickness: 0.14, tessellation: 24 },
        scene
      );
      ring.parent = this.root;
      ring.position.y = 0.05;
      ring.scaling = new Vector3(1, 1, 0.85);
      ring.rotation.y = i * 0.7;
      ring.material = ringMat;
    }
  }

  update(elapsedSeconds: number, netState?: InterpolatedObstacleState): void {
    if (netState) {
      this.root.setEnabled(netState.active);
      this.root.rotation.y = netState.rotationY;
      return;
    }
    this.root.rotation.y = elapsedSeconds * 2.2;
  }

  dispose(): void {
    this.root.dispose(false, true);
  }
}

export class WallSpikesVisual implements ClientObstacleVisual {
  readonly id: string;
  readonly type = 'wall_spikes' as const;
  readonly root: TransformNode;

  constructor(
    readonly config: WallSpikesConfig,
    scene: Scene,
    shadows: ShadowGenerator
  ) {
    this.id = config.id;
    this.root = new TransformNode(`obstacle-${config.id}`, scene);
    this.root.position = new Vector3(config.position.x, config.position.y, config.position.z);
    this.root.rotation.y = config.rotationY ?? 0;

    const height = config.height ?? 1.4;
    const depth = config.depth ?? 0.95;
    const beamMat = makeMaterial(scene, `${config.id}-beam-mat`, '#9333ea', '#3b0764');
    const spikeMat = makeMaterial(scene, `${config.id}-spike-mat`, '#f8fafc', '#94a3b8');

    const beam = MeshBuilder.CreateBox(
      `${config.id}-beam`,
      { width: config.length, height: height * 0.72, depth },
      scene
    );
    beam.parent = this.root;
    beam.material = beamMat;
    shadows.addShadowCaster(beam);

    const spikeCount = Math.max(3, Math.floor(config.length / 1.3));
    for (let i = 0; i < spikeCount; i += 1) {
      const x = -config.length * 0.45 + (i / Math.max(1, spikeCount - 1)) * config.length * 0.9;
      for (const side of [-1, 1]) {
        const spike = MeshBuilder.CreateCylinder(
          `${config.id}-spike-${i}-${side}`,
          { diameterTop: 0, diameterBottom: 0.38, height: 0.65, tessellation: 8 },
          scene
        );
        spike.parent = this.root;
        spike.position = new Vector3(x, 0.05, side * (depth * 0.5 + 0.25));
        spike.rotation.x = side > 0 ? Math.PI / 2 : -Math.PI / 2;
        spike.material = spikeMat;
      }
    }
  }

  update(_elapsedSeconds: number, netState?: InterpolatedObstacleState): void {
    if (netState) this.root.setEnabled(netState.active);
  }

  dispose(): void {
    this.root.dispose(false, true);
  }
}

export class SpikedShellMineVisual implements ClientObstacleVisual {
  readonly id: string;
  readonly type = 'spiked_shell_mine' as const;
  readonly root: TransformNode;

  constructor(
    readonly config: SpikedShellMineConfig,
    scene: Scene,
    shadows: ShadowGenerator
  ) {
    this.id = config.id;
    this.root = new TransformNode(`obstacle-${config.id}`, scene);
    this.root.position = new Vector3(config.position.x, config.position.y, config.position.z);

    const redMat = makeMaterial(scene, `${config.id}-shell-mat`, '#d63333', '#5c0f0f');
    const greenMat = makeMaterial(scene, `${config.id}-rim-mat`, '#2f9e44', '#14532d');
    const spikeMat = makeMaterial(scene, `${config.id}-spike-mat`, '#f8fafc', '#94a3b8');

    const dome = MeshBuilder.CreateSphere(
      `${config.id}-dome`,
      { diameter: config.radius * 1.9, segments: 14, slice: 0.52 },
      scene
    );
    dome.parent = this.root;
    dome.position.y = -0.15;
    dome.material = redMat;
    shadows.addShadowCaster(dome);

    const rim = MeshBuilder.CreateTorus(
      `${config.id}-rim`,
      { diameter: config.radius * 1.95, thickness: 0.28, tessellation: 20 },
      scene
    );
    rim.parent = this.root;
    rim.position.y = -0.1;
    rim.material = greenMat;

    const topSpike = MeshBuilder.CreateCylinder(
      `${config.id}-top-spike`,
      { diameterTop: 0, diameterBottom: 0.42, height: 0.65, tessellation: 8 },
      scene
    );
    topSpike.parent = this.root;
    topSpike.position.y = config.radius * 0.92;
    topSpike.material = spikeMat;

    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2;
      const spike = MeshBuilder.CreateCylinder(
        `${config.id}-ring-spike-${i}`,
        { diameterTop: 0, diameterBottom: 0.36, height: 0.58, tessellation: 8 },
        scene
      );
      spike.parent = this.root;
      spike.position = new Vector3(Math.cos(a) * config.radius * 0.85, 0.25, Math.sin(a) * config.radius * 0.85);
      spike.rotation.z = -Math.cos(a) * 0.95;
      spike.rotation.x = Math.sin(a) * 0.95;
      spike.material = spikeMat;
    }
  }

  update(elapsedSeconds: number, netState?: InterpolatedObstacleState): void {
    if (netState) {
      this.root.setEnabled(netState.active);
      this.root.position.set(netState.position.x, netState.position.y, netState.position.z);
      return;
    }
    const amp = this.config.driftAmplitude ?? 0;
    const speed = this.config.driftSpeed ?? 1.2;
    const axis = this.config.driftAxis ?? { x: 0, z: 1 };
    const axisLen = Math.hypot(axis.x, axis.z) || 1;
    const offset = amp > 0 ? Math.sin(elapsedSeconds * speed + (this.config.phaseOffset ?? 0)) * amp : 0;
    this.root.position.set(
      this.config.position.x + (axis.x / axisLen) * offset,
      this.config.position.y,
      this.config.position.z + (axis.z / axisLen) * offset
    );
  }

  dispose(): void {
    this.root.dispose(false, true);
  }
}

export class SpinningCrossVisual implements ClientObstacleVisual {
  readonly id: string;
  readonly type = 'spinning_cross' as const;
  readonly root: TransformNode;

  constructor(
    readonly config: SpinningCrossConfig,
    scene: Scene,
    shadows: ShadowGenerator
  ) {
    this.id = config.id;
    this.root = new TransformNode(`obstacle-${config.id}`, scene);
    this.root.position = new Vector3(config.position.x, config.position.y, config.position.z);

    const armMat = makeMaterial(scene, `${config.id}-arm-mat`, '#ec4899', '#831843');
    const spikeMat = makeMaterial(scene, `${config.id}-spike-mat`, '#f8fafc', '#94a3b8');
    const hubMat = makeMaterial(scene, `${config.id}-hub-mat`, '#facc15', '#713f12');

    const armA = MeshBuilder.CreateBox(
      `${config.id}-arm-a`,
      { width: config.armLength, height: config.height * 0.7, depth: config.armThickness },
      scene
    );
    armA.parent = this.root;
    armA.material = armMat;
    shadows.addShadowCaster(armA);

    const armB = MeshBuilder.CreateBox(
      `${config.id}-arm-b`,
      { width: config.armThickness, height: config.height * 0.7, depth: config.armLength },
      scene
    );
    armB.parent = this.root;
    armB.material = armMat;
    shadows.addShadowCaster(armB);

    const hub = MeshBuilder.CreateCylinder(
      `${config.id}-hub`,
      { diameter: config.armThickness * 1.9, height: config.height * 1.15, tessellation: 12 },
      scene
    );
    hub.parent = this.root;
    hub.material = hubMat;
    shadows.addShadowCaster(hub);

    const halfArm = config.armLength * 0.45;
    for (const r of [-halfArm, -halfArm * 0.55, halfArm * 0.55, halfArm]) {
      const spikeX = MeshBuilder.CreateCylinder(
        `${config.id}-spikex-${r}`,
        { diameterTop: 0, diameterBottom: 0.34, height: 0.55, tessellation: 8 },
        scene
      );
      spikeX.parent = this.root;
      spikeX.position = new Vector3(r, config.height * 0.35 + 0.2, 0);
      spikeX.material = spikeMat;

      const spikeZ = MeshBuilder.CreateCylinder(
        `${config.id}-spikez-${r}`,
        { diameterTop: 0, diameterBottom: 0.34, height: 0.55, tessellation: 8 },
        scene
      );
      spikeZ.parent = this.root;
      spikeZ.position = new Vector3(0, config.height * 0.35 + 0.2, r);
      spikeZ.material = spikeMat;
    }
  }

  update(elapsedSeconds: number, netState?: InterpolatedObstacleState): void {
    if (netState) {
      this.root.setEnabled(netState.active);
      this.root.rotation.y = netState.rotationY;
      return;
    }
    this.root.rotation.y = (this.config.rotationY ?? 0) + elapsedSeconds * this.config.angularSpeed;
  }

  dispose(): void {
    this.root.dispose(false, true);
  }
}

export class PendulumHammerVisual implements ClientObstacleVisual {
  readonly id: string;
  readonly type = 'pendulum_hammer' as const;
  readonly root: TransformNode;
  private readonly armPivot: TransformNode;

  constructor(
    readonly config: PendulumHammerConfig,
    scene: Scene,
    shadows: ShadowGenerator
  ) {
    this.id = config.id;
    this.root = new TransformNode(`obstacle-${config.id}`, scene);
    this.root.position = new Vector3(config.position.x, config.position.y, config.position.z);
    this.root.rotation.y = config.rotationY ?? 0;

    const frameMat = makeMaterial(scene, `${config.id}-frame-mat`, '#d97706', '#78350f');
    const jointMat = makeMaterial(scene, `${config.id}-joint-mat`, '#22c55e', '#14532d');
    const headMat = makeMaterial(scene, `${config.id}-head-mat`, '#c026d3', '#4a044e');
    const spikeMat = makeMaterial(scene, `${config.id}-spike-mat`, '#f8fafc', '#94a3b8');

    const crossBar = MeshBuilder.CreateCylinder(
      `${config.id}-bar`,
      { diameter: 0.45, height: config.length * 1.9, tessellation: 10 },
      scene
    );
    crossBar.parent = this.root;
    crossBar.rotation.z = Math.PI / 2;
    crossBar.material = frameMat;

    for (const sign of [-1, 1]) {
      const joint = MeshBuilder.CreateSphere(
        `${config.id}-joint-${sign}`,
        { diameter: 0.85, segments: 10 },
        scene
      );
      joint.parent = this.root;
      joint.position.x = sign * config.length * 0.92;
      joint.material = jointMat;
    }

    this.armPivot = new TransformNode(`${config.id}-pivot`, scene);
    this.armPivot.parent = this.root;

    const rod = MeshBuilder.CreateCylinder(
      `${config.id}-rod`,
      { diameter: 0.24, height: config.length, tessellation: 8 },
      scene
    );
    rod.parent = this.armPivot;
    rod.position = new Vector3(0, -config.length / 2, 0);
    rod.material = frameMat;

    const hammer = MeshBuilder.CreateCylinder(
      `${config.id}-hammer`,
      {
        diameter: config.hammerRadius * 2,
        height: config.hammerLength ?? config.hammerRadius * 2.4,
        tessellation: 14
      },
      scene
    );
    hammer.parent = this.armPivot;
    hammer.position = new Vector3(0, -config.length, 0);
    hammer.rotation.x = Math.PI / 2;
    hammer.material = headMat;
    shadows.addShadowCaster(hammer);

    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2;
      const spike = MeshBuilder.CreateCylinder(
        `${config.id}-spike-${i}`,
        { diameterTop: 0, diameterBottom: 0.34, height: 0.55, tessellation: 8 },
        scene
      );
      spike.parent = hammer;
      spike.position = new Vector3(Math.cos(a) * config.hammerRadius, 0, Math.sin(a) * config.hammerRadius);
      spike.rotation.z = -Math.cos(a) * (Math.PI / 2);
      spike.rotation.x = Math.sin(a) * (Math.PI / 2);
      spike.material = spikeMat;
    }
  }

  update(elapsedSeconds: number, netState?: InterpolatedObstacleState): void {
    if (netState) {
      this.root.setEnabled(netState.active);
      this.armPivot.rotation.z = netState.openProgress;
      return;
    }
    const angle =
      this.config.maxAngleRad *
      Math.sin(elapsedSeconds * this.config.frequencyHz * Math.PI * 2 + (this.config.phaseOffset ?? 0));
    this.armPivot.rotation.z = angle;
  }

  dispose(): void {
    this.root.dispose(false, true);
  }
}

export class TimedDoorsVisual implements ClientObstacleVisual {
  readonly id: string;
  readonly type = 'timed_doors' as const;
  readonly root: TransformNode;
  private readonly leftLeaf: TransformNode;
  private readonly rightLeaf: TransformNode;

  constructor(
    readonly config: TimedDoorsConfig,
    scene: Scene,
    shadows: ShadowGenerator
  ) {
    this.id = config.id;
    this.root = new TransformNode(`obstacle-${config.id}`, scene);
    this.root.position = new Vector3(config.position.x, config.position.y, config.position.z);
    this.root.rotation.y = config.rotationY ?? 0;

    const leafDepth = config.depth / 2;
    const woodMat = makeMaterial(scene, `${config.id}-wood-mat`, '#9a5328', '#451a03');
    const ironMat = makeMaterial(scene, `${config.id}-iron-mat`, '#334155', '#0f172a');

    this.leftLeaf = new TransformNode(`${config.id}-left`, scene);
    this.leftLeaf.parent = this.root;
    const leftMesh = MeshBuilder.CreateBox(
      `${config.id}-left-mesh`,
      { width: config.width, height: config.height, depth: leafDepth },
      scene
    );
    leftMesh.parent = this.leftLeaf;
    leftMesh.material = woodMat;
    shadows.addShadowCaster(leftMesh);

    const leftBand = MeshBuilder.CreateBox(
      `${config.id}-left-band`,
      { width: config.width + 0.08, height: 0.25, depth: leafDepth * 0.9 },
      scene
    );
    leftBand.parent = this.leftLeaf;
    leftBand.material = ironMat;

    this.rightLeaf = new TransformNode(`${config.id}-right`, scene);
    this.rightLeaf.parent = this.root;
    const rightMesh = MeshBuilder.CreateBox(
      `${config.id}-right-mesh`,
      { width: config.width, height: config.height, depth: leafDepth },
      scene
    );
    rightMesh.parent = this.rightLeaf;
    rightMesh.material = woodMat;
    shadows.addShadowCaster(rightMesh);

    const rightBand = MeshBuilder.CreateBox(
      `${config.id}-right-band`,
      { width: config.width + 0.08, height: 0.25, depth: leafDepth * 0.9 },
      scene
    );
    rightBand.parent = this.rightLeaf;
    rightBand.material = ironMat;
  }

  update(_elapsedSeconds: number, netState?: InterpolatedObstacleState): void {
    if (netState) this.root.setEnabled(netState.active);
    const openProgress = netState?.openProgress ?? 0;
    const halfLeafDepth = this.config.depth / 4;
    const offset = halfLeafDepth + (this.config.openGap * 0.5) * openProgress;
    this.leftLeaf.position.z = -offset;
    this.rightLeaf.position.z = offset;
  }

  dispose(): void {
    this.root.dispose(false, true);
  }
}

export class WhirlpoolButtonArenaVisual implements ClientObstacleVisual {
  readonly id: string;
  readonly type = 'whirlpool_button_arena' as const;
  readonly root: TransformNode;
  private readonly ringNodes: TransformNode[] = [];
  private readonly buttonMesh;
  private readonly redMat: StandardMaterial;
  private readonly greenMat: StandardMaterial;

  constructor(
    readonly config: WhirlpoolButtonArenaConfig,
    scene: Scene
  ) {
    this.id = config.id;
    this.root = new TransformNode(`obstacle-${config.id}`, scene);
    this.root.position = new Vector3(config.position.x, config.position.y, config.position.z);

    const ringMat = makeMaterial(scene, `${config.id}-ring-mat`, '#7dd3fc', '#0284c7');
    ringMat.alpha = 0.72;
    for (let i = 0; i < 3; i += 1) {
      const ring = MeshBuilder.CreateTorus(
        `${config.id}-ring-${i}`,
        { diameter: config.radius * (0.65 + i * 0.42), thickness: 0.32, tessellation: 24 },
        scene
      );
      ring.parent = this.root;
      ring.position.y = 0.06;
      ring.material = ringMat;
      this.ringNodes.push(ring);
    }

    const baseMat = makeMaterial(scene, `${config.id}-pedestal-mat`, '#facc15', '#854d0e');
    const pedestal = MeshBuilder.CreateCylinder(
      `${config.id}-pedestal`,
      { diameter: (config.buttonRadius ?? 1.8) * 1.9, height: 0.45, tessellation: 18 },
      scene
    );
    pedestal.parent = this.root;
    pedestal.position.y = 0.22;
    pedestal.material = baseMat;

    this.redMat = makeMaterial(scene, `${config.id}-btn-red`, '#ef4444', '#7f1d1d');
    this.redMat.emissiveColor = new Color3(0.45, 0.06, 0.06);
    this.greenMat = makeMaterial(scene, `${config.id}-btn-green`, '#22c55e', '#14532d');
    this.greenMat.emissiveColor = new Color3(0.06, 0.42, 0.12);

    this.buttonMesh = MeshBuilder.CreateCylinder(
      `${config.id}-btn`,
      { diameter: (config.buttonRadius ?? 1.8) * 1.3, height: 0.35, tessellation: 16 },
      scene
    );
    this.buttonMesh.parent = this.root;
    this.buttonMesh.position.y = 0.55;
    this.buttonMesh.material = this.redMat;
  }

  update(elapsedSeconds: number, netState?: InterpolatedObstacleState): void {
    if (netState) this.root.setEnabled(netState.active);
    const dir = this.config.spinForce >= 0 ? 1 : -1;
    this.ringNodes.forEach((ring, idx) => {
      ring.rotation.y = elapsedSeconds * (1.2 + idx * 0.45) * dir;
    });
    const pressed = (netState?.openProgress ?? 0) > 0.5;
    this.buttonMesh.material = pressed ? this.greenMat : this.redMat;
    this.buttonMesh.position.y = pressed ? 0.38 : 0.55;
  }

  dispose(): void {
    this.root.dispose(false, true);
  }
}

export class PatrolMineVisual implements ClientObstacleVisual {
  readonly id: string;
  readonly type = 'patrol_mine' as const;
  readonly root: TransformNode;

  constructor(
    readonly config: PatrolMineConfig,
    scene: Scene,
    shadows: ShadowGenerator
  ) {
    this.id = config.id;
    this.root = new TransformNode(`obstacle-${config.id}`, scene);
    this.root.position = new Vector3(config.position.x, config.position.y, config.position.z);

    const redMat = makeMaterial(scene, `${config.id}-shell-mat`, '#d63333', '#5c0f0f');
    const greenMat = makeMaterial(scene, `${config.id}-rim-mat`, '#2f9e44', '#14532d');
    const spikeMat = makeMaterial(scene, `${config.id}-spike-mat`, '#f8fafc', '#94a3b8');

    const dome = MeshBuilder.CreateSphere(
      `${config.id}-dome`,
      { diameter: config.radius * 1.9, segments: 14, slice: 0.52 },
      scene
    );
    dome.parent = this.root;
    dome.position.y = -0.15;
    dome.material = redMat;
    shadows.addShadowCaster(dome);

    const rim = MeshBuilder.CreateTorus(
      `${config.id}-rim`,
      { diameter: config.radius * 1.95, thickness: 0.28, tessellation: 20 },
      scene
    );
    rim.parent = this.root;
    rim.position.y = -0.1;
    rim.material = greenMat;

    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2;
      const spike = MeshBuilder.CreateCylinder(
        `${config.id}-spike-${i}`,
        { diameterTop: 0, diameterBottom: 0.36, height: 0.58, tessellation: 8 },
        scene
      );
      spike.parent = this.root;
      spike.position = new Vector3(Math.cos(a) * config.radius * 0.85, 0.25, Math.sin(a) * config.radius * 0.85);
      spike.rotation.z = -Math.cos(a) * 0.95;
      spike.rotation.x = Math.sin(a) * 0.95;
      spike.material = spikeMat;
    }
  }

  update(elapsedSeconds: number, netState?: InterpolatedObstacleState): void {
    if (netState) {
      this.root.setEnabled(netState.active);
      this.root.position.set(netState.position.x, netState.position.y, netState.position.z);
      return;
    }
    const amp = this.config.driftAmplitude ?? 3.5;
    const speed = this.config.driftSpeed ?? 1.6;
    const axis = this.config.driftAxis ?? { x: 0, z: 1 };
    const axisLen = Math.hypot(axis.x, axis.z) || 1;
    const offset = Math.sin(elapsedSeconds * speed + (this.config.phaseOffset ?? 0)) * amp;
    this.root.position.set(
      this.config.position.x + (axis.x / axisLen) * offset,
      this.config.position.y,
      this.config.position.z + (axis.z / axisLen) * offset
    );
  }

  dispose(): void {
    this.root.dispose(false, true);
  }
}

export class CurvedSpikeLogVisual implements ClientObstacleVisual {
  readonly id: string;
  readonly type = 'curved_spike_log' as const;
  readonly root: TransformNode;

  constructor(
    readonly config: CurvedSpikeLogConfig,
    scene: Scene,
    shadows: ShadowGenerator
  ) {
    this.id = config.id;
    this.root = new TransformNode(`obstacle-${config.id}`, scene);
    this.root.position = new Vector3(config.position.x, config.position.y, config.position.z);
    this.root.rotation.y = config.rotationY ?? 0;

    const tubeRadius = config.tubeRadius ?? 0.55;
    const pinkMat = makeMaterial(scene, `${config.id}-pink-mat`, '#ec4899', '#831843');
    const spikeMat = makeMaterial(scene, `${config.id}-spike-mat`, '#f8fafc', '#94a3b8');

    const path: Vector3[] = [];
    const steps = 11;
    for (let i = 0; i < steps; i += 1) {
      const t = i / (steps - 1) - 0.5;
      const a = t * config.arcAngleRad;
      path.push(new Vector3(Math.sin(a) * config.arcRadius, 0, (Math.cos(a) - 1) * config.arcRadius));
    }
    const log = MeshBuilder.CreateTube(
      `${config.id}-tube`,
      { path, radius: tubeRadius, tessellation: 10 },
      scene
    );
    log.parent = this.root;
    log.material = pinkMat;
    shadows.addShadowCaster(log);

    for (let i = 1; i < steps - 1; i += 1) {
      const pt = path[i]!;
      const spike = MeshBuilder.CreateCylinder(
        `${config.id}-spike-${i}`,
        { diameterTop: 0, diameterBottom: 0.34, height: 0.6, tessellation: 8 },
        scene
      );
      spike.parent = this.root;
      spike.position = new Vector3(pt.x, tubeRadius * 0.85, pt.z);
      spike.material = spikeMat;
    }
  }

  update(_elapsedSeconds: number, netState?: InterpolatedObstacleState): void {
    if (netState) this.root.setEnabled(netState.active);
  }

  dispose(): void {
    this.root.dispose(false, true);
  }
}

export function createClientObstacleVisual(
  config: ObstacleConfig,
  scene: Scene,
  shadows: ShadowGenerator
): ClientObstacleVisual {
  switch (config.type) {
    case 'spike_wall':
      return new SpikeWallVisual(config, scene, shadows);
    case 'safe_wall':
      return new SafeWallVisual(config, scene, shadows);
    case 'moving_gates':
      return new MovingGatesVisual(config, scene, shadows);
    case 'spinner':
      return new SpinnerVisual(config, scene, shadows);
    case 'pendulum':
      return new PendulumVisual(config, scene, shadows);
    case 'booster':
      return new BoosterVisual(config, scene);
    case 'water_slide':
      return new WaterSlideVisual(config, scene);
    case 'rock':
      return new RockVisual(config, scene, shadows);
    case 'current_zone':
      return new CurrentZoneVisual(config, scene);
    case 'bumper':
      return new BumperVisual(config, scene, shadows);
    case 'whirlpool':
      return new WhirlpoolVisual(config, scene);
    case 'wall_spikes':
      return new WallSpikesVisual(config, scene, shadows);
    case 'spiked_shell_mine':
      return new SpikedShellMineVisual(config, scene, shadows);
    case 'spinning_cross':
      return new SpinningCrossVisual(config, scene, shadows);
    case 'pendulum_hammer':
      return new PendulumHammerVisual(config, scene, shadows);
    case 'timed_doors':
      return new TimedDoorsVisual(config, scene, shadows);
    case 'whirlpool_button_arena':
      return new WhirlpoolButtonArenaVisual(config, scene);
    case 'patrol_mine':
      return new PatrolMineVisual(config, scene, shadows);
    case 'curved_spike_log':
      return new CurvedSpikeLogVisual(config, scene, shadows);
  }
}

export class ObstacleManager {
  private readonly visuals = new Map<string, ClientObstacleVisual>();

  constructor(
    configs: readonly ObstacleConfig[],
    scene: Scene,
    shadows: ShadowGenerator
  ) {
    for (const config of configs) {
      this.visuals.set(config.id, createClientObstacleVisual(config, scene, shadows));
    }
  }

  update(elapsedSeconds: number, networkObstacles?: Map<string, InterpolatedObstacleState>): void {
    for (const [id, visual] of this.visuals) {
      visual.update(elapsedSeconds, networkObstacles?.get(id));
    }
  }

  get count(): number {
    return this.visuals.size;
  }

  dispose(): void {
    for (const visual of this.visuals.values()) {
      visual.dispose();
    }
    this.visuals.clear();
  }
}
