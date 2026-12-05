import {
  Color3,
  Color4,
  DefaultRenderingPipeline,
  DirectionalLight,
  DynamicTexture,
  Engine,
  HemisphericLight,
  MeshBuilder,
  PointLight,
  Scene,
  ShadowGenerator,
  StandardMaterial,
  Texture,
  TransformNode,
  Vector3
} from '@babylonjs/core';
import RAPIER from '@dimforge/rapier3d-compat';
import { GAME_CONFIG, getLevelById } from '@fart-together/game-config';
import { CameraController } from './camera';
import { CharacterManager, HippoGltfProvider } from './characters';
import { CharacterControlSystem } from './controls';
import { WaterEffects } from './effects/WaterEffects';
import type { InputManager } from './input/InputManager';
import { LevelVisuals } from './levels/LevelVisuals';
import type { NetworkClient, NetworkPlayerMeta } from './network/NetworkClient';
import { ObstacleManager } from './obstacles/ClientObstacles';
import { QUALITY_PROFILES, type QualityLevel } from './quality/QualityProfile';
import { RaftController } from './raft';

const TAU = Math.PI * 2;

export class SceneManager {
  readonly scene: Scene;
  private readonly waterMaterial: StandardMaterial;
  private readonly accentMaterials: StandardMaterial[] = [];
  private readonly physicsWorld: RAPIER.World;
  private readonly raft: RaftController;
  private readonly characters: CharacterManager;
  private readonly controls: CharacterControlSystem;
  private readonly camera: CameraController;
  private readonly input: InputManager;
  private readonly waterEffects: WaterEffects;
  private waterTexture?: DynamicTexture;
  private pipeline?: DefaultRenderingPipeline;
  private obstacles: ObstacleManager;
  private levelVisuals: LevelVisuals;
  private currentLevelId = 'training';
  private activeCheckpointIndex = 0;
  private networkClient?: NetworkClient;
  private inputAccumulator = 0;
  private elapsedSeconds = 0;
  private physicsAccumulator = 0;
  private disposed = false;

  static async create(engine: Engine, input: InputManager): Promise<SceneManager> {
    await RAPIER.init();
    const manager = new SceneManager(engine, input);
    await manager.loadCharacterModels();
    return manager;
  }

  private constructor(engine: Engine, input: InputManager) {
    this.input = input;
    this.scene = new Scene(engine);
    this.scene.clearColor = new Color4(0.28, 0.8, 0.93, 1);
    this.scene.fogMode = Scene.FOGMODE_EXP2;
    this.scene.fogDensity = 0.006;
    this.scene.fogColor = new Color3(0.28, 0.8, 0.93);

    this.createLighting();
    this.waterMaterial = this.createWater();
    this.createSkyAndClouds();
    this.physicsWorld = new RAPIER.World({ x: 0, y: 0, z: 0 });
    this.raft = new RaftController({
      scene: this.scene,
      shadowGenerator: this.shadows,
      world: this.physicsWorld
    });
    this.camera = new CameraController(this.scene, this.raft);
    this.characters = new CharacterManager(
      this.scene,
      this.raft.visual.root,
      this.shadows,
      this.raft.config
    );
    this.characters.setCharacters([
      { id: 'hippo-blue', nickname: 'Bubbles', color: 'blue' },
      { id: 'hippo-red', nickname: 'Poppy', color: 'red' },
      { id: 'hippo-green', nickname: 'Moss', color: 'green' },
      { id: 'hippo-yellow', nickname: 'Sunny', color: 'yellow' }
    ]);
    this.controls = new CharacterControlSystem(
      this.raft,
      this.characters,
      this.raft.config.radius + this.raft.config.tubeThickness * 0.48
    );
    this.controls.configurePlayers(['hippo-blue', 'hippo-red', 'hippo-green', 'hippo-yellow']);
    const initialLevel = getLevelById(this.currentLevelId);
    this.obstacles = new ObstacleManager(initialLevel.obstacles, this.scene, this.shadows);
    this.levelVisuals = new LevelVisuals(initialLevel, this.scene, this.shadows);
    this.waterEffects = new WaterEffects(this.scene);
    this.createPostProcessing();
    this.createIslandCluster();
    this.createRouteMarkers();
  }

  setNetworkClient(client?: NetworkClient): void {
    this.networkClient = client;
  }

  syncNetworkPlayers(players: readonly NetworkPlayerMeta[]): void {
    this.characters.syncNetworkPlayers(players);
  }

