import {
  Color3,
  DynamicTexture,
  Mesh,
  MeshBuilder,
  Quaternion,
  Scene,
  ShadowGenerator,
  StandardMaterial,
  TransformNode,
  Vector3
} from '@babylonjs/core';
import type { RaftConfig, RaftVector3 } from './RaftConfig';

export class RaftVisual {
  readonly root: TransformNode;
  private disposed = false;

  constructor(
    scene: Scene,
    shadowGenerator: ShadowGenerator,
    private readonly config: RaftConfig
  ) {
    this.root = new TransformNode('raft-visual-root', scene);
    this.root.rotationQuaternion = Quaternion.Identity();

    const deckMaterial = this.createRubberMaterial(
      scene,
      'raft-deck-material',
      '#d5e4b0',
      '#ffffff'
    );
    deckMaterial.specularPower = 36;
    if (typeof document !== 'undefined') {
      const plankTex = new DynamicTexture('raft-plank-tex', { width: 256, height: 256 }, scene, true);
      const ctx = plankTex.getContext() as CanvasRenderingContext2D;
      const plankColors = ['#cbe0a3', '#dfd0a2', '#bfe09a', '#d8c598'];
      const plankCount = 8;
      const plankW = 256 / plankCount;
      for (let i = 0; i < plankCount; i += 1) {
        ctx.fillStyle = plankColors[i % plankColors.length]!;
        ctx.fillRect(i * plankW, 0, plankW, 256);
        ctx.fillStyle = 'rgba(90, 65, 35, 0.35)';
        ctx.fillRect(i * plankW, 0, 3, 256);
      }
      plankTex.update();
      deckMaterial.diffuseTexture = plankTex;
    }

    const tubeMaterial = this.createRubberMaterial(
      scene,
      'raft-tube-material',
      '#e8cfa0',
      '#fff4dd'
    );
    tubeMaterial.specularPower = 64;
    const strapMaterial = this.createRubberMaterial(
      scene,
      'raft-strap-material',
      '#7a4a2a',
      '#3d210f'
    );
    const handleMaterial = this.createRubberMaterial(
      scene,
      'raft-handle-material',
      '#e63946',
      '#ff9aa2'
    );

    const deck = this.addShadowCaster(
      MeshBuilder.CreateCylinder(
        'raft-deck',
        {
          diameter: this.config.radius * 2,
          height: this.config.hullHeight,
          tessellation: 48
        },
        scene
      ),
      shadowGenerator
    );
    deck.position.y = 0.08;
    deck.material = deckMaterial;
    deck.parent = this.root;
    deck.receiveShadows = true;

    const tube = this.addShadowCaster(
      MeshBuilder.CreateTorus(
        'raft-outer-tube',
        {
          diameter: this.config.radius * 2.08,
          thickness: this.config.tubeThickness * 1.25,
          tessellation: 48
        },
        scene
      ),
      shadowGenerator
    );
    tube.position.y = 0.22;
    tube.material = tubeMaterial;
    tube.parent = this.root;

    this.createSeams(scene, shadowGenerator, strapMaterial);
    this.createHandles(scene, shadowGenerator, handleMaterial);
    this.createCenterBadge(scene, shadowGenerator, strapMaterial);
  }

  sync(position: RaftVector3, rotation: { x: number; y: number; z: number; w: number }): void {
    this.root.position.copyFromFloats(position.x, position.y, position.z);
    this.root.rotationQuaternion?.copyFromFloats(rotation.x, rotation.y, rotation.z, rotation.w);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.root.dispose(false, true);
  }

  private createSeams(
    scene: Scene,
    shadowGenerator: ShadowGenerator,
    seamMaterial: StandardMaterial
  ): void {
    const seamCount = 16;
    for (let index = 0; index < seamCount; index += 1) {
      const angle = (index / seamCount) * Math.PI * 2;
      const seam = this.addShadowCaster(
        MeshBuilder.CreateSphere(`raft-seam-${index}`, { diameter: 0.1, segments: 8 }, scene),
        shadowGenerator
      );
      seam.position = new Vector3(
        Math.cos(angle) * this.config.radius * 0.97,
        0.22,
        Math.sin(angle) * this.config.radius * 0.97
      );
      seam.scaling = new Vector3(0.68, 1.25, 0.68);
      seam.material = seamMaterial;
      seam.parent = this.root;
    }

    for (let index = 0; index < 8; index += 1) {
      const angle = (index / 8) * Math.PI * 2 + Math.PI / 8;
      const strap = this.addShadowCaster(
        MeshBuilder.CreateTorus(
          `raft-strap-${index}`,
          {
            diameter: this.config.tubeThickness * 1.32,
            thickness: 0.08,
            tessellation: 16
          },
          scene
        ),
        shadowGenerator
      );
      strap.position = new Vector3(
        Math.cos(angle) * this.config.radius * 1.04,
        0.22,
        Math.sin(angle) * this.config.radius * 1.04
      );
      strap.rotation.y = -angle;
      strap.material = seamMaterial;
      strap.parent = this.root;
    }
  }

  private createHandles(
    scene: Scene,
    shadowGenerator: ShadowGenerator,
    handleMaterial: StandardMaterial
  ): void {
    for (let index = 0; index < 4; index += 1) {
      const angle = (index / 4) * Math.PI * 2;
      const handle = this.addShadowCaster(
        MeshBuilder.CreateTorus(
          `raft-handle-${index}`,
          { diameter: 0.44, thickness: 0.09, tessellation: 16 },
          scene
        ),
        shadowGenerator
      );
      handle.position = new Vector3(
        Math.cos(angle) * (this.config.radius + this.config.tubeThickness * 0.25),
        0.44,
        Math.sin(angle) * (this.config.radius + this.config.tubeThickness * 0.25)
      );
      handle.rotation.x = Math.PI / 2;
      handle.rotation.y = -angle;
      handle.material = handleMaterial;
      handle.parent = this.root;
    }
  }

  private createCenterBadge(
    scene: Scene,
    shadowGenerator: ShadowGenerator,
    trimMaterial: StandardMaterial
  ): void {
    const badge = this.addShadowCaster(
      MeshBuilder.CreateCylinder(
        'raft-center-badge',
        { diameter: 0.5, height: 0.05, tessellation: 24 },
        scene
      ),
      shadowGenerator
    );
    badge.position.y = 0.28;
    badge.material = trimMaterial;
    badge.parent = this.root;
  }

  private createRubberMaterial(
    scene: Scene,
    name: string,
    diffuse: string,
    specular: string
  ): StandardMaterial {
    const material = new StandardMaterial(name, scene);
    material.diffuseColor = Color3.FromHexString(diffuse);
    material.specularColor = Color3.FromHexString(specular).scale(0.24);
    material.specularPower = 44;
    return material;
  }

  private addShadowCaster(mesh: Mesh, shadowGenerator: ShadowGenerator): Mesh {
    shadowGenerator.addShadowCaster(mesh);
    return mesh;
  }
}
