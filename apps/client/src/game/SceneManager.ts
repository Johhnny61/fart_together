import {
  Color3,
  Color4,
  DefaultRenderingPipeline,
  DirectionalLight,
  Engine,
  HemisphericLight,
  Mesh,
  MeshBuilder,
  PointLight,
  Scene,
  ShadowGenerator,
  StandardMaterial,
  TransformNode,
  Vector3
} from '@babylonjs/core';
import RAPIER from '@dimforge/rapier3d-compat';
import { GAME_CONFIG, getLevelById } from '@fart-together/game-config';
import { CameraController } from './camera';
import { CharacterManager } from './characters';
import { CharacterControlSystem } from './controls';
import { ColliderDebugRenderer } from './debug/ColliderDebugRenderer';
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
  private readonly colliderDebug: ColliderDebugRenderer;
  private readonly onDebugKeyDown?: (event: KeyboardEvent) => void;
  private skyMesh?: Mesh;
  private cloudSeaMesh?: Mesh;
  private pipeline?: DefaultRenderingPipeline;
  private obstacles: ObstacleManager;
  private levelVisuals: LevelVisuals;
  private currentLevelId = 'canyon-start';
  private activeCheckpointIndex = 0;
  private networkClient?: NetworkClient;
  private inputAccumulator = 0;
  private elapsedSeconds = 0;
  private physicsAccumulator = 0;
  private disposed = false;

  static async create(engine: Engine, input: InputManager): Promise<SceneManager> {
    await RAPIER.init();
    return new SceneManager(engine, input);
  }

  private constructor(engine: Engine, input: InputManager) {
    this.input = input;
    this.scene = new Scene(engine);
    this.scene.clearColor = new Color4(0.28, 0.8, 0.93, 1);
    this.scene.fogMode = Scene.FOGMODE_LINEAR;
    this.scene.fogStart = 150;
    this.scene.fogEnd = 500;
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
    this.colliderDebug = new ColliderDebugRenderer(this.scene);
    this.colliderDebug.setLevel(initialLevel);
    if (typeof window !== 'undefined') {
      const search = window.location?.search ?? '';
      const debugFlag =
        search.includes('debugColliders=1') ||
        search.includes('debugColliders=true') ||
        Boolean((window as { __debugColliders?: boolean }).__debugColliders);
      if (debugFlag) {
        this.colliderDebug.setEnabled(true);
      }
      this.onDebugKeyDown = (event: KeyboardEvent) => {
        if (event.code === 'F3' || event.key === 'F3') {
          event.preventDefault();
          this.colliderDebug.toggle();
        }
      };
      window.addEventListener('keydown', this.onDebugKeyDown);
    }
    this.updateCameraTrackForward(initialLevel.startPosition);
    this.createPostProcessing();
    this.createIslandCluster();
    this.createRouteMarkers();
  }

  setDebugColliders(enabled: boolean): void {
    this.colliderDebug.setEnabled(enabled);
  }

  toggleDebugColliders(): boolean {
    return this.colliderDebug.toggle();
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
    this.colliderDebug.setLevel(level);
    this.updateCameraTrackForward(level.startPosition);
  }

  triggerSplash(): void {
    this.waterEffects.triggerWipeoutExplosion();
    this.camera.triggerShake(0.25, 0.35);
  }

  triggerGasRecoil(): void {
    this.camera.triggerShake(0.15, 0.22);
  }

  triggerSuperBoostRecoil(): void {
    this.camera.triggerShake(0.28, 0.36);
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
        const localMove = this.input.getMoveAxis();
        const localId = this.networkClient.sessionId;
        let activeGasPlayers = 0;
        sampled.players.forEach((player) => {
          if (player.gasActive) activeGasPlayers += 1;
        });
        const teamSuperBoost = activeGasPlayers >= 2;
        sampled.players.forEach((player, id) => {
          const isLocal = id === localId;
          const sign = isLocal ? (localMove > 0 ? 1 : localMove < 0 ? -1 : 0) : 0;
          this.characters.setCharacterOrbit(id, player.orbitAngle, sign);
          this.characters.setCharacterMoving(id, isLocal && sign !== 0);
          this.characters.setCharacterGasActive(id, player.gasActive);
          this.characters.setCharacterSuperBoost(id, teamSuperBoost);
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

    const raftPos = this.raft.getPosition();
    const raftVel = this.raft.getLinearVelocity();
    this.updateCameraTrackForward(raftPos);
    this.characters.update(deltaSeconds);
    this.camera.update(deltaSeconds);
    this.skyMesh?.position.copyFrom(this.camera.camera.position);
    if (this.cloudSeaMesh) {
      this.cloudSeaMesh.position.x = this.camera.camera.position.x;
      this.cloudSeaMesh.position.z = this.camera.camera.position.z;
    }
    const speed = Math.hypot(raftVel.x, raftVel.z);
    this.waterEffects.update(deltaSeconds, raftPos, speed);
    this.colliderDebug.update(this.elapsedSeconds, raftPos, this.raft.visual.root.rotation.y);
    this.levelVisuals.updateCheckpointProgress(this.activeCheckpointIndex, this.elapsedSeconds);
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
    if (typeof window !== 'undefined' && this.onDebugKeyDown) {
      window.removeEventListener('keydown', this.onDebugKeyDown);
    }
    this.colliderDebug.dispose();
    this.pipeline?.dispose();
    this.waterEffects.dispose();
    this.levelVisuals.dispose();
    this.obstacles.dispose();
    this.camera.dispose();
    this.characters.dispose();
    this.raft.dispose();
    this.physicsWorld.free();
    this.scene.dispose();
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
    const cloudSea = MeshBuilder.CreateGround(
      'sky-cloud-sea',
      { width: 2400, height: 2400, subdivisions: 8 },
      this.scene
    );
    cloudSea.position.y = -18;
    const material = new StandardMaterial('sky-cloud-material', this.scene);
    material.diffuseColor = Color3.FromHexString('#b8ecff');
    material.emissiveColor = Color3.FromHexString('#7fd3f8');
    material.specularColor = Color3.Black();
    cloudSea.material = material;
    cloudSea.isPickable = false;
    cloudSea.refreshBoundingInfo(true);
    cloudSea.alwaysSelectAsActiveMesh = true;
    this.cloudSeaMesh = cloudSea;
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
    const sky = MeshBuilder.CreateSphere('sky', { diameter: 4200, segments: 24 }, this.scene);
    sky.isPickable = false;
    sky.alwaysSelectAsActiveMesh = true;
    const skyMaterial = new StandardMaterial('sky-material', this.scene);
    skyMaterial.backFaceCulling = false;
    skyMaterial.disableLighting = true;
    skyMaterial.emissiveColor = new Color3(0.24, 0.74, 0.94);
    sky.material = skyMaterial;
    sky.refreshBoundingInfo(true);
    this.skyMesh = sky;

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
    // Huge flat-topped terracotta canyon mesas with green grass caps around the aqueduct
    [
      new Vector3(15, -18, -32),
      new Vector3(65, -18, 34),
      new Vector3(110, -18, -36),
      new Vector3(155, -18, 32),
      new Vector3(-28, -18, 0),
      new Vector3(200, -18, -22)
    ].forEach((position, index) =>
      this.createIsland(position, [14, 16, 15, 13, 12, 16][index]!, index)
    );
  }

  private createIsland(position: Vector3, radius: number, index: number): void {
    const mesaHeight = 22 + (index % 3) * 4;
    const base = MeshBuilder.CreateCylinder(
      `canyon-mesa-${index}`,
      { diameterTop: radius * 1.48, diameterBottom: radius * 2.08, height: mesaHeight, tessellation: 18 },
      this.scene
    );
    base.position = position.add(new Vector3(0, mesaHeight * 0.5, 0));
    const mesaMat = this.createMaterial(
      `canyon-mesa-mat-${index}`,
      index % 2 === 0 ? '#e57a44' : '#d86234',
      '#7a2f15'
    );
    mesaMat.emissiveColor = new Color3(0.22, 0.08, 0.02);
    base.material = mesaMat;
    base.refreshBoundingInfo(true);
    base.alwaysSelectAsActiveMesh = true;
    this.shadows.addShadowCaster(base);
    base.receiveShadows = true;

    const grass = MeshBuilder.CreateCylinder(
      `canyon-grass-${index}`,
      { diameterTop: radius * 1.44, diameterBottom: radius * 1.49, height: 1.0, tessellation: 18 },
      this.scene
    );
    grass.position = position.add(new Vector3(0, mesaHeight + 0.45, 0));
    const grassMat = this.createMaterial(`canyon-grass-mat-${index}`, '#74d458', '#2a6b31');
    grassMat.emissiveColor = new Color3(0.08, 0.2, 0.05);
    grass.material = grassMat;
    grass.refreshBoundingInfo(true);
    grass.alwaysSelectAsActiveMesh = true;
    this.shadows.addShadowCaster(grass);

    // Stylized bushes & rounded boulders on top of the mesa
    const bushMat = this.createMaterial(`canyon-bush-mat-${index}`, '#4ebc5e', '#1c5c30');
    const rockMat = this.createMaterial(`canyon-rock-mat-${index}`, '#b89f8d', '#4f4035');
    for (let i = 0; i < 3; i += 1) {
      const a = (i / 3) * Math.PI * 2 + index * 0.6;
      const r = radius * 0.48;
      const bush = MeshBuilder.CreateSphere(
        `canyon-bush-${index}-${i}`,
        { diameter: 1.8, segments: 10 },
        this.scene
      );
      bush.position = position.add(new Vector3(Math.cos(a) * r, mesaHeight + 1.2, Math.sin(a) * r));
      bush.scaling = new Vector3(1.2, 0.8, 1.1);
      bush.material = bushMat;
      this.shadows.addShadowCaster(bush);

      const rock = MeshBuilder.CreateSphere(
        `canyon-boulder-${index}-${i}`,
        { diameter: 1.3, segments: 8 },
        this.scene
      );
      rock.position = position.add(
        new Vector3(Math.cos(a + 0.9) * r * 0.8, mesaHeight + 1.05, Math.sin(a + 0.9) * r * 0.8)
      );
      rock.scaling = new Vector3(1.15, 0.65, 0.95);
      rock.material = rockMat;
      this.shadows.addShadowCaster(rock);
    }

    const count = index % 2 === 0 ? 3 : 2;
    for (let treeIndex = 0; treeIndex < count; treeIndex += 1) {
      const angle = (treeIndex / count) * TAU + index;
      this.createPalm(
        position.add(
          new Vector3(Math.cos(angle) * radius * 0.35, mesaHeight + 0.9, Math.sin(angle) * radius * 0.35)
        ),
        `palm-${index}-${treeIndex}`,
        1.2 + (treeIndex % 2) * 0.25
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

  private updateCameraTrackForward(raftPos: { x: number; z: number }): void {
    const level = getLevelById(this.currentLevelId);
    const segments = level.trackGeometry.segments;
    if (segments.length === 0) return;

    let bestDistSq = Number.POSITIVE_INFINITY;
    let bestDir = { x: 1, z: 0 };
    for (const seg of segments) {
      const dx = seg.to.x - seg.from.x;
      const dz = seg.to.z - seg.from.z;
      const lenSq = dx * dx + dz * dz;
      if (lenSq < 0.001) continue;
      const t = Math.max(0, Math.min(1, ((raftPos.x - seg.from.x) * dx + (raftPos.z - seg.from.z) * dz) / lenSq));
      const px = seg.from.x + dx * t;
      const pz = seg.from.z + dz * t;
      const distSq = (raftPos.x - px) ** 2 + (raftPos.z - pz) ** 2;
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        const len = Math.sqrt(lenSq);
        bestDir = { x: dx / len, z: dz / len };
      }
    }
    this.camera.setTrackForward(bestDir);
  }

  private createMaterial(name: string, diffuseHex: string, shadowHex: string): StandardMaterial {
    const material = new StandardMaterial(name, this.scene);
    material.diffuseColor = Color3.FromHexString(diffuseHex);
    material.specularColor = Color3.FromHexString(shadowHex).scale(0.18);
    material.specularPower = 32;
    return material;
  }
}
