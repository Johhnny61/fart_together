import '@babylonjs/loaders/glTF';
import {
  AnimationGroup,
  AbstractMesh,
  Color3,
  PBRMaterial,
  Scene,
  StandardMaterial,
  TransformNode
} from '@babylonjs/core';
import { sharedAssetManager, type AssetManager } from '../assets/AssetManager';
import { CHARACTER_PALETTE, type CharacterConfig } from './CharacterConfig';
import type { CharacterModelInstance, CharacterModelProvider } from './CharacterVisual';

/**
 * Loads hippo.glb once via AssetManager and creates lightweight Babylon instances for each player.
 */
export class HippoGltfProvider implements CharacterModelProvider {
  constructor(
    private readonly options: Readonly<HippoGltfProviderOptions> = DEFAULT_HIPPO_GLTF_OPTIONS,
    private readonly assets: AssetManager = sharedAssetManager
  ) {}

  async create(scene: Scene, config: CharacterConfig): Promise<CharacterModelInstance> {
    const container = await this.assets.loadContainer(this.options.url, scene);
    const entries = container.instantiateModelsToScene(
      (sourceName) => `hippo-${config.id}-${sourceName || 'node'}`,
      true
    );
    const root = new TransformNode(`hippo-glb-root-${config.id}`, scene);
    entries.rootNodes.forEach((node) => {
      node.parent = root;
    });

    this.normalize(root);
    this.applyPlayerColor(root, config.color);
    const animationGroups = entries.animationGroups;
    const clips = animationGroups.map((group) => group.start(true, 1, group.from, group.to));
    return {
      root,
      dispose: () => {
        clips.forEach((clip) => clip.stop());
        animationGroups.forEach((group) => group.dispose());
        root.dispose(false, true);
      },
      setMotion: (motion) => {
        this.setClipSpeed(animationGroups, motion === 'run' ? 1.35 : motion === 'gas' ? 1.7 : 0.8);
      }
    };
  }

  dispose(): void {
    // Container lifetime is managed centrally by AssetManager.
  }

  private normalize(root: TransformNode): void {
    const bounds = root.getHierarchyBoundingVectors(true);
    const size = bounds.max.subtract(bounds.min);
    const targetHeight = this.options.targetHeight;
    const scale = targetHeight / Math.max(size.y, 0.01);
    root.scaling.scaleInPlace(scale);
    root.computeWorldMatrix(true);

    const scaledBounds = root.getHierarchyBoundingVectors(true);
    root.position.y -= scaledBounds.min.y;
    root.rotationQuaternion = null;
    root.rotation.y = 0;
  }

  private applyPlayerColor(root: TransformNode, color: CharacterConfig['color']): void {
    const tint = Color3.FromHexString(CHARACTER_PALETTE[color]);
    root.getChildMeshes(false).forEach((mesh) => {
      this.tintMaterial(mesh, tint);
      mesh.renderOutline = true;
      mesh.outlineWidth = 0.03;
      mesh.outlineColor = Color3.Black();
    });
  }

  private tintMaterial(mesh: AbstractMesh, tint: Color3): void {
    const material = mesh.material;
    if (material instanceof PBRMaterial) {
      material.albedoColor = tint.scale(1.18);
      material.emissiveColor = tint.scale(0.24);
      return;
    }
    if (material instanceof StandardMaterial) {
      material.diffuseColor = tint.scale(1.15);
      material.emissiveColor = tint.scale(0.18);
    }
  }

  private setClipSpeed(clips: AnimationGroup[], speedRatio: number): void {
    clips.forEach((clip) => {
      clip.speedRatio = speedRatio;
    });
  }
}

export interface HippoGltfProviderOptions {
  url: string;
  /** Correction from the hippo.glb authoring forward axis to local +Z (raft centre). */
  modelYawOffset: number;
  /** Designed for four hippos around a 1.5 metre raft. */
  targetHeight: number;
}

export const DEFAULT_HIPPO_GLTF_OPTIONS: Readonly<HippoGltfProviderOptions> = {
  url: '/models/hippo.glb',
  modelYawOffset: 0,
  targetHeight: 0.92
};