  setLevel(levelId: string, checkpointIndex = 0): void {
    this.activeCheckpointIndex = checkpointIndex;
    if (levelId === this.currentLevelId) return;
    this.currentLevelId = levelId;
    const level = getLevelById(levelId);
    this.obstacles.dispose();
    this.levelVisuals.dispose();
    this.obstacles = new ObstacleManager(level.obstacles, this.scene, this.shadows);
    this.levelVisuals = new LevelVisuals(level, this.scene, this.shadows);
  }

  triggerSplash(): void {
    this.waterEffects.triggerCollisionSplash();
    this.camera.triggerShake(0.2, 0.3);
  }

  triggerGasRecoil(): void {
    this.camera.triggerShake(0.15, 0.22);
  }

  applyQualityProfile(level: QualityLevel): void {
    const profile = QUALITY_PROFILES[level];
    this.scene.getEngine().setHardwareScalingLevel(profile.hardwareScalingLevel);
    this.scene.shadowsEnabled = profile.shadowsEnabled;
  }

  render(): void {
    if (this.disposed) return;
    const deltaSeconds = Math.min(this.scene.getEngine().getDeltaTime() / 1000, 0.05);
    this.elapsedSeconds += deltaSeconds;

    if (this.networkClient && this.networkClient.connectionStatus !== 'disconnected') {
      const fixedDt = GAME_CONFIG.simulation.fixedTimeStepSeconds;
      this.inputAccumulator = Math.min(this.inputAccumulator + deltaSeconds, 0.1);
      while (this.inputAccumulator >= fixedDt) {
        const moveAxis = this.input.getMoveAxis();
        const move: -1 | 0 | 1 = moveAxis > 0 ? 1 : moveAxis < 0 ? -1 : 0;
        this.networkClient.sendInput(move, this.input.isPressed('gas'), fixedDt);
        this.inputAccumulator -= fixedDt;
      }

      const sampled = this.networkClient.sampleState(performance.now());
      if (sampled) {
        this.raft.setAuthoritativePose(
          sampled.raft.position,
          sampled.raft.rotationY,
          sampled.raft.linearVelocity
        );
        sampled.players.forEach((player, id) => {
          this.characters.setCharacterOrbit(id, player.orbitAngle, 1);
          this.characters.setCharacterGasActive(id, player.gasActive);
        });
        this.obstacles.update(this.elapsedSeconds, sampled.obstacles);
      } else {
        this.obstacles.update(this.elapsedSeconds);
      }
      // Update raft visual smoothing BEFORE characters & camera in the same tick
      this.raft.updateAuthoritativeSmoothing(deltaSeconds);
    } else {
      this.physicsAccumulator = Math.min(this.physicsAccumulator + deltaSeconds, 0.1);
      while (this.physicsAccumulator >= 1 / 60) {
        this.controls.fixedUpdate(this.input, 1 / 60);
        this.physicsWorld.step();
        this.raft.limitVelocities();
        this.physicsAccumulator -= 1 / 60;
      }
      this.raft.update();
      this.obstacles.update(this.elapsedSeconds);
    }

    this.characters.update(deltaSeconds);
    this.camera.update(deltaSeconds);
    const raftPos = this.raft.getPosition();
    const raftVel = this.raft.getLinearVelocity();
    const speed = Math.hypot(raftVel.x, raftVel.z);
    this.waterEffects.update(deltaSeconds, raftPos, speed);
    this.levelVisuals.updateCheckpointProgress(this.activeCheckpointIndex, this.elapsedSeconds);
    if (this.waterTexture) {
      this.waterTexture.uOffset = (this.elapsedSeconds * 0.04) % 1;
      this.waterTexture.vOffset = (this.elapsedSeconds * 0.025) % 1;
    }
    const pulse = Math.sin(this.elapsedSeconds * 0.85) * 0.025;
    this.waterMaterial.diffuseColor = new Color3(0.04, 0.6 + pulse, 0.78 + pulse);
    this.accentMaterials.forEach((material, index) => {
      material.emissiveColor = new Color3(
        0.22 + Math.sin(this.elapsedSeconds * 1.4 + index) * 0.04,
        0.1,
        0.01
      );
    });
    this.scene.render();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.pipeline?.dispose();
    this.waterTexture?.dispose();
    this.waterEffects.dispose();
    this.levelVisuals.dispose();
    this.obstacles.dispose();
    this.camera.dispose();
    this.characters.dispose();
    this.raft.dispose();
    this.physicsWorld.free();
    this.scene.dispose();
  }

  private async loadCharacterModels(): Promise<void> {
    try {
      await this.characters.useModelProvider(new HippoGltfProvider());
    } catch (error) {
      console.warn('Unable to load hippo.glb; procedural hippo fallback remains active.', error);
    }
  }

