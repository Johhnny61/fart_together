import type { LevelConfig } from '@fart-together/shared';
import { buildTrackLevel } from './trackBuilder.js';

export const LEVELS: readonly LevelConfig[] = [
  // Level 1: Canyon Start — steep 18m waterfall plunge into hammer/spikes, S-curve open_drop snake with patrol mines, +15° ramp jump_gap to narrow 7m landing
  buildTrackLevel({
    id: 'canyon-start',
    name: 'Canyon Start',
    description:
      'Steep waterfall plunge into spiked canyon walls, narrow rail-less S-snakes with patrolling mines, and a boosted ramp jump onto a 7m bridge.',
    waypoints: [
      { x: 0, y: 22, z: 0, width: 13, edgeType: 'walled' },
      { x: 26, y: 22, z: 0, width: 12, edgeType: 'walled' },
      { x: 64, y: 4, z: -10, width: 11, edgeType: 'walled' },
      { x: 96, y: 4, z: -22, width: 7, edgeType: 'open_drop' },
      { x: 126, y: 4, z: -4, width: 6.5, edgeType: 'open_drop' },
      { x: 152, y: 6, z: 12, width: 11, edgeType: 'walled' },
      { x: 174, y: 8, z: 12, width: 10, edgeType: 'walled' },
      { x: 186, y: 11.2, z: 12, width: 9, edgeType: 'jump_gap' },
      { x: 194, y: 8.5, z: 12, width: 7, edgeType: 'open_drop' },
      { x: 228, y: 3, z: 12, width: 8, edgeType: 'walled' }
    ],
    checkpoints: [
      { id: 'cs-cp-1', position: { x: 64, y: 4.5, z: -10 }, radius: 3.5 },
      { id: 'cs-cp-2', position: { x: 140, y: 5.2, z: 5 }, radius: 3.5 },
      { id: 'cs-cp-3', position: { x: 198, y: 8.6, z: 12 }, radius: 3.5 }
    ],
    finishZone: { position: { x: 223, y: 3.78, z: 12 }, width: 6, depth: 8, radius: 4.0 },
    medalTimes: { gold: 24, silver: 34, bronze: 48 },
    obstacles: [
      { id: 'cs-cur-1', type: 'current_zone', position: { x: 16, y: 22.15, z: 0 }, size: { width: 12, height: 0.4, depth: 7 }, direction: { x: 1, z: 0 }, force: 55 },
      { id: 'cs-wspike-1', type: 'wall_spikes', position: { x: 44, y: 13.5, z: -9.8 }, rotationY: 0.25, length: 14 },
      { id: 'cs-hammer-1', type: 'pendulum_hammer', position: { x: 64, y: 8.8, z: -10 }, rotationY: Math.PI / 2, length: 4.4, hammerRadius: 1.3, maxAngleRad: 0.9, frequencyHz: 0.56, lethal: true },
      { id: 'cs-mine-1', type: 'patrol_mine', position: { x: 96, y: 4.3, z: -22 }, radius: 1.15, driftAxis: { x: 0, z: 1 }, driftAmplitude: 2.4, driftSpeed: 2.1 },
      { id: 'cs-mine-2', type: 'patrol_mine', position: { x: 126, y: 4.3, z: -4 }, radius: 1.15, driftAxis: { x: -0.5, z: 0.86 }, driftAmplitude: 2.3, driftSpeed: 2.2, phaseOffset: 1.5 },
      { id: 'cs-wspike-2', type: 'wall_spikes', position: { x: 158, y: 6.7, z: 17.0 }, length: 14 },
      { id: 'cs-doors-1', type: 'timed_doors', position: { x: 154, y: 6.8, z: 12 }, width: 1.3, height: 3.2, depth: 10, openGap: 6.8, cycleSeconds: 3.4 },
      { id: 'cs-boost-1', type: 'booster', position: { x: 175, y: 8.2, z: 12 }, size: { width: 14, height: 0.4, depth: 6 }, direction: { x: 1, z: 0 }, impulse: 115 },
      { id: 'cs-hammer-2', type: 'pendulum_hammer', position: { x: 210, y: 10.2, z: 12 }, rotationY: Math.PI / 2, length: 4.4, hammerRadius: 1.3, maxAngleRad: 0.88, frequencyHz: 0.58, lethal: true }
    ],
    difficulty: { level: 1, label: 'easy', hazardSpeedMultiplier: 1.0, respawnDelayMs: 1200 }
  }),

  // Level 2: Sky Bridges — 20m drop, narrow 6.5m open_drop S-snakes, curved spiked logs, steep waterfall into spinning cross, +15° ramp jump_gap
  buildTrackLevel({
    id: 'sky-bridges',
    name: 'Sky Bridges',
    description:
      'High-altitude 6.5m open bridges over a 20m abyss with S-snake mines, spiked canyon walls, waterfall cross, and boosted sky jumps.',
    waypoints: [
      { x: 0, y: 24, z: 0, width: 14, edgeType: 'walled' },
      { x: 30, y: 24, z: 0, width: 13, edgeType: 'walled' },
      { x: 66, y: 20, z: -14, width: 6.5, edgeType: 'open_drop' },
      { x: 104, y: 20, z: 12, width: 6.5, edgeType: 'open_drop' },
      { x: 138, y: 12, z: 12, width: 10, edgeType: 'walled' },
      { x: 164, y: 4, z: 12, width: 11, edgeType: 'walled' },
      { x: 184, y: 7.2, z: 3, width: 10, edgeType: 'walled' },
      { x: 196, y: 10.4, z: 0, width: 9, edgeType: 'jump_gap' },
      { x: 204, y: 7.5, z: 0, width: 6.5, edgeType: 'open_drop' },
      { x: 242, y: 7, z: 0, width: 10, edgeType: 'walled' }
    ],
    checkpoints: [
      { id: 'sb-cp-1', position: { x: 36, y: 24.2, z: -2 }, radius: 3.5 },
      { id: 'sb-cp-2', position: { x: 110, y: 19.9, z: 12 }, radius: 3.5 },
      { id: 'sb-cp-3', position: { x: 208, y: 7.4, z: 0 }, radius: 3.5 }
    ],
    finishZone: { position: { x: 237, y: 7.78, z: 0 }, width: 6, depth: 9, radius: 4.0 },
    medalTimes: { gold: 26, silver: 38, bronze: 54 },
    obstacles: [
      { id: 'sb-wspike-1', type: 'wall_spikes', position: { x: 18, y: 24.4, z: 5.5 }, length: 14 },
      { id: 'sb-log-1', type: 'curved_spike_log', position: { x: 56, y: 21.4, z: -10 }, rotationY: 0.35, arcRadius: 3.8, arcAngleRad: 1.7, tubeRadius: 0.55 },
      { id: 'sb-mine-1', type: 'patrol_mine', position: { x: 84, y: 20.3, z: -1 }, radius: 1.15, driftAxis: { x: -0.45, z: 0.89 }, driftAmplitude: 2.3, driftSpeed: 2.15 },
      { id: 'sb-hammer-1', type: 'pendulum_hammer', position: { x: 96, y: 24.6, z: 7 }, rotationY: Math.PI / 2, length: 4.5, hammerRadius: 1.35, maxAngleRad: 0.9, frequencyHz: 0.56, lethal: true },
      { id: 'sb-wspike-2', type: 'wall_spikes', position: { x: 150, y: 8.5, z: 16.8 }, length: 14 },
      { id: 'sb-cross-1', type: 'spinning_cross', position: { x: 164, y: 4.4, z: 12 }, armLength: 8.5, armThickness: 0.85, height: 1.5, angularSpeed: 1.65, lethal: true },
      { id: 'sb-boost-1', type: 'booster', position: { x: 185, y: 7.4, z: 2.8 }, rotationY: 0.25, size: { width: 14, height: 0.4, depth: 6 }, direction: { x: 0.97, z: -0.25 }, impulse: 138 },
      { id: 'sb-hammer-2', type: 'pendulum_hammer', position: { x: 222, y: 11.8, z: 0 }, rotationY: Math.PI / 2, length: 4.5, hammerRadius: 1.3, maxAngleRad: 0.92, frequencyHz: 0.58, phaseOffset: 1.1, lethal: true }
    ],
    difficulty: { level: 2, label: 'medium', hazardSpeedMultiplier: 1.15, respawnDelayMs: 1200 }
  }),

  // Level 3: Pinball Rapids — 22m waterfall into spinning cross, spiked pinball basins, open_drop S-snake with mines, +15° ramp jump_gap
  buildTrackLevel({
    id: 'pinball-rapids',
    name: 'Pinball Rapids',
    description:
      '22m rapid plunge straight into spinning crosses, spiked canyon rails, narrow open-drop S-snakes, and a boosted ramp finish.',
    waypoints: [
      { x: 0, y: 24, z: 0, width: 12, edgeType: 'walled' },
      { x: 38, y: 2, z: 0, width: 16, edgeType: 'walled' },
      { x: 82, y: 2, z: -16, width: 18, edgeType: 'walled' },
      { x: 126, y: 2, z: 12, width: 7, edgeType: 'open_drop' },
      { x: 164, y: 2, z: -8, width: 6.5, edgeType: 'open_drop' },
      { x: 196, y: 6, z: 0, width: 10, edgeType: 'walled' },
      { x: 220, y: 9.2, z: 0, width: 9, edgeType: 'jump_gap' },
      { x: 228, y: 6.5, z: 0, width: 7, edgeType: 'open_drop' },
      { x: 262, y: 6.5, z: 0, width: 10, edgeType: 'walled' }
    ],
    checkpoints: [
      { id: 'pr-cp-1', position: { x: 58, y: 2.3, z: -8 }, radius: 3.6 },
      { id: 'pr-cp-2', position: { x: 126, y: 2.3, z: 12 }, radius: 3.6 },
      { id: 'pr-cp-3', position: { x: 232, y: 6.8, z: 0 }, radius: 3.6 }
    ],
    finishZone: { position: { x: 257, y: 7.28, z: 0 }, width: 6, depth: 9, radius: 4.0 },
    medalTimes: { gold: 28, silver: 40, bronze: 58 },
    obstacles: [
      { id: 'pr-wspike-0', type: 'wall_spikes', position: { x: 22, y: 12.2, z: -6.2 }, length: 14 },
      { id: 'pr-cross-1', type: 'spinning_cross', position: { x: 46, y: 2.4, z: -2 }, armLength: 9.5, armThickness: 0.9, height: 1.5, angularSpeed: 1.75, lethal: true },
      { id: 'pr-bump-1', type: 'bumper', position: { x: 78, y: 2.6, z: -18 }, radius: 1.6, height: 1.7, bounceImpulse: 95 },
      { id: 'pr-wspike-1', type: 'wall_spikes', position: { x: 76, y: 2.5, z: -24.5 }, rotationY: 0.3, length: 16 },
      { id: 'pr-mine-1', type: 'patrol_mine', position: { x: 108, y: 2.3, z: 0 }, radius: 1.2, driftAxis: { x: -0.5, z: 0.86 }, driftAmplitude: 2.6, driftSpeed: 2.1 },
      { id: 'pr-mine-2', type: 'patrol_mine', position: { x: 146, y: 2.3, z: 2 }, radius: 1.2, driftAxis: { x: 0.45, z: 0.89 }, driftAmplitude: 2.4, driftSpeed: 2.25, phaseOffset: 1.4 },
      { id: 'pr-cross-2', type: 'spinning_cross', position: { x: 190, y: 5.5, z: -2 }, armLength: 8.5, armThickness: 0.85, height: 1.5, angularSpeed: -1.8, lethal: true },
      { id: 'pr-boost-1', type: 'booster', position: { x: 209, y: 7.4, z: 0 }, size: { width: 14, height: 0.4, depth: 6 }, direction: { x: 1, z: 0 }, impulse: 138 },
      { id: 'pr-hammer-1', type: 'pendulum_hammer', position: { x: 244, y: 11.2, z: 0 }, rotationY: Math.PI / 2, length: 4.5, hammerRadius: 1.3, maxAngleRad: 0.9, frequencyHz: 0.6, lethal: true }
    ],
    difficulty: { level: 3, label: 'medium', hazardSpeedMultiplier: 1.2, respawnDelayMs: 1300 }
  }),

  // Level 4: Whirlpool Lock — spiral button arena, timed wooden doors, 20m waterfall drop into hammer, open_drop S-snake, +15° ramp jump_gap
  buildTrackLevel({
    id: 'whirlpool-lock',
    name: 'Whirlpool Lock',
    description:
      'Spiral whirlpool lock into a 20m waterfall plunge guarded by pendulum hammers, spiked walls, open-drop mines, and a boosted jump gap.',
    waypoints: [
      { x: 0, y: 22, z: 0, width: 12, edgeType: 'walled' },
      { x: 38, y: 20, z: 0, width: 14, edgeType: 'walled' },
      { x: 84, y: 20, z: 0, width: 24, edgeType: 'walled' },
      { x: 128, y: 20, z: 0, width: 12, edgeType: 'walled' },
      { x: 174, y: 2, z: -12, width: 11, edgeType: 'walled' },
      { x: 202, y: 2, z: 8, width: 6.5, edgeType: 'open_drop' },
      { x: 218, y: 5.2, z: 6, width: 9, edgeType: 'jump_gap' },
      { x: 226, y: 2.5, z: 6, width: 7, edgeType: 'open_drop' },
      { x: 266, y: 2.5, z: 6, width: 10, edgeType: 'walled' }
    ],
    checkpoints: [
      { id: 'wl-cp-1', position: { x: 46, y: 20.1, z: 0 }, radius: 3.5 },
      { id: 'wl-cp-2', position: { x: 138, y: 17.5, z: -2 }, radius: 3.5 },
      { id: 'wl-cp-3', position: { x: 230, y: 2.8, z: 6 }, radius: 3.5 }
    ],
    finishZone: { position: { x: 261, y: 3.28, z: 6 }, width: 6, depth: 9, radius: 4.0 },
    medalTimes: { gold: 30, silver: 44, bronze: 62 },
    obstacles: [
      { id: 'wl-arena-1', type: 'whirlpool_button_arena', position: { x: 84, y: 20.1, z: 0 }, radius: 11.5, pullForce: 28, spinForce: 46, buttonRadius: 2.3, targetDoorId: 'wl-doors-1', openDurationSeconds: 14 },
      { id: 'wl-doors-1', type: 'timed_doors', position: { x: 120, y: 20.9, z: 0 }, width: 1.4, height: 3.4, depth: 11.5, openGap: 8.2, openDurationSeconds: 14 },
      { id: 'wl-wspike-1', type: 'wall_spikes', position: { x: 152, y: 11.0, z: -11.5 }, rotationY: 0.26, length: 16 },
      { id: 'wl-hammer-1', type: 'pendulum_hammer', position: { x: 174, y: 6.8, z: -12 }, rotationY: Math.PI / 2, length: 4.5, hammerRadius: 1.35, maxAngleRad: 0.92, frequencyHz: 0.6, lethal: true },
      { id: 'wl-mine-1', type: 'patrol_mine', position: { x: 194, y: 2.3, z: 2 }, radius: 1.2, driftAxis: { x: -0.5, z: 0.86 }, driftAmplitude: 2.3, driftSpeed: 2.2 },
      { id: 'wl-boost-1', type: 'booster', position: { x: 208, y: 3.4, z: 7.2 }, rotationY: 0.12, size: { width: 14, height: 0.4, depth: 6 }, direction: { x: 0.99, z: -0.12 }, impulse: 140 },
      { id: 'wl-mine-2', type: 'patrol_mine', position: { x: 244, y: 2.8, z: 6 }, radius: 1.25, driftAxis: { x: 0, z: 1 }, driftAmplitude: 3.2, driftSpeed: 2.3 },
      { id: 'wl-wspike-2', type: 'wall_spikes', position: { x: 252, y: 3.1, z: 10.8 }, length: 14 }
    ],
    difficulty: { level: 4, label: 'hard', hazardSpeedMultiplier: 1.25, respawnDelayMs: 1400 }
  }),

  // Level 5: The Gauntlet — 24m drop, open_drop S-snake, spinning cross, whirlpool lock, waterfall hammer, +15° ramp jump_gap to 6.5m landing
  buildTrackLevel({
    id: 'the-gauntlet',
    name: 'The Gauntlet',
    description:
      '24m sky-canyon finale packing spiked rails, narrow 6.5m open-drop S-snakes, spinning crosses, whirlpool locks, and boosted ramp jumps.',
    waypoints: [
      { x: 0, y: 26, z: 0, width: 12, edgeType: 'walled' },
      { x: 36, y: 24, z: 0, width: 11, edgeType: 'walled' },
      { x: 76, y: 20, z: -16, width: 6.5, edgeType: 'open_drop' },
      { x: 114, y: 18, z: 8, width: 6.5, edgeType: 'open_drop' },
      { x: 146, y: 16, z: 4, width: 18, edgeType: 'walled' },
      { x: 190, y: 16, z: 4, width: 24, edgeType: 'walled' },
      { x: 238, y: 2, z: -10, width: 11, edgeType: 'walled' },
      { x: 266, y: 2.2, z: 4, width: 10, edgeType: 'walled' },
      { x: 278, y: 5.4, z: 4, width: 9, edgeType: 'jump_gap' },
      { x: 286, y: 2.8, z: 4, width: 6.5, edgeType: 'open_drop' },
      { x: 326, y: 2.8, z: 4, width: 10, edgeType: 'walled' }
    ],
    checkpoints: [
      { id: 'tg-cp-1', position: { x: 82, y: 19.6, z: -12 }, radius: 3.5 },
      { id: 'tg-cp-2', position: { x: 164, y: 17.3, z: 4 }, radius: 3.5 },
      { id: 'tg-cp-3', position: { x: 290, y: 3.0, z: 4 }, radius: 3.5 }
    ],
    finishZone: { position: { x: 321, y: 3.58, z: 4 }, width: 6, depth: 9, radius: 4.0 },
    medalTimes: { gold: 34, silver: 48, bronze: 68 },
    obstacles: [
      { id: 'tg-wspike-1', type: 'wall_spikes', position: { x: 24, y: 24.7, z: -5.4 }, length: 14 },
      { id: 'tg-log-1', type: 'curved_spike_log', position: { x: 64, y: 21.5, z: -11 }, rotationY: 0.35, arcRadius: 3.8, arcAngleRad: 1.7, tubeRadius: 0.55 },
      { id: 'tg-mine-0', type: 'patrol_mine', position: { x: 96, y: 19.2, z: -4 }, radius: 1.2, driftAxis: { x: -0.5, z: 0.86 }, driftAmplitude: 2.3, driftSpeed: 2.25 },
      { id: 'tg-cross-1', type: 'spinning_cross', position: { x: 144, y: 16.4, z: 4 }, armLength: 9.5, armThickness: 0.9, height: 1.5, angularSpeed: 1.8, lethal: true },
      { id: 'tg-arena-1', type: 'whirlpool_button_arena', position: { x: 190, y: 16.1, z: 4 }, radius: 11.5, pullForce: 28, spinForce: -48, buttonRadius: 2.3, targetDoorId: 'tg-doors-1', openDurationSeconds: 14 },
      { id: 'tg-doors-1', type: 'timed_doors', position: { x: 220, y: 11.2, z: -4 }, rotationY: -0.28, width: 1.4, height: 3.4, depth: 11.5, openGap: 8.2, openDurationSeconds: 14 },
      { id: 'tg-hammer-1', type: 'pendulum_hammer', position: { x: 238, y: 6.8, z: -10 }, rotationY: Math.PI / 2, length: 4.5, hammerRadius: 1.35, maxAngleRad: 0.92, frequencyHz: 0.62, lethal: true },
      { id: 'tg-boost-1', type: 'booster', position: { x: 267, y: 2.4, z: 4 }, size: { width: 14, height: 0.4, depth: 6 }, direction: { x: 1, z: 0 }, impulse: 142 },
      { id: 'tg-mine-1', type: 'patrol_mine', position: { x: 298, y: 3.0, z: 4 }, radius: 1.25, driftAxis: { x: 0, z: 1 }, driftAmplitude: 2.3, driftSpeed: 2.35 },
      { id: 'tg-hammer-2', type: 'pendulum_hammer', position: { x: 312, y: 7.6, z: 4 }, rotationY: Math.PI / 2, length: 4.6, hammerRadius: 1.35, maxAngleRad: 0.95, frequencyHz: 0.64, phaseOffset: 1.1, lethal: true }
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
