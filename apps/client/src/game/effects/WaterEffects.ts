import {
  Color3,
  Mesh,
  MeshBuilder,
  StandardMaterial,
  TransformNode,
  Vector3,
  type Scene
} from '@babylonjs/core';

export class WaterEffects {
  readonly root: TransformNode;
  private readonly foamRing: Mesh;
  private readonly wakeRings: Mesh[] = [];
  private readonly wakeTrail: Mesh[] = [];
  private readonly splashDrops: Mesh[] = [];
  private readonly ringMaterial: StandardMaterial;
  private readonly foamMaterial: StandardMaterial;
  private readonly splashMaterial: StandardMaterial;
  private elapsed = 0;
  private burstRemaining = 0;
  private trailIndex = 0;
  private trailTimer = 0;

  constructor(private readonly scene: Scene) {
    this.root = new TransformNode('water-effects', scene);

    this.foamMaterial = new StandardMaterial('foam-ring-mat', scene);
    this.foamMaterial.diffuseColor = new Color3(0.95, 0.99, 1);
    this.foamMaterial.emissiveColor = new Color3(0.7, 0.9, 0.98);
    this.foamMaterial.alpha = 0.72;

    this.foamRing = MeshBuilder.CreateTorus(
      'raft-foam-ring',
      { diameter: 3.35, thickness: 0.14, tessellation: 32 },
      scene
    );
    this.foamRing.parent = this.root;
    this.foamRing.position.y = 0.08;
    this.foamRing.material = this.foamMaterial;

    this.ringMaterial = new StandardMaterial('wake-ring-mat', scene);
    this.ringMaterial.diffuseColor = new Color3(0.85, 0.98, 1);
    this.ringMaterial.emissiveColor = new Color3(0.35, 0.78, 0.92);
    this.ringMaterial.alpha = 0.52;

    for (let i = 0; i < 3; i += 1) {
      const ring = MeshBuilder.CreateTorus(
        `wake-ring-${i}`,
        { diameter: 3.5, thickness: 0.09, tessellation: 28 },
        scene
      );
      ring.parent = this.root;
      ring.position.y = 0.06;
      ring.material = this.ringMaterial;
      this.wakeRings.push(ring);
    }

    for (let i = 0; i < 6; i += 1) {
      const trail = MeshBuilder.CreateDisc(
        `wake-trail-${i}`,
        { radius: 0.85, tessellation: 16 },
        scene
      );
      trail.rotation.x = Math.PI / 2;
      trail.position.y = 0.04;
      trail.material = this.ringMaterial;
      trail.isVisible = false;
      this.wakeTrail.push(trail);
    }

    this.splashMaterial = new StandardMaterial('splash-drop-mat', scene);
    this.splashMaterial.diffuseColor = new Color3(0.8, 0.97, 1);
    this.splashMaterial.emissiveColor = new Color3(0.2, 0.65, 0.85);
    this.splashMaterial.alpha = 0.8;

    for (let i = 0; i < 8; i += 1) {
      const drop = MeshBuilder.CreateSphere(
        `splash-drop-${i}`,
        { diameter: 0.22, segments: 8 },
        scene
      );
      drop.parent = this.root;
      drop.material = this.splashMaterial;
      drop.setEnabled(false);
      this.splashDrops.push(drop);
    }
  }

  triggerCollisionSplash(): void {
    this.burstRemaining = 0.55;
  }

  update(deltaSeconds: number, raftPos: { x: number; z: number }, speed: number): void {
    this.elapsed += deltaSeconds;
    this.root.position.set(raftPos.x, 0, raftPos.z);

    const foamPulse = 1 + Math.sin(this.elapsed * 4.5) * 0.035;
    this.foamRing.scaling.set(foamPulse, 1, foamPulse);

    const speedFactor = Math.min(speed / 4.5, 1.4);
    this.wakeRings.forEach((ring, index) => {
      const phase = (this.elapsed * (0.7 + speedFactor * 0.9) + index / this.wakeRings.length) % 1;
      const scale = 0.85 + phase * (0.55 + speedFactor * 0.45);
      ring.scaling.set(scale, 1, scale);
      ring.isVisible = speedFactor > 0.08 || index === 0;
    });

    this.trailTimer += deltaSeconds;
    if (speed > 0.4 && this.trailTimer >= 0.09) {
      this.trailTimer = 0;
      const trail = this.wakeTrail[this.trailIndex % this.wakeTrail.length]!;
      this.trailIndex += 1;
      trail.position.set(raftPos.x, 0.04, raftPos.z);
      trail.scaling.set(1, 1, 1);
      trail.isVisible = true;
    }
    this.wakeTrail.forEach((trail) => {
      if (!trail.isVisible) return;
      const nextScale = trail.scaling.x + deltaSeconds * 0.9;
      if (nextScale > 1.8) {
        trail.isVisible = false;
      } else {
        trail.scaling.set(nextScale, nextScale, 1);
      }
    });

    if (this.burstRemaining > 0) {
      this.burstRemaining = Math.max(0, this.burstRemaining - deltaSeconds);
      const t = 1 - this.burstRemaining / 0.55;
      this.splashDrops.forEach((drop, i) => {
        const angle = (i / this.splashDrops.length) * Math.PI * 2;
        const radius = 1.4 + t * 1.6;
        drop.setEnabled(true);
        drop.position.set(
          Math.cos(angle) * radius,
          0.3 + Math.sin(t * Math.PI) * 1.1,
          Math.sin(angle) * radius
        );
      });
    } else {
      this.splashDrops.forEach((drop) => drop.setEnabled(false));
    }
  }

  dispose(): void {
    this.wakeTrail.forEach((trail) => trail.dispose());
    this.root.dispose(false, true);
  }
}
