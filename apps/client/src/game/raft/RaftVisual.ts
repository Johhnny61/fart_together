import {
  Color3,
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
      '#ffe6a3',
      '#ffffff'
    );
    deckMaterial.specularPower = 56;
    const tubeMaterial = this.createRubberMaterial(
      scene,
      'raft-tube-material',
      '#ff6a55',
      '#b8284a'
    );
    tubeMaterial.specularPower = 88;
    const trimMaterial = this.createRubberMaterial(
      scene,
      'raft-trim-material',
      '#ffcb45',
      '#ec7d27'
    );
    const seamMaterial = this.createRubberMaterial(
      scene,
      'raft-seam-material',
      '#a72749',
      '#551e45'
    );
    const handleMaterial = this.createRubberMaterial(
      scene,
      'raft-handle-material',
      '#38b7c9',
      '#116f90'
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
          thickness: this.config.tubeThickness,
          tessellation: 48
        },
        scene
      ),
      shadowGenerator
    );
    tube.position.y = 0.2;
    tube.material = tubeMaterial;
    tube.parent = this.root;

    const trim = this.addShadowCaster(
      MeshBuilder.CreateTorus(
        'raft-safety-trim',
        {
          diameter: this.config.radius * 2.18,
          thickness: 0.105,
          tessellation: 48
        },
        scene
      ),
      shadowGenerator
    );
    trim.position.y = 0.38;
    trim.material = trimMaterial;
    trim.parent = this.root;

    this.createSeams(scene, shadowGenerator, seamMaterial);
    this.createHandles(scene, shadowGenerator, handleMaterial);
    this.createCenterBadge(scene, shadowGenerator, trimMaterial);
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

    for (let index = 0; index < 4; index += 1) {
      const angle = (index / 4) * Math.PI * 2 + Math.PI / 4;
      const band = this.addShadowCaster(
        MeshBuilder.CreateBox(
          `raft-panel-band-${index}`,
          { width: 0.08, height: 0.12, depth: this.config.tubeThickness * 1.42 },
          scene
        ),
        shadowGenerator
      );
      band.position = new Vector3(
        Math.cos(angle) * this.config.radius * 1.05,
        0.18,
        Math.sin(angle) * this.config.radius * 1.05
      );
      band.rotation.y = -angle;
      band.material = seamMaterial;
      band.parent = this.root;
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
          { diameter: 0.38, thickness: 0.07, tessellation: 16 },
          scene
        ),
        shadowGenerator
      );
      handle.position = new Vector3(
        Math.cos(angle) * this.config.radius * 0.72,
        0.39,
        Math.sin(angle) * this.config.radius * 0.72
      );
      handle.rotation.x = Math.PI / 2;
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
