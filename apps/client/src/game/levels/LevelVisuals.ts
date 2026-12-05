import {
  Color3,
  MeshBuilder,
  StandardMaterial,
  TransformNode,
  Vector3,
  type Scene,
  type ShadowGenerator
} from '@babylonjs/core';
import type { LevelConfig } from '@fart-together/shared';

export class LevelVisuals {
  readonly root: TransformNode;
  private readonly checkpointMaterials: StandardMaterial[] = [];
  private readonly finishMat: StandardMaterial;

  constructor(
    level: LevelConfig,
    scene: Scene,
    shadows: ShadowGenerator
  ) {
    this.root = new TransformNode(`level-visuals-${level.id}`, scene);

    // Checkpoints with flags
    level.checkpoints.forEach((cp, index) => {
      const buoy = MeshBuilder.CreateCylinder(
        `cp-buoy-${cp.id}`,
        { diameter: 0.65, height: 2.6, tessellation: 14 },
        scene
      );
      buoy.parent = this.root;
      buoy.position = new Vector3(cp.position.x, 1.3, cp.position.z - cp.radius);
      const mat = new StandardMaterial(`cp-mat-${index}`, scene);
      mat.diffuseColor = Color3.FromHexString('#ffd166');
      mat.emissiveColor = new Color3(0.35, 0.2, 0.02);
      buoy.material = mat;
      shadows.addShadowCaster(buoy);

      const flag = MeshBuilder.CreateBox(
        `cp-flag-${cp.id}`,
        { width: 0.9, height: 0.55, depth: 0.08 },
        scene
      );
      flag.parent = buoy;
      flag.position = new Vector3(0.45, 0.95, 0);
      flag.material = mat;

      this.checkpointMaterials.push(mat);
    });

    // Finish Zone Arch
    this.finishMat = new StandardMaterial(`finish-mat-${level.id}`, scene);
    this.finishMat.diffuseColor = Color3.FromHexString('#06d6a0');
    this.finishMat.emissiveColor = new Color3(0.05, 0.45, 0.25);

    for (const sign of [-1, 1]) {
      const pillar = MeshBuilder.CreateCylinder(
        `finish-pillar-${sign}`,
        { diameter: 0.7, height: 4.5, tessellation: 12 },
        scene
      );
      pillar.parent = this.root;
      pillar.position = new Vector3(
        level.finishZone.position.x,
        2.25,
        level.finishZone.position.z + sign * (level.finishZone.depth * 0.5)
      );
      pillar.material = this.finishMat;
      shadows.addShadowCaster(pillar);
    }

    const banner = MeshBuilder.CreateBox(
      `finish-banner-${level.id}`,
      { width: 0.5, height: 0.9, depth: level.finishZone.depth + 0.8 },
      scene
    );
    banner.parent = this.root;
    banner.position = new Vector3(level.finishZone.position.x, 4.3, level.finishZone.position.z);
    banner.material = this.finishMat;
  }

  updateCheckpointProgress(activeCheckpointIndex: number, elapsedSeconds: number): void {
    this.checkpointMaterials.forEach((mat, index) => {
      if (index < activeCheckpointIndex) {
        mat.diffuseColor = Color3.FromHexString('#06d6a0');
        mat.emissiveColor = new Color3(0.05, 0.45, 0.25);
      } else {
        const pulse = 0.25 + Math.sin(elapsedSeconds * 3 + index) * 0.1;
        mat.diffuseColor = Color3.FromHexString('#ffd166');
        mat.emissiveColor = new Color3(pulse, pulse * 0.6, 0.02);
      }
    });
  }

  dispose(): void {
    this.root.dispose(false, true);
  }
}
