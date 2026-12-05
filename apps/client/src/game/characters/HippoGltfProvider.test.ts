import { describe, expect, it } from 'vitest';
import { DEFAULT_HIPPO_GLTF_OPTIONS } from './HippoGltfProvider';

describe('hippo GLB configuration', () => {
  it('uses a radial-forward correction and a compact four-player scale', () => {
    expect(DEFAULT_HIPPO_GLTF_OPTIONS.modelYawOffset).toBe(0);
    expect(DEFAULT_HIPPO_GLTF_OPTIONS.targetHeight).toBeLessThan(1.0);
  });
});
