import type { LevelConfig } from '@fart-together/shared';

export const LEVELS: readonly LevelConfig[] = [
  {
    id: 'training',
    name: 'Training',
    description: 'Straight acceleration, S-bend bottleneck, wide spinner basin, and finish corridor.',
    startPosition: { x: 0, y: 0.78, z: 0 },
    trackGeometry: {
      segments: [
        { from: { x: -4, y: 0, z: 0 }, to: { x: 14, y: 0, z: 0 }, width: 13 },
        { from: { x: 14, y: 0, z: 0 }, to: { x: 26, y: 0, z: -5 }, width: 11 },
        { from: { x: 26, y: 0, z: -5 }, to: { x: 42, y: 0, z: 0 }, width: 14 },
        { from: { x: 42, y: 0, z: 0 }, to: { x: 56, y: 0, z: 0 }, width: 11 }
      ]
    },
    bounds: { minX: -12, maxX: 62, minZ: -16, maxZ: 14 },
    checkpoints: [
      { id: 'cp-1', position: { x: 14, y: 0.78, z: 0 }, radius: 2.4 },
      { id: 'cp-2', position: { x: 34, y: 0.78, z: -2.5 }, radius: 2.4 }
    ],
    finishZone: { position: { x: 52, y: 0.78, z: 0 }, width: 6, depth: 10, radius: 3.2 },
    obstacles: [
      // Enclosed riverbank walls guiding the raft along the course
      { id: 'tr-bank-start', type: 'safe_wall', position: { x: -5.5, y: 0.9, z: 0 }, size: { width: 1.2, height: 1.8, depth: 14 }, restitution: 0.78 },
      { id: 'tr-bank-n1', type: 'safe_wall', position: { x: 6, y: 0.9, z: -6.8 }, size: { width: 22, height: 1.8, depth: 1.2 }, restitution: 0.78 },
      { id: 'tr-bank-s1', type: 'safe_wall', position: { x: 6, y: 0.9, z: 6.8 }, size: { width: 22, height: 1.8, depth: 1.2 }, restitution: 0.78 },
      { id: 'tr-bank-n2', type: 'safe_wall', position: { x: 21, y: 0.9, z: -9.5 }, size: { width: 16, height: 1.8, depth: 1.2 }, rotationY: -0.35, restitution: 0.78 },
      { id: 'tr-bank-s2', type: 'safe_wall', position: { x: 20, y: 0.9, z: 2.2 }, size: { width: 14, height: 1.8, depth: 1.2 }, rotationY: -0.35, restitution: 0.78 },
      { id: 'tr-bank-n3', type: 'safe_wall', position: { x: 40, y: 0.9, z: -8.5 }, size: { width: 28, height: 1.8, depth: 1.2 }, restitution: 0.78 },
      { id: 'tr-bank-s3', type: 'safe_wall', position: { x: 40, y: 0.9, z: 6.5 }, size: { width: 28, height: 1.8, depth: 1.2 }, restitution: 0.78 },
      { id: 'tr-boost-1', type: 'booster', position: { x: 6, y: 0.25, z: 0 }, size: { width: 2.8, height: 0.6, depth: 2.8 }, direction: { x: 1, z: 0 }, impulse: 48 },
      { id: 'tr-rock-1', type: 'rock', position: { x: 18, y: 0.78, z: -1.5 }, radius: 1.25, height: 1.7 },
      { id: 'tr-spin-1', type: 'spinner', position: { x: 35, y: 0.78, z: -1.0 }, armLength: 3.8, armThickness: 0.48, height: 1.2, angularSpeed: 1.4, lethal: false }
    ],
    difficulty: { level: 1, label: 'easy', hazardSpeedMultiplier: 1.0, respawnDelayMs: 1000 }
  },
  {
    id: 'sharp-turns',
    name: 'Sharp Turns',
    description: 'Navigate tight S-bends around island rocks and spiked corners.',
    startPosition: { x: 0, y: 0.78, z: 0 },
    trackGeometry: {
      segments: [
        { from: { x: -2, y: 0, z: 0 }, to: { x: 14, y: 0, z: -8 }, width: 12 },
        { from: { x: 14, y: 0, z: -8 }, to: { x: 30, y: 0, z: 6 }, width: 12 }
      ]
    },
    bounds: { minX: -10, maxX: 40, minZ: -16, maxZ: 16 },
    checkpoints: [
      { id: 'cp-1', position: { x: 14, y: 0.78, z: -7 }, radius: 2.2 },
      { id: 'cp-2', position: { x: 24, y: 0.78, z: 2 }, radius: 2.2 }
    ],
    finishZone: { position: { x: 33, y: 0.78, z: 6 }, width: 6, depth: 7, radius: 3.0 },
    obstacles: [
      { id: 'st-safe-1', type: 'safe_wall', position: { x: 7, y: 0.78, z: 4.5 }, size: { width: 12, height: 1.4, depth: 0.9 }, rotationY: -0.45, restitution: 0.9 },
      { id: 'st-spike-1', type: 'spike_wall', position: { x: 14, y: 0.78, z: -12.5 }, size: { width: 6, height: 1.5, depth: 1.0 } },
      { id: 'st-rock-1', type: 'rock', position: { x: 20, y: 0.78, z: -2 }, radius: 1.4, height: 1.8 },
      { id: 'st-boost-1', type: 'booster', position: { x: 18, y: 0.25, z: -4 }, size: { width: 2.2, height: 0.6, depth: 2.2 }, direction: { x: 1, z: 0.7 }, impulse: 45 }
    ],
    difficulty: { level: 2, label: 'medium', hazardSpeedMultiplier: 1.1, respawnDelayMs: 1100 }
  },
  {
    id: 'gates',
    name: 'Gates',
    description: 'Time your gas bursts through rhythmic sliding water gates.',
    startPosition: { x: 0, y: 0.78, z: 0 },
    trackGeometry: {
      segments: [{ from: { x: -4, y: 0, z: 0 }, to: { x: 38, y: 0, z: 0 }, width: 12 }]
    },
    bounds: { minX: -10, maxX: 44, minZ: -12, maxZ: 12 },
    checkpoints: [
      { id: 'cp-1', position: { x: 15, y: 0.78, z: 0 }, radius: 2.2 },
      { id: 'cp-2', position: { x: 27, y: 0.78, z: 0 }, radius: 2.2 }
    ],
    finishZone: { position: { x: 36, y: 0.78, z: 0 }, width: 6, depth: 8, radius: 3.0 },
    obstacles: [
      { id: 'gt-gate-1', type: 'moving_gates', position: { x: 8, y: 0.78, z: 0 }, width: 0.9, height: 1.6, depth: 4.5, openGap: 4.4, cycleSeconds: 3.6, phaseOffset: 0, lethalWhenClosed: false },
      { id: 'gt-gate-2', type: 'moving_gates', position: { x: 21, y: 0.78, z: 0 }, width: 0.9, height: 1.6, depth: 4.5, openGap: 4.2, cycleSeconds: 3.2, phaseOffset: 1.6, lethalWhenClosed: true },
      { id: 'gt-gate-3', type: 'moving_gates', position: { x: 31, y: 0.78, z: 0 }, width: 0.9, height: 1.6, depth: 4.5, openGap: 4.0, cycleSeconds: 2.8, phaseOffset: 0.8, lethalWhenClosed: true },
      { id: 'gt-safe-n', type: 'safe_wall', position: { x: 18, y: 0.78, z: -6.2 }, size: { width: 34, height: 1.4, depth: 0.8 }, restitution: 0.85 },
      { id: 'gt-safe-s', type: 'safe_wall', position: { x: 18, y: 0.78, z: 6.2 }, size: { width: 34, height: 1.4, depth: 0.8 }, restitution: 0.85 }
    ],
    difficulty: { level: 3, label: 'medium', hazardSpeedMultiplier: 1.2, respawnDelayMs: 1200 }
  },
  {
    id: 'spinners',
    name: 'Spinners',
    description: 'Dodge rotating spiked crosses and swinging wrecking pendulums.',
    startPosition: { x: 0, y: 0.78, z: 0 },
    trackGeometry: {
      segments: [{ from: { x: -4, y: 0, z: 0 }, to: { x: 40, y: 0, z: 0 }, width: 14 }]
    },
    bounds: { minX: -10, maxX: 46, minZ: -14, maxZ: 14 },
    checkpoints: [
      { id: 'cp-1', position: { x: 16, y: 0.78, z: 0 }, radius: 2.2 },
      { id: 'cp-2', position: { x: 29, y: 0.78, z: 0 }, radius: 2.2 }
    ],
    finishZone: { position: { x: 39, y: 0.78, z: 0 }, width: 6, depth: 8, radius: 3.0 },
    obstacles: [
      { id: 'sp-spin-1', type: 'spinner', position: { x: 9, y: 0.78, z: -1.5 }, armLength: 3.8, armThickness: 0.45, height: 1.2, angularSpeed: 1.6, lethal: true },
      { id: 'sp-spin-2', type: 'spinner', position: { x: 22, y: 0.78, z: 1.5 }, armLength: 4.0, armThickness: 0.45, height: 1.2, angularSpeed: -2.0, lethal: true },
      { id: 'sp-pend-1', type: 'pendulum', position: { x: 33, y: 4.2, z: 0 }, length: 3.4, bobRadius: 0.85, maxAngleRad: 0.85, frequencyHz: 0.5, phaseOffset: 0, lethal: true },
      { id: 'sp-rock-1', type: 'rock', position: { x: 14, y: 0.78, z: 4.2 }, radius: 1.25, height: 1.7 }
    ],
    difficulty: { level: 4, label: 'hard', hazardSpeedMultiplier: 1.3, respawnDelayMs: 1200 }
  },
  {
    id: 'chaos',
    name: 'Chaos',
    description: 'Every hazard combined: spike walls, gates, spinners, pendulums, boosters, and water slides.',
    startPosition: { x: 0, y: 0.78, z: 0 },
    trackGeometry: {
      segments: [{ from: { x: -4, y: 0, z: 0 }, to: { x: 46, y: 0, z: 0 }, width: 15 }]
    },
    bounds: { minX: -12, maxX: 52, minZ: -15, maxZ: 15 },
    checkpoints: [
      { id: 'cp-1', position: { x: 12, y: 0.78, z: 0 }, radius: 2.2 },
      { id: 'cp-2', position: { x: 26, y: 0.78, z: 0 }, radius: 2.2 },
      { id: 'cp-3', position: { x: 38, y: 0.78, z: 0 }, radius: 2.2 }
    ],
    finishZone: { position: { x: 45, y: 0.78, z: 0 }, width: 6, depth: 8, radius: 3.0 },
    obstacles: [
      { id: 'ch-spike-1', type: 'spike_wall', position: { x: -7, y: 0.78, z: 0 }, size: { width: 1.6, height: 1.6, depth: 2.5 } },
      { id: 'ch-safe-1', type: 'safe_wall', position: { x: 5, y: 0.78, z: -6.5 }, size: { width: 8, height: 1.4, depth: 0.8 }, restitution: 0.9 },
      { id: 'ch-boost-1', type: 'booster', position: { x: 4, y: 0.25, z: 0 }, size: { width: 2.2, height: 0.6, depth: 2.2 }, direction: { x: 1, z: 0 }, impulse: 52 },
      { id: 'ch-gate-1', type: 'moving_gates', position: { x: 9, y: 0.78, z: 0 }, width: 0.8, height: 1.5, depth: 4.2, openGap: 4.0, cycleSeconds: 3.0, lethalWhenClosed: true },
      { id: 'ch-spin-1', type: 'spinner', position: { x: 18, y: 0.78, z: -2 }, armLength: 3.8, armThickness: 0.45, height: 1.2, angularSpeed: 2.1, lethal: true },
      { id: 'ch-rock-1', type: 'rock', position: { x: 21, y: 0.78, z: 4 }, radius: 1.3, height: 1.8 },
      { id: 'ch-pend-1', type: 'pendulum', position: { x: 30, y: 4.2, z: 0 }, length: 3.4, bobRadius: 0.85, maxAngleRad: 0.9, frequencyHz: 0.55, lethal: true },
      { id: 'ch-slide-1', type: 'water_slide', position: { x: 35, y: 0.4, z: 0 }, width: 7.5, length: 8.0, bankHeight: 1.0 }
    ],
    difficulty: { level: 5, label: 'expert', hazardSpeedMultiplier: 1.5, respawnDelayMs: 1300 }
  }
];

export function getLevelById(id: string): LevelConfig {
  return LEVELS.find((level) => level.id === id) ?? LEVELS[0]!;
}
