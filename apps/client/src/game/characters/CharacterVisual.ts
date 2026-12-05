import {
  Color3,
  DynamicTexture,
  Mesh,
  MeshBuilder,
  Scene,
  ShadowGenerator,
  StandardMaterial,
  TransformNode,
  Vector3
} from '@babylonjs/core';
import { CHARACTER_PALETTE, type CharacterConfig } from './CharacterConfig';
import {
  calculateCharacterPosition,
  calculateGasSpawnPosition,
  calculateLookAtYaw,
  calculateOutwardDirection,
  dampAngle
} from './CharacterPlacement';
import { DEFAULT_HIPPO_GLTF_OPTIONS } from './HippoGltfProvider';

export interface CharacterModelProvider {
  create(scene: Scene, config: CharacterConfig): Promise<CharacterModelInstance>;
}

export interface CharacterModelInstance {
  root: TransformNode;
  dispose(): void;
  setMotion?(motion: CharacterMotion): void;
}

export type CharacterMotion = 'idle' | 'run' | 'gas';

const TAIL_GAS_OFFSET = 0.45;
const COSMETIC_BANK_RADIANS = 0.2; // ~11.5 deg cosmetic roll while strafing

/**
 * Procedural stand-in for a Blender GLB. A future CharacterModelProvider can
 * replace this root while preserving the manager's placement contract.
 */
export class CharacterVisual {
  readonly root: TransformNode;
  readonly playerAnchor: TransformNode;
  readonly hippoModelPivot: TransformNode;
  private gasActive = false;
  private gasTime = 0;
  private animationTime = 0;
  private readonly gasPuffs: Mesh[] = [];
  private readonly placeholderRoot: TransformNode;
  private model?: CharacterModelInstance;
  private moving = false;
  private dead = false;
  private deathTime = 0;
  private strafeDirection = 0;
  private currentBank = 0;
  private currentOrbitAngle = 0;
  private targetOrbitAngle = 0;
  private orbitRadius = 1.68;
  private orbitHeight = 0.17;
  private hasOrbitState = false;
  private disposed = false;

  constructor(
    private readonly scene: Scene,
    shadowGenerator: ShadowGenerator,
    readonly config: CharacterConfig
  ) {
    this.playerAnchor = new TransformNode(`player-anchor-${config.id}`, scene);
    this.playerAnchor.rotationQuaternion = null;
    this.root = this.playerAnchor;

    this.hippoModelPivot = new TransformNode(`hippo-model-pivot-${config.id}`, scene);
    this.hippoModelPivot.rotationQuaternion = null;
    this.hippoModelPivot.parent = this.playerAnchor;

    this.placeholderRoot = new TransformNode(`hippo-placeholder-${config.id}`, scene);
    this.placeholderRoot.parent = this.hippoModelPivot;
    this.createHippoPlaceholder(shadowGenerator);
    this.createNickname();
    this.createGasEffect();
  }

  setPlacement(position: Vector3, _inwardYaw?: number): void {
    this.playerAnchor.position.copyFrom(position);
    this.playerAnchor.rotationQuaternion = null;
    this.playerAnchor.rotation.y = calculateLookAtYaw(position, { x: 0, z: 0 });
    this.orbitRadius = Math.hypot(position.x, position.z) || 1.68;
    this.orbitHeight = position.y;
    this.currentOrbitAngle = Math.atan2(position.z, position.x);
    this.targetOrbitAngle = this.currentOrbitAngle;
    this.hasOrbitState = true;
  }

  setOrbitPlacement(position: Vector3, _targetYaw?: number, facingSign = 0): void {
    this.orbitRadius = Math.hypot(position.x, position.z) || this.orbitRadius;
    this.orbitHeight = position.y;
    const nextAngle = Math.atan2(position.z, position.x);
    if (!this.hasOrbitState) {
      this.currentOrbitAngle = nextAngle;
      this.hasOrbitState = true;
      this.playerAnchor.position.copyFrom(position);
      this.playerAnchor.rotationQuaternion = null;
      this.playerAnchor.rotation.y = calculateLookAtYaw(position, { x: 0, z: 0 });
    }
    this.targetOrbitAngle = nextAngle;
    this.strafeDirection = facingSign;
  }

  setGasActive(active: boolean): void {
    this.gasActive = active;
    this.gasPuffs.forEach((puff) => puff.setEnabled(active));
    this.updateModelMotion();
  }

  setMoving(active: boolean, strafeSign = this.strafeDirection): void {
    this.moving = active;
    if (!active) {
      this.strafeDirection = 0;
    } else if (strafeSign !== 0) {
      this.strafeDirection = Math.sign(strafeSign);
    }
    this.updateModelMotion();
  }

  setDead(dead: boolean): void {
    if (this.dead === dead) return;
    this.dead = dead;
    this.deathTime = 0;
    if (!dead) {
      this.hippoModelPivot.rotation.x = 0;
      this.hippoModelPivot.position.y = 0;
    }
  }

  getForwardDirection(): Vector3 {
    const yaw = this.playerAnchor.rotation.y;
    return new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  }

