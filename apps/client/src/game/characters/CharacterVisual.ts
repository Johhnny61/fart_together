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
import type { HippoHat } from '@fart-together/shared';
import { CHARACTER_PALETTE, type CharacterColor, type CharacterConfig } from './CharacterConfig';
import {
  calculateCharacterPosition,
  calculateGasSpawnPosition,
  calculateLookAtYaw,
  calculateOutwardDirection,
  dampAngle
} from './CharacterPlacement';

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
  private superBoost = false;
  private gasTime = 0;
  private animationTime = 0;
  private readonly gasPuffs: Mesh[] = [];
  private readonly placeholderRoot: TransformNode;
  private headNode?: TransformNode;
  private tailNode?: TransformNode;
  private leftFootNode?: Mesh;
  private rightFootNode?: Mesh;
  private readonly earNodes: Mesh[] = [];
  private model?: CharacterModelInstance;
  private bodyMaterial?: StandardMaterial;
  private moving = false;
  private hatNode?: TransformNode;
  private currentHat: HippoHat = 'none';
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

  setSuperBoost(active: boolean): void {
    this.superBoost = active;
  }

  setColor(color: CharacterColor): void {
    if (this.config.color === color) return;
    this.config.color = color;
    if (this.bodyMaterial) {
      this.bodyMaterial.diffuseColor = Color3.FromHexString(CHARACTER_PALETTE[color]);
    }
  }

  setHat(hat: HippoHat): void {
    if (this.currentHat === hat) return;
    this.currentHat = hat;
    this.hatNode?.dispose(false, true);
    this.hatNode = undefined;
    if (hat === 'none' || !this.headNode) return;

    const root = new TransformNode(`hippo-hat-${this.config.id}-${hat}`, this.scene);
    root.parent = this.headNode;
    this.hatNode = root;

    if (hat === 'crown') {
      const mat = new StandardMaterial(`hat-crown-${this.config.id}`, this.scene);
      mat.diffuseColor = Color3.FromHexString('#facc15');
      mat.emissiveColor = new Color3(0.25, 0.18, 0.02);
      const band = MeshBuilder.CreateCylinder(
        `hat-crown-band-${this.config.id}`,
        { diameter: 0.42, height: 0.16, tessellation: 12 },
        this.scene
      );
      band.parent = root;
      band.position.y = 0.36;
      band.material = mat;
      for (let i = 0; i < 3; i += 1) {
        const a = (i / 3) * Math.PI * 2;
        const tip = MeshBuilder.CreateCylinder(
          `hat-crown-tip-${this.config.id}-${i}`,
          { diameterTop: 0, diameterBottom: 0.12, height: 0.18, tessellation: 6 },
          this.scene
        );
        tip.parent = root;
        tip.position = new Vector3(Math.cos(a) * 0.15, 0.48, Math.sin(a) * 0.15);
        tip.material = mat;
      }
    } else if (hat === 'duck') {
      const yellowMat = new StandardMaterial(`hat-duck-${this.config.id}`, this.scene);
      yellowMat.diffuseColor = Color3.FromHexString('#fde047');
      const orangeMat = new StandardMaterial(`hat-duck-beak-${this.config.id}`, this.scene);
      orangeMat.diffuseColor = Color3.FromHexString('#f97316');
      const body = MeshBuilder.CreateSphere(`hat-duck-body-${this.config.id}`, { diameter: 0.34, segments: 10 }, this.scene);
      body.parent = root;
      body.position = new Vector3(0, 0.42, 0);
      body.scaling = new Vector3(0.95, 0.85, 1.2);
      body.material = yellowMat;
      const head = MeshBuilder.CreateSphere(`hat-duck-head-${this.config.id}`, { diameter: 0.22, segments: 10 }, this.scene);
      head.parent = root;
      head.position = new Vector3(0, 0.56, 0.12);
      head.material = yellowMat;
      const beak = MeshBuilder.CreateBox(`hat-duck-beak-${this.config.id}`, { width: 0.12, height: 0.05, depth: 0.1 }, this.scene);
      beak.parent = root;
      beak.position = new Vector3(0, 0.54, 0.24);
      beak.material = orangeMat;
    } else if (hat === 'pirate') {
      const darkMat = new StandardMaterial(`hat-pirate-${this.config.id}`, this.scene);
      darkMat.diffuseColor = Color3.FromHexString('#1e293b');
      const goldMat = new StandardMaterial(`hat-pirate-trim-${this.config.id}`, this.scene);
      goldMat.diffuseColor = Color3.FromHexString('#facc15');
      const brim = MeshBuilder.CreateCylinder(
        `hat-pirate-brim-${this.config.id}`,
        { diameter: 0.72, height: 0.08, tessellation: 6 },
        this.scene
      );
      brim.parent = root;
      brim.position.y = 0.36;
      brim.material = darkMat;
      const crown = MeshBuilder.CreateCylinder(
        `hat-pirate-crown-${this.config.id}`,
        { diameterTop: 0.36, diameterBottom: 0.46, height: 0.24, tessellation: 10 },
        this.scene
      );
      crown.parent = root;
      crown.position.y = 0.48;
      crown.material = goldMat;
    } else if (hat === 'glasses') {
      const frameMat = new StandardMaterial(`hat-glasses-${this.config.id}`, this.scene);
      frameMat.diffuseColor = Color3.FromHexString('#0f172a');
      frameMat.emissiveColor = new Color3(0.05, 0.2, 0.35);
      [-0.14, 0.14].forEach((x, idx) => {
        const lens = MeshBuilder.CreateBox(
          `hat-lens-${this.config.id}-${idx}`,
          { width: 0.2, height: 0.12, depth: 0.06 },
          this.scene
        );
        lens.parent = root;
        lens.position = new Vector3(x, 0.1, 0.36);
        lens.material = frameMat;
      });
      const bridge = MeshBuilder.CreateBox(
        `hat-bridge-${this.config.id}`,
        { width: 0.14, height: 0.04, depth: 0.05 },
        this.scene
      );
      bridge.parent = root;
      bridge.position = new Vector3(0, 0.12, 0.36);
      bridge.material = frameMat;
    }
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

    const runAmount = this.gasActive ? 0.055 : this.moving ? 0.04 : 0.015;
    this.hippoModelPivot.position.y =
      Math.sin(this.animationTime * (this.moving ? 12 : 3.2)) * runAmount;

    // Articulated procedural hippo animations (head, tail, ears, feet)
    if (this.headNode) {
      this.headNode.rotation.x = this.gasActive
        ? -0.18 + Math.sin(this.animationTime * 18) * 0.06
        : Math.sin(this.animationTime * 3.2) * 0.04;
    }
    if (this.tailNode) {
      this.tailNode.rotation.x = this.gasActive ? 0.55 : Math.sin(this.animationTime * 6) * 0.12;
      this.tailNode.rotation.y = Math.sin(this.animationTime * (this.gasActive ? 22 : 7)) * 0.25;
    }
    if (this.leftFootNode && this.rightFootNode) {
      const stride = this.moving ? Math.sin(this.animationTime * 14) * 0.09 : 0;
      this.leftFootNode.position.z = -0.03 + stride;
      this.rightFootNode.position.z = -0.03 - stride;
    }
    this.earNodes.forEach((ear, idx) => {
      ear.rotation.z = (idx === 0 ? 1 : -1) * Math.sin(this.animationTime * (this.moving ? 12 : 4)) * 0.15;
    });

    if (!this.gasActive) return;
    this.gasTime += deltaSeconds;
    // Local -Z of playerAnchor is strictly outwardDir = normalize(anchorPos - raftCenter).
    const jetReach = this.superBoost ? 1.85 : 1.05;
    const puffGain = this.superBoost ? 1.6 : 1.0;
    this.gasPuffs.forEach((puff, index) => {
      const phase = (this.gasTime * (this.superBoost ? 10 : 7) + index * 0.31) % 1;
      puff.position.x = Math.sin(this.gasTime * 11 + index * 2) * 0.08 * phase;
      puff.position.z = -(TAIL_GAS_OFFSET + phase * jetReach);
      puff.position.y = 0.39 + Math.sin(this.gasTime * 16 + index) * 0.06;
      const scale = (0.45 + phase * 1.15) * puffGain;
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
    this.hippoModelPivot.rotation.y = 0;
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
    this.placeholderRoot.scaling.setAll(1.52);
    const bodyMaterial = this.createMaterial(
      'body',
      CHARACTER_PALETTE[this.config.color],
      '#fef6e2'
    );
    this.bodyMaterial = bodyMaterial;
    const darkMaterial = this.createMaterial('dark', '#1e2c3f', '#ffffff');
    const bellyMaterial = this.createMaterial('belly', '#ffd7ba', '#ffffff');
    const whiteMaterial = this.createMaterial('eye-white', '#ffffff', '#ffffff');

    const body = this.addShadowCaster(
      MeshBuilder.CreateSphere(
        `hippo-body-${this.config.id}`,
        { diameter: 0.9, segments: 20 },
        this.scene
      ),
      shadowGenerator
    );
    body.scaling = new Vector3(0.92, 1.08, 0.88);
    body.position.set(0, 0.44, -0.04);
    body.rotation.x = 0.22;
    body.material = bodyMaterial;
    body.parent = this.placeholderRoot;

    // Front paws reaching forward onto the red U-handle
    [-0.2, 0.2].forEach((x, index) => {
      const frontPaw = this.addShadowCaster(
        MeshBuilder.CreateSphere(
          `hippo-front-paw-${this.config.id}-${index}`,
          { diameter: 0.22, segments: 10 },
          this.scene
        ),
        shadowGenerator
      );
      frontPaw.position = new Vector3(x, 0.28, 0.38);
      frontPaw.scaling = new Vector3(0.9, 0.7, 1.35);
      frontPaw.material = bodyMaterial;
      frontPaw.parent = this.placeholderRoot;
    });

    const headGroup = new TransformNode(`hippo-head-group-${this.config.id}`, this.scene);
    headGroup.position = new Vector3(0, 0.96, 0.18);
    headGroup.parent = this.placeholderRoot;
    this.headNode = headGroup;

    const head = this.addShadowCaster(
      MeshBuilder.CreateSphere(
        `hippo-head-${this.config.id}`,
        { diameter: 0.7, segments: 20 },
        this.scene
      ),
      shadowGenerator
    );
    head.scaling = new Vector3(0.95, 0.92, 0.86);
    head.material = bodyMaterial;
    head.parent = headGroup;

    const muzzle = this.addShadowCaster(
      MeshBuilder.CreateSphere(
        `hippo-muzzle-${this.config.id}`,
        { diameter: 0.48, segments: 16 },
        this.scene
      ),
      shadowGenerator
    );
    muzzle.position = new Vector3(0, -0.1, 0.32);
    muzzle.scaling = new Vector3(1.1, 0.68, 0.65);
    muzzle.material = bellyMaterial;
    muzzle.parent = headGroup;

    [-0.1, 0.1].forEach((x, index) => {
      const nostril = MeshBuilder.CreateSphere(
        `hippo-nostril-${this.config.id}-${index}`,
        { diameter: 0.08, segments: 8 },
        this.scene
      );
      nostril.position = new Vector3(x, -0.04, 0.45);
      nostril.material = darkMaterial;
      nostril.parent = headGroup;
    });

    [-0.24, 0.24].forEach((x, index) => {
      const ear = this.addShadowCaster(
        MeshBuilder.CreateSphere(
          `hippo-ear-${this.config.id}-${index}`,
          { diameter: 0.24, segments: 12 },
          this.scene
        ),
        shadowGenerator
      );
      ear.position = new Vector3(x, 0.28, -0.04);
      ear.material = bodyMaterial;
      ear.parent = headGroup;
      this.earNodes.push(ear);

      const eyeWhite = MeshBuilder.CreateSphere(
        `hippo-eye-white-${this.config.id}-${index}`,
        { diameter: 0.14, segments: 10 },
        this.scene
      );
      eyeWhite.position = new Vector3(x * 0.58, 0.1, 0.28);
      eyeWhite.material = whiteMaterial;
      eyeWhite.parent = headGroup;

      const pupil = MeshBuilder.CreateSphere(
        `hippo-eye-${this.config.id}-${index}`,
        { diameter: 0.08, segments: 10 },
        this.scene
      );
      pupil.position = new Vector3(x * 0.58, 0.1, 0.34);
      pupil.material = darkMaterial;
      pupil.parent = headGroup;
    });

    const tailGroup = new TransformNode(`hippo-tail-group-${this.config.id}`, this.scene);
    tailGroup.position = new Vector3(0, 0.38, -0.36);
    tailGroup.parent = this.placeholderRoot;
    this.tailNode = tailGroup;

    const tail = this.addShadowCaster(
      MeshBuilder.CreateCylinder(
        `hippo-tail-${this.config.id}`,
        { diameterTop: 0.06, diameterBottom: 0.14, height: 0.28, tessellation: 8 },
        this.scene
      ),
      shadowGenerator
    );
    tail.rotation.x = -Math.PI / 3;
    tail.position = new Vector3(0, 0, -0.1);
    tail.material = bodyMaterial;
    tail.parent = tailGroup;

    const leftFoot = this.addShadowCaster(
      MeshBuilder.CreateSphere(
        `hippo-foot-${this.config.id}-0`,
        { diameter: 0.28, segments: 12 },
        this.scene
      ),
      shadowGenerator
    );
    leftFoot.position = new Vector3(-0.24, 0.12, -0.03);
    leftFoot.scaling = new Vector3(1, 0.56, 1.25);
    leftFoot.material = bellyMaterial;
    leftFoot.parent = this.placeholderRoot;
    this.leftFootNode = leftFoot;

    const rightFoot = this.addShadowCaster(
      MeshBuilder.CreateSphere(
        `hippo-foot-${this.config.id}-1`,
        { diameter: 0.28, segments: 12 },
        this.scene
      ),
      shadowGenerator
    );
    rightFoot.position = new Vector3(0.24, 0.12, -0.03);
    rightFoot.scaling = new Vector3(1, 0.56, 1.25);
    rightFoot.material = bellyMaterial;
    rightFoot.parent = this.placeholderRoot;
    this.rightFootNode = rightFoot;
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
      { width: 1.05, height: 0.26 },
      this.scene
    );
    plate.position.y = 1.62;
    plate.billboardMode = Mesh.BILLBOARDMODE_ALL;
    plate.material = material;
    plate.parent = this.root;
  }

  private createGasEffect(): void {
    const material = new StandardMaterial(`gas-material-${this.config.id}`, this.scene);
    material.diffuseColor = Color3.FromHexString('#4dff3a');
    material.emissiveColor = Color3.FromHexString('#7dff1a');
    material.alpha = 0.9;

    for (let index = 0; index < 8; index += 1) {
      const puff = MeshBuilder.CreateSphere(
        `gas-puff-${this.config.id}-${index}`,
        { diameter: 0.34, segments: 10 },
        this.scene
      );
      puff.position = new Vector3(0, 0.39, -0.48);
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
    mesh.renderOutline = true;
    mesh.outlineWidth = 0.032;
    mesh.outlineColor = Color3.FromHexString('#142130');
    return mesh;
  }
}