  private createLighting(): void {
    const skyFill = new HemisphericLight('sky-fill', new Vector3(0.1, 1, -0.25), this.scene);
    skyFill.intensity = 0.78;
    skyFill.diffuse = new Color3(0.75, 0.92, 1);
    skyFill.groundColor = new Color3(0.18, 0.45, 0.52);

    const sun = new DirectionalLight('sun', new Vector3(-0.55, -1, 0.35), this.scene);
    sun.position = new Vector3(16, 28, -18);
    sun.diffuse = new Color3(1, 0.96, 0.88);
    sun.intensity = 1.15;

    const shadows = new ShadowGenerator(2048, sun);
    shadows.useBlurExponentialShadowMap = true;
    shadows.blurKernel = 16;

    const glow = new PointLight('raft-zone-glow', new Vector3(0, 4, 0), this.scene);
    glow.diffuse = new Color3(1, 0.68, 0.28);
    glow.intensity = 1.6;
    glow.range = 18;
    this.scene.metadata = { shadows };
  }

  private createWater(): StandardMaterial {
    const water = MeshBuilder.CreateGround(
      'water',
      { width: 220, height: 220, subdivisions: 24 },
      this.scene
    );
    const material = new StandardMaterial('water-material', this.scene);
    material.diffuseColor = new Color3(0.04, 0.6, 0.78);
    material.emissiveColor = new Color3(0.02, 0.22, 0.34);
    material.specularColor = new Color3(0.9, 0.98, 1);
    material.specularPower = 112;

    if (typeof document !== 'undefined') {
      const tex = new DynamicTexture('water-ripple-tex', { width: 256, height: 256 }, this.scene, true);
      const ctx = tex.getContext() as CanvasRenderingContext2D;
      const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 140);
      grad.addColorStop(0, '#3be0f5');
      grad.addColorStop(1, '#0c7fb3');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
      ctx.lineWidth = 3;
      for (let i = 0; i < 6; i += 1) {
        ctx.beginPath();
        ctx.arc((i * 47) % 256, (i * 83) % 256, 18 + (i % 3) * 9, 0, Math.PI * 2);
        ctx.stroke();
      }
      tex.update();
      tex.wrapU = Texture.WRAP_ADDRESSMODE;
      tex.wrapV = Texture.WRAP_ADDRESSMODE;
      tex.uScale = 18;
      tex.vScale = 18;
      material.diffuseTexture = tex;
      this.waterTexture = tex;
    }