  getOutwardDirection(): Vector3 {
    const outward = calculateOutwardDirection(this.playerAnchor.position, { x: 0, z: 0 });
    return new Vector3(outward.x, outward.y, outward.z);
  }

  getGasSpawnLocalPosition(): Vector3 {
    const spawn = calculateGasSpawnPosition(this.playerAnchor.position, { x: 0, z: 0 }, TAIL_GAS_OFFSET);
    return new Vector3(spawn.x, spawn.y + 0.39, spawn.z);
  }

  update(deltaSeconds: number): void {
    this.animationTime += deltaSeconds;
    if (this.hasOrbitState) {
      this.currentOrbitAngle = dampAngle(this.currentOrbitAngle, this.targetOrbitAngle, 22, deltaSeconds);
      const pos = calculateCharacterPosition(0, 0, this.orbitRadius, this.currentOrbitAngle);
      this.playerAnchor.position.set(pos.x, this.orbitHeight, pos.z);
    }
    // Keep playerAnchor strictly facing raftCenter at all times (never spins on strafe).
    this.playerAnchor.rotationQuaternion = null;
    this.playerAnchor.rotation.y = calculateLookAtYaw(this.playerAnchor.position, { x: 0, z: 0 });

    if (this.dead) {
      this.deathTime += deltaSeconds;
      const t = Math.min(this.deathTime * 4, 1);
      this.hippoModelPivot.rotationQuaternion = null;
      this.hippoModelPivot.rotation.x = t * (Math.PI * 0.45);
      this.hippoModelPivot.rotation.z = t * 0.65;
      this.hippoModelPivot.position.y = -0.22 * t;
      return;
    }

    // Cosmetic bounce and roll/bank only on hippoModelPivot, returning to 0 when stopped.
    const targetBank = this.moving ? this.strafeDirection * COSMETIC_BANK_RADIANS : 0;
    this.currentBank += (targetBank - this.currentBank) * Math.min(deltaSeconds * 10, 1);
    this.hippoModelPivot.rotationQuaternion = null;
    this.hippoModelPivot.rotation.x = 0;
    this.hippoModelPivot.rotation.z = this.gasActive
      ? this.currentBank + Math.sin(this.animationTime * 16) * 0.045
      : this.currentBank;

    if (this.model) {
      const runAmount = this.gasActive ? 0.05 : this.moving ? 0.03 : 0.012;
      this.hippoModelPivot.position.y =
        Math.sin(this.animationTime * (this.moving ? 12 : 3)) * runAmount;
    } else {
      this.hippoModelPivot.position.y = 0;
    }

    if (!this.gasActive) return;
    this.gasTime += deltaSeconds;
    // Local -Z of playerAnchor is strictly outwardDir = normalize(anchorPos - raftCenter).
    this.gasPuffs.forEach((puff, index) => {
      const phase = (this.gasTime * 7 + index * 0.31) % 1;
      puff.position.x = Math.sin(this.gasTime * 11 + index * 2) * 0.08 * phase;
      puff.position.z = -(TAIL_GAS_OFFSET + phase * 1.05);
      puff.position.y = 0.39 + Math.sin(this.gasTime * 16 + index) * 0.06;
      const scale = 0.45 + phase * 1.15;
      puff.scaling.copyFromFloats(scale, scale, scale);
    });
  }

  setMovementDirection(direction: Vector3 | undefined, deltaSeconds: number): void {
    void direction;
    void deltaSeconds;
  }

  async replaceModel(provider: CharacterModelProvider): Promise<void> {
    const replacement = await provider.create(this.scene, this.config);
    replacement.root.rotationQuaternion = null;
    replacement.root.parent = this.hippoModelPivot;
    this.hippoModelPivot.rotationQuaternion = null;
    this.hippoModelPivot.rotation.y = DEFAULT_HIPPO_GLTF_OPTIONS.modelYawOffset;
    this.model?.dispose();
    this.model = replacement;
    this.placeholderRoot.setEnabled(false);
    this.updateModelMotion();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.model?.dispose();
    this.root.dispose(false, true);
  }

