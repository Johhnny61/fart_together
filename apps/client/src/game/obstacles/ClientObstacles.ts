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
  MovingGatesConfig,
  ObstacleConfig,
  ObstacleType,
  PendulumConfig,
  RockConfig,
  SafeWallConfig,
  SpikeWallConfig,
  SpinnerConfig,
  WaterSlideConfig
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

    const bumper = MeshBuilder.CreateBox(
      `${config.id}-bumper`,
      { width: config.size.width, height: config.size.height, depth: config.size.depth },
      scene
    );
    bumper.parent = this.root;
    bumper.material = makeMaterial(scene, `${config.id}-mat`, '#e5a95e', '#4d3012');
    shadows.addShadowCaster(bumper);

    const grassCap = MeshBuilder.CreateBox(
      `${config.id}-grass`,
      {
        width: config.size.width + 0.16,
        height: 0.36,
        depth: config.size.depth + 0.16
      },
      scene
    );
    grassCap.parent = this.root;
    grassCap.position.y = config.size.height * 0.5 + 0.14;
    grassCap.material = makeMaterial(scene, `${config.id}-grass-mat`, '#67c85c', '#184a26');
    shadows.addShadowCaster(grassCap);

    // Add stylized boulders/shrubs along long riverbanks
    if (config.size.width >= 10) {
      const count = Math.min(5, Math.floor(config.size.width / 5));
      const rockMat = makeMaterial(scene, `${config.id}-rock-mat`, '#948678', '#2b2520');
      for (let i = 0; i < count; i += 1) {
        const x = ((i + 0.5) / count - 0.5) * (config.size.width * 0.82);
        const boulder = MeshBuilder.CreateSphere(
          `${config.id}-boulder-${i}`,
          { diameter: 1.15, segments: 8 },
          scene
        );
        boulder.parent = this.root;
        boulder.position = new Vector3(x, config.size.height * 0.5 + 0.35, 0);
        boulder.scaling = new Vector3(1.1, 0.72, 0.95);
        boulder.material = rockMat;
        shadows.addShadowCaster(boulder);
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
