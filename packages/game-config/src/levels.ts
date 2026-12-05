import type { LevelConfig } from '@fart-together/shared';
import { buildTrackLevel } from './trackBuilder.js';

export const LEVELS: readonly LevelConfig[] = [
  // Level 1: Canyon Start — 18m waterfall plunge, 180-deg hairpin, jump gap, and rhythmic press gates
  buildTrackLevel({
    id: 'canyon-start',
    name: 'Canyon Start',
    description: '18m waterfall plunge into a tight canyon hairpin, spiked rails, rhythmic press doors, and a final water jump.',
    waypoints: [
      { x: 0, y: 22, z: 0, width: 15, edgeType: 'walled' },
      { x: 34, y: 22, z: 0, width: 15, edgeType: 'walled' },
      { x: 74, y: 4, z: -12, width: 14, edgeType: 'walled' },
      { x: 108, y: 4, z: -26, width: 13, edgeType: 'walled' },
      { x: 136, y: 4, z: -10, width: 13, edgeType: 'walled' },
      { x: 156, y: 8, z: 12, width: 18, edgeType: 'walled' },
      { x: 186, y: 8, z: 12, width: 14, edgeType: 'jump_gap' },
      { x: 193, y: 7, z: 12, width: 14, edgeType: 'walled' },
      { x: 230, y: 2, z: 12, width: 14, edgeType: 'walled' }
    ],
    checkpoints: [
      { id: 'cs-cp-1', position: { x: 74, y: 4.5, z: -12 }, radius: 3.5 },
      { id: 'cs-cp-2', position: { x: 132, y: 6.2, z: 4 }, radius: 3.5 },
      { id: 'cs-cp-3', position: { x: 198, y: 6.5, z: 12 }, radius: 3.5 }
    ],
    finishZone: { position: { x: 225, y: 2.78, z: 12 }, width: 6, depth: 12, radius: 4.0 },
    medalTimes: { gold: 28, silver: 40, bronze: 58 },
    obstacles: [
      { id: 'cs-cur-1', type: 'current_zone', position: { x: 18, y: 22.15, z: 0 }, size: { width: 12, height: 0.4, depth: 7 }, direction: { x: 1, z: 0 }, force: 42 },
      { id: 'cs-wspike-1', type: 'wall_spikes', position: { x: 54, y: 13.5, z: -10.5 }, rotationY: 0.3, length: 14 },
      { id: 'cs-mine-1', type: 'patrol_mine', position: { x: 96, y: 4.3, z: -20 }, radius: 1.15, driftAxis: { x: 0, z: 1 }, driftAmplitude: 3.5, driftSpeed: 1.8 },
      { id: 'cs-doors-1', type: 'timed_doors', position: { x: 152, y: 8.8, z: 12 }, width: 1.3, height: 3.2, depth: 12, openGap: 8.0, cycleSeconds: 4.2 },
      { id: 'cs-boost-1', type: 'booster', position: { x: 176, y: 8.1, z: 12 }, size: { width: 10, height: 0.4, depth: 6 }, direction: { x: 1, z: 0 }, impulse: 80 },
      { id: 'cs-hammer-1', type: 'pendulum_hammer', position: { x: 210, y: 9.2, z: 12 }, rotationY: Math.PI / 2, length: 4.4, hammerRadius: 1.3, maxAngleRad: 0.85, frequencyHz: 0.48, lethal: true }
    ],
    difficulty: { level: 1, label: 'easy', hazardSpeedMultiplier: 1.0, respawnDelayMs: 1200 }
  }),

  // Level 2: Sky Bridges — 20m drop, open_drop bridges, curved spiked logs, jump gap, and pendulum hammers
  buildTrackLevel({
    id: 'sky-bridges',
    name: 'Sky Bridges',
    description: 'High-altitude open bridges over a 20m abyss with curved pink spike logs, jump gaps, and pendulum hammers.',
    waypoints: [
      { x: 0, y: 24, z: 0, width: 14, edgeType: 'walled' },
      { x: 34, y: 24, z: 0, width: 14, edgeType: 'walled' },
      { x: 78, y: 20, z: -14, width: 11, edgeType: 'open_drop' },
      { x: 122, y: 20, z: 12, width: 11, edgeType: 'open_drop' },
      { x: 162, y: 4, z: 12, width: 15, edgeType: 'walled' },
      { x: 194, y: 8, z: 0, width: 13, edgeType: 'jump_gap' },
      { x: 201, y: 7, z: 0, width: 13, edgeType: 'open_drop' },
      { x: 242, y: 7, z: 0, width: 14, edgeType: 'walled' }
    ],
    checkpoints: [
      { id: 'sb-cp-1', position: { x: 42, y: 23.4, z: -2 }, radius: 3.5 },
      { id: 'sb-cp-2', position: { x: 126, y: 18.6, z: 12 }, radius: 3.5 },
      { id: 'sb-cp-3', position: { x: 206, y: 7.2, z: 0 }, radius: 3.5 }
    ],
    finishZone: { position: { x: 237, y: 7.78, z: 0 }, width: 6, depth: 12, radius: 4.0 },
    medalTimes: { gold: 30, silver: 44, bronze: 62 },
    obstacles: [
      { id: 'sb-log-1', type: 'curved_spike_log', position: { x: 64, y: 21.4, z: -12 }, rotationY: 0.3, arcRadius: 4.5, arcAngleRad: 1.7, tubeRadius: 0.55 },
      { id: 'sb-hammer-1', type: 'pendulum_hammer', position: { x: 100, y: 24.8, z: -1 }, rotationY: Math.PI / 2, length: 4.6, hammerRadius: 1.35, maxAngleRad: 0.88, frequencyHz: 0.48, lethal: true },
      { id: 'sb-log-2', type: 'curved_spike_log', position: { x: 112, y: 20.4, z: 6 }, rotationY: -2.4, arcRadius: 4.2, arcAngleRad: 1.6, tubeRadius: 0.55 },
      { id: 'sb-mine-1', type: 'patrol_mine', position: { x: 146, y: 10.5, z: 12 }, radius: 1.2, driftAxis: { x: 0, z: 1 }, driftAmplitude: 3.8, driftSpeed: 1.8 },
      { id: 'sb-boost-1', type: 'booster', position: { x: 184, y: 7.2, z: 3 }, size: { width: 10, height: 0.4, depth: 6 }, direction: { x: 1, z: -0.35 }, impulse: 85 },
      { id: 'sb-hammer-2', type: 'pendulum_hammer', position: { x: 222, y: 11.8, z: 0 }, rotationY: Math.PI / 2, length: 4.5, hammerRadius: 1.3, maxAngleRad: 0.9, frequencyHz: 0.52, phaseOffset: 1.1, lethal: true }
    ],
    difficulty: { level: 2, label: 'medium', hazardSpeedMultiplier: 1.1, respawnDelayMs: 1200 }
  }),

  // Level 3: Pinball Rapids — 22m drop, wide multi-route basins, spinning crosses, patrol mines & uphill climb
  buildTrackLevel({
    id: 'pinball-rapids',
    name: 'Pinball Rapids',
    description: '22m rapid plunge into wide pinball basins with 4-blade spinning crosses, patrolling shell mines, and an uphill finish.',
    waypoints: [
      { x: 0, y: 24, z: 0, width: 15, edgeType: 'walled' },
      { x: 40, y: 2, z: 0, width: 22, edgeType: 'walled' },
      { x: 88, y: 2, z: -16, width: 26, edgeType: 'walled' },
      { x: 140, y: 2, z: 14, width: 24, edgeType: 'walled' },
      { x: 192, y: 8, z: 14, width: 16, edgeType: 'walled' },
      { x: 230, y: 12, z: 0, width: 14, edgeType: 'walled' },
      { x: 262, y: 12, z: 0, width: 14, edgeType: 'walled' }
    ],
    checkpoints: [
      { id: 'pr-cp-1', position: { x: 64, y: 2.3, z: -9 }, radius: 3.6 },
      { id: 'pr-cp-2', position: { x: 136, y: 2.3, z: 12 }, radius: 3.6 },
      { id: 'pr-cp-3', position: { x: 200, y: 8.8, z: 11 }, radius: 3.6 }
    ],
    finishZone: { position: { x: 257, y: 12.78, z: 0 }, width: 6, depth: 12, radius: 4.0 },
    medalTimes: { gold: 32, silver: 46, bronze: 65 },
    obstacles: [
      { id: 'pr-cross-1', type: 'spinning_cross', position: { x: 52, y: 2.4, z: -4 }, armLength: 10.0, armThickness: 0.9, height: 1.5, angularSpeed: 1.4, lethal: true },
      { id: 'pr-bump-1', type: 'bumper', position: { x: 82, y: 2.6, z: -20 }, radius: 1.6, height: 1.7, bounceImpulse: 85 },
      { id: 'pr-mine-1', type: 'patrol_mine', position: { x: 106, y: 2.3, z: -5 }, radius: 1.25, driftAxis: { x: 0, z: 1 }, driftAmplitude: 6.5, driftSpeed: 1.65 },
      { id: 'pr-cross-2', type: 'spinning_cross', position: { x: 156, y: 4.2, z: 14 }, armLength: 10.5, armThickness: 0.9, height: 1.5, angularSpeed: -1.55, lethal: true },
      { id: 'pr-mine-2', type: 'patrol_mine', position: { x: 178, y: 6.6, z: 14 }, radius: 1.2, driftAxis: { x: 0, z: 1 }, driftAmplitude: 4.8, driftSpeed: 1.85, phaseOffset: 1.4 },
      { id: 'pr-wspike-1', type: 'wall_spikes', position: { x: 214, y: 10.6, z: 1.5 }, rotationY: 0.35, length: 14 }
    ],
    difficulty: { level: 3, label: 'medium', hazardSpeedMultiplier: 1.15, respawnDelayMs: 1300 }
  }),

  // Level 4: Whirlpool Lock — spiral button arena, timed wooden doors, 20m drop, hairpin & jump gap
  buildTrackLevel({
    id: 'whirlpool-lock',
    name: 'Whirlpool Lock',
    description: 'Spiral whirlpool arena with a central red button unlocking the wooden gates, followed by a 20m waterfall drop and jump gap.',
    waypoints: [
      { x: 0, y: 22, z: 0, width: 15, edgeType: 'walled' },
      { x: 40, y: 20, z: 0, width: 16, edgeType: 'walled' },
      { x: 88, y: 20, z: 0, width: 26, edgeType: 'walled' },
      { x: 134, y: 20, z: 0, width: 14, edgeType: 'walled' },
      { x: 182, y: 1, z: -14, width: 14, edgeType: 'walled' },
      { x: 220, y: 4, z: 6, width: 12, edgeType: 'jump_gap' },
      { x: 227, y: 3, z: 6, width: 13, edgeType: 'open_drop' },
      { x: 268, y: 3, z: 6, width: 14, edgeType: 'walled' }
    ],
    checkpoints: [
      { id: 'wl-cp-1', position: { x: 48, y: 20.1, z: 0 }, radius: 3.5 },
      { id: 'wl-cp-2', position: { x: 142, y: 17.5, z: -2 }, radius: 3.5 },
      { id: 'wl-cp-3', position: { x: 232, y: 3.2, z: 6 }, radius: 3.5 }
    ],
    finishZone: { position: { x: 263, y: 3.78, z: 6 }, width: 6, depth: 12, radius: 4.0 },
    medalTimes: { gold: 34, silver: 48, bronze: 68 },
    obstacles: [
      { id: 'wl-arena-1', type: 'whirlpool_button_arena', position: { x: 88, y: 20.1, z: 0 }, radius: 12, pullForce: 24, spinForce: 42, buttonRadius: 2.3, targetDoorId: 'wl-doors-1', openDurationSeconds: 14 },
      { id: 'wl-doors-1', type: 'timed_doors', position: { x: 124, y: 20.9, z: 0 }, width: 1.4, height: 3.4, depth: 12.5, openGap: 8.8, openDurationSeconds: 14 },
      { id: 'wl-wspike-1', type: 'wall_spikes', position: { x: 158, y: 10.6, z: -12.6 }, rotationY: 0.28, length: 15 },
      { id: 'wl-boost-1', type: 'booster', position: { x: 210, y: 3.4, z: 1 }, size: { width: 10, height: 0.4, depth: 6 }, direction: { x: 0.9, z: 0.45 }, impulse: 85 },
      { id: 'wl-mine-1', type: 'patrol_mine', position: { x: 246, y: 3.3, z: 6 }, radius: 1.25, driftAxis: { x: 0, z: 1 }, driftAmplitude: 4.0, driftSpeed: 1.9 }
    ],
    difficulty: { level: 4, label: 'hard', hazardSpeedMultiplier: 1.2, respawnDelayMs: 1400 }
  }),

  // Level 5: The Gauntlet — 24m drop, every trap type, open bridges, jump gap, hairpin & FINISH arch
  buildTrackLevel({
    id: 'the-gauntlet',
    name: 'The Gauntlet',
    description: '24m sky-canyon finale packing curved spike logs, patrolling mines, spinning crosses, pendulum hammers, jump gaps, and locked gates.',
    waypoints: [
      { x: 0, y: 26, z: 0, width: 15, edgeType: 'walled' },
      { x: 42, y: 24, z: 0, width: 14, edgeType: 'walled' },
      { x: 92, y: 20, z: -16, width: 11, edgeType: 'open_drop' },
      { x: 140, y: 16, z: 4, width: 24, edgeType: 'walled' },
      { x: 192, y: 16, z: 4, width: 26, edgeType: 'walled' },
      { x: 240, y: 2, z: -10, width: 14, edgeType: 'walled' },
      { x: 278, y: 5, z: 4, width: 12, edgeType: 'jump_gap' },
      { x: 285, y: 4, z: 4, width: 13, edgeType: 'open_drop' },
      { x: 326, y: 4, z: 4, width: 14, edgeType: 'walled' }
    ],
    checkpoints: [
      { id: 'tg-cp-1', position: { x: 98, y: 19.3, z: -13 }, radius: 3.5 },
      { id: 'tg-cp-2', position: { x: 166, y: 16.2, z: 4 }, radius: 3.5 },
      { id: 'tg-cp-3', position: { x: 290, y: 4.2, z: 4 }, radius: 3.5 }
    ],
    finishZone: { position: { x: 321, y: 4.78, z: 4 }, width: 6, depth: 12, radius: 4.0 },
    medalTimes: { gold: 42, silver: 58, bronze: 80 },
    obstacles: [
      { id: 'tg-wspike-1', type: 'wall_spikes', position: { x: 28, y: 24.7, z: -6.4 }, length: 15 },
      { id: 'tg-log-1', type: 'curved_spike_log', position: { x: 74, y: 21.5, z: -11 }, rotationY: 0.32, arcRadius: 4.4, arcAngleRad: 1.7, tubeRadius: 0.55 },
      { id: 'tg-cross-1', type: 'spinning_cross', position: { x: 140, y: 16.4, z: 4 }, armLength: 10.5, armThickness: 0.9, height: 1.5, angularSpeed: 1.6, lethal: true },
      { id: 'tg-arena-1', type: 'whirlpool_button_arena', position: { x: 192, y: 16.1, z: 4 }, radius: 12, pullForce: 24, spinForce: -44, buttonRadius: 2.3, targetDoorId: 'tg-doors-1', openDurationSeconds: 14 },
      { id: 'tg-doors-1', type: 'timed_doors', position: { x: 222, y: 11.2, z: -4 }, rotationY: -0.28, width: 1.4, height: 3.4, depth: 12.5, openGap: 8.8, openDurationSeconds: 14 },
      { id: 'tg-boost-1', type: 'booster', position: { x: 268, y: 4.2, z: 0 }, size: { width: 10, height: 0.4, depth: 6 }, direction: { x: 0.92, z: 0.35 }, impulse: 90 },
      { id: 'tg-mine-1', type: 'patrol_mine', position: { x: 298, y: 4.2, z: 4 }, radius: 1.25, driftAxis: { x: 0, z: 1 }, driftAmplitude: 4.2, driftSpeed: 1.95 },
      { id: 'tg-hammer-2', type: 'pendulum_hammer', position: { x: 310, y: 9.0, z: 4 }, rotationY: Math.PI / 2, length: 4.6, hammerRadius: 1.35, maxAngleRad: 0.92, frequencyHz: 0.56, phaseOffset: 1.1, lethal: true }
    ],
    difficulty: { level: 5, label: 'expert', hazardSpeedMultiplier: 1.35, respawnDelayMs: 1500 }
  })
];

export function getLevelById(id: string): LevelConfig {
  return LEVELS.find((level) => level.id === id) ?? LEVELS[0]!;
}

export function getNextLevel(currentId: string): LevelConfig | undefined {
  const index = LEVELS.findIndex((level) => level.id === currentId);
  if (index === -1 || index + 1 >= LEVELS.length) return undefined;
  return LEVELS[index + 1];
}
