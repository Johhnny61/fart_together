import type {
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
    difficulty: def.difficulty,
    medalTimes: def.medalTimes
  };
}
