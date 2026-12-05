import {
  Color3,
  DynamicTexture,
  Mesh,
  MeshBuilder,
  StandardMaterial,
  Texture,
  TransformNode,
  Vector3,
  type Scene,
  type ShadowGenerator
} from '@babylonjs/core';
import type { LevelConfig, TrackSegmentConfig } from '@fart-together/shared';

interface CrossSection {
  left: Vector3;
  right: Vector3;
  underLeft: Vector3;
  underRight: Vector3;
  edgeType: 'walled' | 'open_drop' | 'jump_gap';
}

function buildCrossSections(segments: readonly TrackSegmentConfig[]): CrossSection[] {
  if (segments.length === 0) return [];
  const sections: CrossSection[] = [];

  for (let i = 0; i <= segments.length; i += 1) {
    const seg = i < segments.length ? segments[i]! : segments[segments.length - 1]!;
    const prev = i > 0 ? segments[i - 1]! : seg;
    const pos = i < segments.length ? seg.from : seg.to;
    const dx = i < segments.length ? seg.to.x - seg.from.x : prev.to.x - prev.from.x;
    const dz = i < segments.length ? seg.to.z - seg.from.z : prev.to.z - prev.from.z;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    const halfW = seg.width * 0.5;
    const edgeType = seg.edgeType ?? 'walled';

    sections.push({
      left: new Vector3(pos.x + nx * halfW, pos.y, pos.z + nz * halfW),
      right: new Vector3(pos.x - nx * halfW, pos.y, pos.z - nz * halfW),
      underLeft: new Vector3(pos.x + nx * (halfW + 0.6), pos.y - 1.3, pos.z + nz * (halfW + 0.6)),
      underRight: new Vector3(pos.x - nx * (halfW + 0.6), pos.y - 1.3, pos.z - nz * (halfW + 0.6)),
      edgeType
    });
  }
  return sections;
}

export class LevelVisuals {
  readonly root: TransformNode;
  private readonly checkpointMaterials: StandardMaterial[] = [];
  private readonly finishMat: StandardMaterial;
  private readonly waterFlowTexture?: DynamicTexture;

