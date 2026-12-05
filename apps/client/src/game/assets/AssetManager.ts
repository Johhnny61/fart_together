import '@babylonjs/loaders/glTF';
import { LoadAssetContainerAsync, type AssetContainer, type Scene } from '@babylonjs/core';

/**
 * Centralized asset cache ensuring each GLB/texture resource is loaded once
 * and instantiated across players, levels, and scenes.
 */
export class AssetManager {
  private readonly containers = new Map<string, Promise<AssetContainer>>();
  private readonly resolved = new Map<string, AssetContainer>();

  async loadContainer(url: string, scene: Scene): Promise<AssetContainer> {
    let pending = this.containers.get(url);
    if (!pending) {
      pending = LoadAssetContainerAsync(url, scene).then((container) => {
        this.resolved.set(url, container);
        return container;
      });
      this.containers.set(url, pending);
    }
    return pending;
  }

  hasCached(url: string): boolean {
    return this.containers.has(url);
  }

  async preload(urls: readonly string[], scene: Scene): Promise<void> {
    await Promise.all(urls.map((url) => this.loadContainer(url, scene)));
  }

  dispose(): void {
    this.resolved.forEach((container) => container.dispose());
    this.resolved.clear();
    this.containers.clear();
  }
}

export const sharedAssetManager = new AssetManager();
