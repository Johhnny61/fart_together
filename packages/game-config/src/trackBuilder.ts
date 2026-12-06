import type {
  CanyonMesaConfig,
  CheckpointConfig,
  DifficultyConfig,
  FinishZoneConfig,
  LevelConfig,
  MedalTimesConfig,
  ObstacleConfig,
  TrackSegmentConfig,
  TrackWaypoint
} from '@fart-together/shared';

export interface LevelDefinition {
  id: string;
  name: string;
  description: string;
  waypoints: readonly TrackWaypoint[];
  checkpoints: readonly CheckpointConfig[];
  finishZone: FinishZoneConfig;
  obstacles: readonly ObstacleConfig[];
  difficulty: DifficultyConfig;
  medalTimes?: MedalTimesConfig;
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

export function sampleSplineWaypoints(
  waypoints: readonly TrackWaypoint[],
  samplesPerSegment = 5
): TrackWaypoint[] {
  if (waypoints.length < 2) return [...waypoints];
  const result: TrackWaypoint[] = [];
  for (let i = 0; i < waypoints.length - 1; i += 1) {
    const p0 = waypoints[Math.max(0, i - 1)]!;
    const p1 = waypoints[i]!;
    const p2 = waypoints[i + 1]!;
    const p3 = waypoints[Math.min(waypoints.length - 1, i + 2)]!;
    const y0 = p0.y ?? 0;
    const y1 = p1.y ?? 0;
    const y2 = p2.y ?? 0;
    const y3 = p3.y ?? 0;

    for (let s = 0; s < samplesPerSegment; s += 1) {
      const t = s / samplesPerSegment;
      result.push({
        x: catmullRom(p0.x, p1.x, p2.x, p3.x, t),
        y: catmullRom(y0, y1, y2, y3, t),
        z: catmullRom(p0.z, p1.z, p2.z, p3.z, t),
        width: p1.width + (p2.width - p1.width) * t,
        edgeType: p1.edgeType ?? 'walled'
      });
    }
  }
  const last = waypoints[waypoints.length - 1]!;
  result.push({
    x: last.x,
    y: last.y ?? 0,
    z: last.z,
    width: last.width,
    edgeType: last.edgeType ?? 'walled'
  });
  return result;
}

export function buildTrackLevel(def: LevelDefinition): LevelConfig {
  const sampled = sampleSplineWaypoints(def.waypoints, 5);
  const segments: TrackSegmentConfig[] = [];
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;

  for (let i = 0; i < sampled.length; i += 1) {
    const wp = sampled[i]!;
    const wy = wp.y ?? 0;
    minX = Math.min(minX, wp.x - wp.width - 14);
    maxX = Math.max(maxX, wp.x + wp.width + 14);
    minZ = Math.min(minZ, wp.z - wp.width - 14);
    maxZ = Math.max(maxZ, wp.z + wp.width + 14);
    minY = Math.min(minY, wy);
    if (i < sampled.length - 1) {
      const next = sampled[i + 1]!;
      segments.push({
        from: { x: wp.x, y: wy, z: wp.z },
        to: { x: next.x, y: next.y ?? 0, z: next.z },
        width: (wp.width + next.width) * 0.5,
        edgeType: wp.edgeType ?? 'walled'
      });
    }
  }

  const start = def.waypoints[0] ?? { x: 0, y: 0, z: 0, width: 12 };
  const mesas = generateCanyonMesas(def.id, segments);

  return {
    id: def.id,
    name: def.name,
    description: def.description,
    startPosition: { x: start.x, y: (start.y ?? 0) + 0.78, z: start.z },
    trackGeometry: { segments },
    bounds: { minX, maxX, minZ, maxZ, minY: minY - 6 },
    checkpoints: def.checkpoints,
    finishZone: def.finishZone,
    obstacles: [...def.obstacles],
    mesas,
    difficulty: def.difficulty,
    medalTimes: def.medalTimes
  };
}

function pointToSegmentDistXZ(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

function isMesaClearOfTrack(
  mx: number,
  mz: number,
  rockRadius: number,
  segments: readonly TrackSegmentConfig[]
): boolean {
  const effectiveRadius = rockRadius * 1.04;
  for (const seg of segments) {
    const dist = pointToSegmentDistXZ(mx, mz, seg.from.x, seg.from.z, seg.to.x, seg.to.z);
    if (dist <= seg.width * 0.5 + effectiveRadius + 6) {
      return false;
    }
  }
  return true;
}

function generateCanyonMesas(
  levelId: string,
  segments: readonly TrackSegmentConfig[]
): CanyonMesaConfig[] {
  if (segments.length === 0) return [];
  const mesas: CanyonMesaConfig[] = [];
  const step = Math.max(4, Math.floor(segments.length / 7));

  for (let i = 1; i < segments.length; i += step) {
    const seg = segments[i]!;
    const dx = seg.to.x - seg.from.x;
    const dz = seg.to.z - seg.from.z;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    const side = mesas.length % 2 === 0 ? 1 : -1;
    const radius = 10 + (mesas.length % 4) * 1.5;
    const height = 22 + (mesas.length % 3) * 4;
    const baseOffset = seg.width * 0.5 + radius * 1.04 + 10;

    for (let attempt = 0; attempt < 4; attempt += 1) {
      const offset = baseOffset + attempt * 6;
      const mx = seg.from.x + nx * side * offset;
      const mz = seg.from.z + nz * side * offset;
      if (!isMesaClearOfTrack(mx, mz, radius, segments)) continue;

      const overlapsOther = mesas.some(
        (m) => Math.hypot(m.position.x - mx, m.position.z - mz) < (m.radius + radius) * 1.15
      );
      if (overlapsOther) continue;

      mesas.push({
        id: `${levelId}-mesa-${mesas.length}`,
        position: { x: mx, y: seg.from.y - height + 4, z: mz },
        radius,
        height
      });
      break;
    }
  }

  return mesas;
}