  constructor(
    level: LevelConfig,
    scene: Scene,
    shadows: ShadowGenerator
  ) {
    this.root = new TransformNode(`level-visuals-${level.id}`, scene);

    const waterMat = new StandardMaterial(`aqueduct-water-${level.id}`, scene);
    waterMat.diffuseColor = Color3.FromHexString('#29c5ff');
    waterMat.emissiveColor = new Color3(0.06, 0.32, 0.48);
    waterMat.specularColor = new Color3(0.95, 0.99, 1);
    waterMat.specularPower = 96;
    waterMat.backFaceCulling = false;

    if (typeof document !== 'undefined') {
      const tex = new DynamicTexture(`aqueduct-flow-${level.id}`, { width: 256, height: 256 }, scene, true);
      const ctx = tex.getContext() as CanvasRenderingContext2D;
      const grad = ctx.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0, '#1ab5ff');
      grad.addColorStop(0.5, '#3fd6ff');
      grad.addColorStop(1, '#1ab5ff');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.52)';
      ctx.lineWidth = 4;
      for (let row = 0; row < 8; row += 1) {
        const baseY = row * 32 + 16;
        ctx.beginPath();
        for (let x = 0; x <= 256; x += 16) {
          const y = baseY + Math.sin((x / 256) * Math.PI * 4 + row) * 6;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      tex.update();
      tex.wrapU = Texture.WRAP_ADDRESSMODE;
      tex.wrapV = Texture.WRAP_ADDRESSMODE;
      tex.uScale = 14;
      tex.vScale = 3;
      waterMat.diffuseTexture = tex;
      this.waterFlowTexture = tex;
    }

    const hullMat = new StandardMaterial(`aqueduct-hull-${level.id}`, scene);
    hullMat.diffuseColor = Color3.FromHexString('#d97843');
    hullMat.emissiveColor = new Color3(0.14, 0.05, 0.01);
    hullMat.backFaceCulling = false;

    const bumperMat = new StandardMaterial(`aqueduct-bumper-${level.id}`, scene);
    bumperMat.diffuseColor = Color3.FromHexString('#52c44d');
    bumperMat.emissiveColor = new Color3(0.06, 0.22, 0.05);

    const sections = buildCrossSections(level.trackGeometry.segments);
    if (sections.length >= 2) {
      // Split water & trough ribbons across jump_gap runs so gaps are visually open!
      let runStart = -1;
      for (let i = 0; i <= level.trackGeometry.segments.length; i += 1) {
        const isGap = i === level.trackGeometry.segments.length || level.trackGeometry.segments[i]!.edgeType === 'jump_gap';
        if (!isGap && runStart === -1) {
          runStart = i;
        } else if (isGap && runStart !== -1) {
          const slice = sections.slice(runStart, i + 1);
          if (slice.length >= 2) {
            const waterRibbon = MeshBuilder.CreateRibbon(
              `aqueduct-water-ribbon-${level.id}-${runStart}`,
              {
                pathArray: [
                  slice.map((s) => s.left),
                  slice.map((s) => s.right)
                ],
                sideOrientation: Mesh.DOUBLESIDE
              },
              scene
            );
            waterRibbon.parent = this.root;
            waterRibbon.material = waterMat;
            waterRibbon.receiveShadows = true;
            this.finalizeTrackMesh(waterRibbon);

            const troughRibbon = MeshBuilder.CreateRibbon(
              `aqueduct-trough-ribbon-${level.id}-${runStart}`,
              {
                pathArray: [
                  slice.map((s) => s.left.add(new Vector3(0, -0.1, 0))),
                  slice.map((s) => s.underLeft),
                  slice.map((s) => s.underRight),
                  slice.map((s) => s.right.add(new Vector3(0, -0.1, 0)))
                ],
                sideOrientation: Mesh.DOUBLESIDE
              },
              scene
            );
            troughRibbon.parent = this.root;
            troughRibbon.material = hullMat;
            this.finalizeTrackMesh(troughRibbon);
          }
          runStart = -1;
        }
      }

      // Seamless continuous green tubular bumpers & orange base on 'walled' runs
      this.buildWalledRails(level.id, sections, scene, bumperMat, hullMat, shadows);
    }

    // Light non-blocking start flags on the left & right edges
    this.buildStartFlags(level, scene, shadows);

    // Checkpoints: 3 arches with flags that turn green when passed
    level.checkpoints.forEach((cp, index) => {
      const mat = new StandardMaterial(`cp-mat-${index}`, scene);
      mat.diffuseColor = Color3.FromHexString('#ff4d5a');
      mat.emissiveColor = new Color3(0.38, 0.06, 0.08);
      const archSpan = 9.5;
      const archRoot = new TransformNode(`cp-arch-${cp.id}`, scene);
      archRoot.parent = this.root;
      archRoot.position = new Vector3(cp.position.x, cp.position.y, cp.position.z);

      for (const sign of [-1, 1]) {
        const pillar = MeshBuilder.CreateCylinder(
          `cp-pillar-${cp.id}-${sign}`,
          { diameter: 0.5, height: 4.2, tessellation: 10 },
          scene
        );
        pillar.parent = archRoot;
        pillar.position = new Vector3(0, 2.1, sign * (archSpan * 0.5));
        pillar.material = mat;
        shadows.addShadowCaster(pillar);

        const flag = MeshBuilder.CreateBox(
          `cp-flag-${cp.id}-${sign}`,
          { width: 0.9, height: 0.55, depth: 0.08 },
          scene
        );
        flag.parent = pillar;
        flag.position = new Vector3(0.45, 1.5, 0);
        flag.material = mat;
      }

      const banner = MeshBuilder.CreateBox(
        `cp-banner-${cp.id}`,
        { width: 0.45, height: 0.7, depth: archSpan + 0.6 },
        scene
      );
      banner.parent = archRoot;
      banner.position = new Vector3(0, 4.1, 0);
      banner.material = mat;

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
        level.finishZone.position.y + 2.25,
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
    banner.position = new Vector3(
      level.finishZone.position.x,
      level.finishZone.position.y + 4.3,
      level.finishZone.position.z
    );
    banner.material = this.finishMat;
  }

  private buildWalledRails(
    levelId: string,
    sections: CrossSection[],
    scene: Scene,
    bumperMat: StandardMaterial,
    hullMat: StandardMaterial,
    shadows: ShadowGenerator
  ): void {
    let runStart = -1;
    for (let i = 0; i <= sections.length; i += 1) {
      const isWalled = i < sections.length && sections[i]!.edgeType === 'walled';
      if (isWalled && runStart === -1) {
        runStart = i;
      } else if (!isWalled && runStart !== -1) {
        const end = Math.min(i, sections.length - 1);
        if (end - runStart >= 1) {
          const slice = sections.slice(runStart, end + 1);
          for (const side of ['left', 'right'] as const) {
            const path = slice.map((s) => s[side].add(new Vector3(0, 0.85, 0)));
            const tube = MeshBuilder.CreateTube(
              `${levelId}-rail-${side}-${runStart}`,
              { path, radius: 0.62, tessellation: 10, cap: Mesh.CAP_ALL },
              scene
            );
            tube.parent = this.root;
            tube.material = bumperMat;
            shadows.addShadowCaster(tube);
            this.finalizeTrackMesh(tube);

            const basePath = slice.map((s) => s[side].add(new Vector3(0, 0.15, 0)));
            const baseTube = MeshBuilder.CreateTube(
              `${levelId}-rail-base-${side}-${runStart}`,
              { path: basePath, radius: 0.68, tessellation: 8, cap: Mesh.CAP_ALL },
              scene
            );
            baseTube.parent = this.root;
            baseTube.material = hullMat;
            this.finalizeTrackMesh(baseTube);
          }
        }
        runStart = -1;
      }
    }
  }

  private buildStartFlags(level: LevelConfig, scene: Scene, shadows: ShadowGenerator): void {
    const firstSeg = level.trackGeometry.segments[0];
    if (!firstSeg) return;
    const halfW = firstSeg.width * 0.5 + 0.5;
    const postMat = new StandardMaterial(`start-post-${level.id}`, scene);
    postMat.diffuseColor = Color3.FromHexString('#fff6cb');
    const flagMat = new StandardMaterial(`start-flag-${level.id}`, scene);
    flagMat.diffuseColor = Color3.FromHexString('#ff9f1c');
    flagMat.emissiveColor = new Color3(0.35, 0.15, 0.02);

    for (const sign of [-1, 1]) {
      const post = MeshBuilder.CreateCylinder(
        `start-post-${sign}`,
        { diameter: 0.28, height: 3.0, tessellation: 10 },
        scene
      );
      post.parent = this.root;
      post.position = new Vector3(
        level.startPosition.x,
        level.startPosition.y + 1.0,
        level.startPosition.z + sign * halfW
      );
      post.material = postMat;
      shadows.addShadowCaster(post);

      const pennant = MeshBuilder.CreateBox(
        `start-pennant-${sign}`,
        { width: 0.9, height: 0.45, depth: 0.06 },
        scene
      );
      pennant.parent = post;
      pennant.position = new Vector3(0.45, 1.2, 0);
      pennant.material = flagMat;
    }
  }

  updateCheckpointProgress(activeCheckpointIndex: number, elapsedSeconds: number): void {
    if (this.waterFlowTexture) {
      this.waterFlowTexture.uOffset = -(elapsedSeconds * 0.85) % 1;
    }
    this.checkpointMaterials.forEach((mat, index) => {
      if (index < activeCheckpointIndex) {
        mat.diffuseColor = Color3.FromHexString('#06d6a0');
        mat.emissiveColor = new Color3(0.05, 0.45, 0.25);
      } else {
        const pulse = 0.28 + Math.sin(elapsedSeconds * 3 + index) * 0.1;
        mat.diffuseColor = Color3.FromHexString('#ff4d5a');
        mat.emissiveColor = new Color3(pulse, 0.05, 0.06);
      }
    });
  }

  private finalizeTrackMesh(mesh: Mesh): void {
    mesh.refreshBoundingInfo(true);
    mesh.alwaysSelectAsActiveMesh = true;
  }

  dispose(): void {
    this.waterFlowTexture?.dispose();
    this.root.dispose(false, true);
  }
}