  private createHippoPlaceholder(shadowGenerator: ShadowGenerator): void {
    const bodyMaterial = this.createMaterial(
      'body',
      CHARACTER_PALETTE[this.config.color],
      '#fef6e2'
    );
    const darkMaterial = this.createMaterial('dark', '#3e5475', '#ffffff');
    const bellyMaterial = this.createMaterial('belly', '#ffd7ba', '#ffffff');

    const body = this.addShadowCaster(
      MeshBuilder.CreateSphere(
        `hippo-body-${this.config.id}`,
        { diameter: 0.88, segments: 20 },
        this.scene
      ),
      shadowGenerator
    );
    body.scaling = new Vector3(0.9, 1.12, 0.8);
    body.position.y = 0.47;
    body.material = bodyMaterial;
    body.parent = this.placeholderRoot;

    const head = this.addShadowCaster(
      MeshBuilder.CreateSphere(
        `hippo-head-${this.config.id}`,
        { diameter: 0.7, segments: 20 },
        this.scene
      ),
      shadowGenerator
    );
    head.position = new Vector3(0, 0.98, 0.2);
    head.scaling = new Vector3(0.95, 0.92, 0.86);
    head.material = bodyMaterial;
    head.parent = this.placeholderRoot;

    const muzzle = this.addShadowCaster(
      MeshBuilder.CreateSphere(
        `hippo-muzzle-${this.config.id}`,
        { diameter: 0.43, segments: 16 },
        this.scene
      ),
      shadowGenerator
    );
    muzzle.position = new Vector3(0, 0.88, 0.51);
    muzzle.scaling = new Vector3(1.05, 0.65, 0.55);
    muzzle.material = bellyMaterial;
    muzzle.parent = this.placeholderRoot;

    [-0.25, 0.25].forEach((x, index) => {
      const ear = this.addShadowCaster(
        MeshBuilder.CreateSphere(
          `hippo-ear-${this.config.id}-${index}`,
          { diameter: 0.24, segments: 12 },
          this.scene
        ),
        shadowGenerator
      );
      ear.position = new Vector3(x, 1.25, 0.14);
      ear.material = bodyMaterial;
      ear.parent = this.placeholderRoot;

      const eye = this.addShadowCaster(
        MeshBuilder.CreateSphere(
          `hippo-eye-${this.config.id}-${index}`,
          { diameter: 0.1, segments: 10 },
          this.scene
        ),
        shadowGenerator
      );
      eye.position = new Vector3(x * 0.55, 1.07, 0.49);
      eye.material = darkMaterial;
      eye.parent = this.placeholderRoot;
    });

    [-0.24, 0.24].forEach((x, index) => {
      const foot = this.addShadowCaster(
        MeshBuilder.CreateSphere(
          `hippo-foot-${this.config.id}-${index}`,
          { diameter: 0.26, segments: 12 },
          this.scene
        ),
        shadowGenerator
      );
      foot.position = new Vector3(x, 0.12, -0.03);
      foot.scaling = new Vector3(1, 0.56, 1.2);
      foot.material = bellyMaterial;
      foot.parent = this.placeholderRoot;
    });
  }

  private createNickname(): void {
    if (typeof document === 'undefined' && typeof OffscreenCanvas === 'undefined') {
      return;
    }
    const texture = new DynamicTexture(
      `nameplate-texture-${this.config.id}`,
      { width: 512, height: 128 },
      this.scene,
      true
    );
    texture.hasAlpha = true;
    const context = texture.getContext() as CanvasRenderingContext2D;
    context.clearRect(0, 0, 512, 128);
    context.font = 'bold 54px Arial Rounded MT Bold, Arial';
    context.textAlign = 'center';
    context.lineWidth = 11;
    context.strokeStyle = '#14354d';
    context.strokeText(this.config.nickname, 256, 78);
    context.fillStyle = '#ffffff';
    context.fillText(this.config.nickname, 256, 78);
    texture.update();

    const material = new StandardMaterial(`nameplate-material-${this.config.id}`, this.scene);
    material.diffuseTexture = texture;
    material.opacityTexture = texture;
    material.emissiveColor = Color3.White();
    material.disableLighting = true;

    const plate = MeshBuilder.CreatePlane(
      `nameplate-${this.config.id}`,
      { width: 1.35, height: 0.34 },
      this.scene
    );
    plate.position.y = 1.72;
    plate.billboardMode = Mesh.BILLBOARDMODE_ALL;
    plate.material = material;
    plate.parent = this.root;
  }

  private createGasEffect(): void {
    const material = new StandardMaterial(`gas-material-${this.config.id}`, this.scene);
    material.diffuseColor = new Color3(0.65, 0.95, 0.78);
    material.emissiveColor = new Color3(0.08, 0.42, 0.16);
    material.alpha = 0.76;

    for (let index = 0; index < 4; index += 1) {
      const puff = MeshBuilder.CreateSphere(
        `gas-puff-${this.config.id}-${index}`,
        { diameter: 0.26, segments: 10 },
        this.scene
      );
      puff.position = new Vector3(0, 0.39, -0.45);
      puff.material = material;
      puff.parent = this.root;
      puff.setEnabled(false);
      this.gasPuffs.push(puff);
    }
  }

  private updateModelMotion(): void {
    this.model?.setMotion?.(this.gasActive ? 'gas' : this.moving ? 'run' : 'idle');
  }

  private createMaterial(name: string, diffuseHex: string, specularHex: string): StandardMaterial {
    const material = new StandardMaterial(`hippo-${name}-${this.config.id}`, this.scene);
    material.diffuseColor = Color3.FromHexString(diffuseHex);
    material.specularColor = Color3.FromHexString(specularHex).scale(0.22);
    material.specularPower = 52;
    return material;
  }

  private addShadowCaster(mesh: Mesh, shadows: ShadowGenerator): Mesh {
    shadows.addShadowCaster(mesh);
    return mesh;
  }
}