    water.material = material;
    water.receiveShadows = true;
    return material;
  }

  private createPostProcessing(): void {
    if (this.scene.getEngine().name === 'NullEngine') return;
    try {
      const pipeline = new DefaultRenderingPipeline(
        'stylized-pipeline',
        true,
        this.scene,
        [this.camera.camera]
      );
      pipeline.fxaaEnabled = true;
      pipeline.bloomEnabled = true;
      pipeline.bloomThreshold = 0.75;
      pipeline.bloomWeight = 0.2;
      pipeline.imageProcessingEnabled = true;
      pipeline.imageProcessing.contrast = 1.15;
      pipeline.imageProcessing.exposure = 1.05;
      this.pipeline = pipeline;
    } catch {
      // Non-fatal in environments without WebGL2 post-processing support.
    }
  }

  private createSkyAndClouds(): void {
    const sky = MeshBuilder.CreateSphere('sky', { diameter: 170, segments: 24 }, this.scene);
    sky.isPickable = false;
    const skyMaterial = new StandardMaterial('sky-material', this.scene);
    skyMaterial.backFaceCulling = false;
    skyMaterial.disableLighting = true;
    skyMaterial.emissiveColor = new Color3(0.24, 0.74, 0.94);
    sky.material = skyMaterial;

    const cloudMaterial = new StandardMaterial('cloud-material', this.scene);
    cloudMaterial.diffuseColor = new Color3(0.96, 0.99, 1);
    cloudMaterial.emissiveColor = new Color3(0.21, 0.36, 0.43);
    cloudMaterial.alpha = 0.92;

    [
      [-22, 17, -17, 1.5],
      [21, 14, -25, 1.1],
      [-30, 19, 12, 1.25],
      [27, 22, 14, 1.65]
    ].forEach(([x, y, z, scale], cloudIndex) => {
      const cloud = new TransformNode(`cloud-${cloudIndex}`, this.scene);
      cloud.position = new Vector3(x!, y!, z!);
      [-1.2, 0, 1.25].forEach((offset, puffIndex) => {
        const puff = MeshBuilder.CreateSphere(
          `cloud-${cloudIndex}-puff-${puffIndex}`,
          { diameter: 2.6, segments: 12 },
          this.scene
        );
        puff.parent = cloud;
        puff.position = new Vector3(offset, puffIndex === 1 ? 0.25 : 0, 0);
        puff.scaling = new Vector3(scale!, scale! * 0.54, scale! * 0.72);
        puff.material = cloudMaterial;
        puff.isPickable = false;
      });
    });
  }

  private createIslandCluster(): void {
    [
      new Vector3(-18, 0, -9),
      new Vector3(17, 0, -13),
      new Vector3(-12, 0, 17),
      new Vector3(19, 0, 13)
    ].forEach((position, index) => this.createIsland(position, [5.2, 4, 3.65, 5.5][index]!, index));
  }

  private createIsland(position: Vector3, radius: number, index: number): void {
    const base = MeshBuilder.CreateCylinder(
      `island-rock-${index}`,
      { diameterTop: radius * 1.62, diameterBottom: radius * 1.95, height: 1.9, tessellation: 16 },
      this.scene
    );
    base.position = position.add(new Vector3(0, 0.15, 0));
    base.material = this.createMaterial(`island-rock-material-${index}`, '#e89a4e', '#7e453c');
    this.shadows.addShadowCaster(base);
    base.receiveShadows = true;

    const grass = MeshBuilder.CreateCylinder(
      `island-grass-${index}`,
      { diameterTop: radius * 1.48, diameterBottom: radius * 1.58, height: 0.32, tessellation: 16 },
      this.scene
    );
    grass.position = position.add(new Vector3(0, 1.18, 0));
    grass.material = this.createMaterial(`island-grass-material-${index}`, '#76cb62', '#307d50');
    this.shadows.addShadowCaster(grass);

    const count = index % 2 === 0 ? 3 : 2;
    for (let treeIndex = 0; treeIndex < count; treeIndex += 1) {
      const angle = (treeIndex / count) * TAU + index;
      this.createPalm(
        position.add(
          new Vector3(Math.cos(angle) * radius * 0.42, 1.35, Math.sin(angle) * radius * 0.42)
        ),
        `palm-${index}-${treeIndex}`,
        0.8 + (treeIndex % 2) * 0.2
      );
    }
  }

  private createPalm(position: Vector3, name: string, scale: number): void {
    const trunk = MeshBuilder.CreateCylinder(
      `${name}-trunk`,
      {
        diameterTop: 0.26 * scale,
        diameterBottom: 0.42 * scale,
        height: 3.2 * scale,
        tessellation: 10
      },
      this.scene
    );
    trunk.position = position.add(new Vector3(0, 1.6 * scale, 0));
    trunk.rotation.z = -0.12;
    trunk.material = this.createMaterial(`${name}-trunk-material`, '#b86d3f', '#66342f');
    this.shadows.addShadowCaster(trunk);

    const leaves = this.createMaterial(`${name}-leaf-material`, '#3dba65', '#14634a');
    for (let index = 0; index < 6; index += 1) {
      const leaf = MeshBuilder.CreateSphere(
        `${name}-leaf-${index}`,
        { diameter: 1.42 * scale, segments: 10 },
        this.scene
      );
      const angle = (index / 6) * TAU;
      leaf.position = position.add(
        new Vector3(Math.cos(angle) * 0.75 * scale, 3.15 * scale, Math.sin(angle) * 0.75 * scale)
      );
      leaf.scaling = new Vector3(1.3, 0.36, 0.65);
      leaf.rotation.y = -angle;
      leaf.material = leaves;
      this.shadows.addShadowCaster(leaf);
    }
  }

  private createRouteMarkers(): void {
    [
      new Vector3(-7, 0.1, -15),
      new Vector3(11, 0.1, -6),
      new Vector3(9, 0.1, 15),
      new Vector3(-13, 0.1, 10)
    ].forEach((position, index) => {
      const buoy = MeshBuilder.CreateCylinder(
        `route-buoy-${index}`,
        { diameter: 1.15, height: 2.6, tessellation: 12 },
        this.scene
      );
      buoy.position = position.add(new Vector3(0, 1.3, 0));
      const material = this.createMaterial(`route-buoy-material-${index}`, '#ffef6a', '#ff7058');
      material.emissiveColor = new Color3(0.2, 0.08, 0.01);
      buoy.material = material;
      this.accentMaterials.push(material);
      this.shadows.addShadowCaster(buoy);
    });
  }

  private get shadows(): ShadowGenerator {
    return (this.scene.metadata as { shadows: ShadowGenerator }).shadows;
  }

  private createMaterial(name: string, diffuseHex: string, shadowHex: string): StandardMaterial {
    const material = new StandardMaterial(name, this.scene);
    material.diffuseColor = Color3.FromHexString(diffuseHex);
    material.specularColor = Color3.FromHexString(shadowHex).scale(0.18);
    material.specularPower = 32;
    return material;
  }
}
