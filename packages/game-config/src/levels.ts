import type { LevelConfig } from '@fart-together/shared';
import { buildTrackLevel } from './trackBuilder.js';

export const LEVELS: readonly LevelConfig[] = [
  // Level 1: Canyon Start (~220m, green rails, purple wall spikes on turns, gates, and finish descent)
  buildTrackLevel({
    id: 'canyon-start',
    name: 'Canyon Start',
    description: 'Green-railed canyon aqueduct with purple wall spikes on turns, moving gates, and a finish drop.',
    waypoints: [
      { x: 0, y: 6, z: 0, width: 15, edgeType: 'walled' },
      { x: 34, y: 6, z: 0, width: 15, edgeType: 'walled' },
      { x: 68, y: 5, z: -18, width: 14, edgeType: 'walled' },
      { x: 108, y: 5, z: -18, width: 15, edgeType: 'walled' },
      { x: 146, y: 4, z: 8, width: 14, edgeType: 'walled' },
      { x: 184, y: 4, z: 8, width: 14, edgeType: 'walled' },
      { x: 220, y: 0, z: 8, width: 14, edgeType: 'walled' }
    ],
    checkpoints: [
      { id: 'cs-cp-1', position: { x: 56, y: 5.3, z: -12 }, radius: 3.2 },
      { id: 'cs-cp-2', position: { x: 118, y: 4.8, z: -10 }, radius: 3.2 },
      { id: 'cs-cp-3', position: { x: 176, y: 4.0, z: 8 }, radius: 3.2 }
    ],
    finishZone: { position: { x: 215, y: 0.78, z: 8 }, width: 6, depth: 12, radius: 3.8 },
    obstacles: [
      { id: 'cs-cur-1', type: 'current_zone', position: { x: 18, y: 6.15, z: 0 }, size: { width: 12, height: 0.4, depth: 7 }, direction: { x: 1, z: 0 }, force: 36 },
      { id: 'cs-wspike-1', type: 'wall_spikes', position: { x: 52, y: 6.1, z: -3.2 }, rotationY: 0.46, length: 14 },
      { id: 'cs-gate-1', type: 'moving_gates', position: { x: 88, y: 5.7, z: -18 }, width: 1.1, height: 2.0, depth: 6.5, openGap: 5.2, cycleSeconds: 4.0, lethalWhenClosed: false },
      { id: 'cs-wspike-2', type: 'wall_spikes', position: { x: 126, y: 5.1, z: -11.5 }, rotationY: -0.58, length: 14 },
      { id: 'cs-mine-1', type: 'spiked_shell_mine', position: { x: 160, y: 4.3, z: 8 }, radius: 1.15, driftAxis: { x: 0, z: 1 }, driftAmplitude: 3.5, driftSpeed: 1.3 },
      { id: 'cs-boost-1', type: 'booster', position: { x: 194, y: 3.1, z: 8 }, size: { width: 8, height: 0.4, depth: 5 }, direction: { x: 1, z: 0 }, impulse: 55 }
    ],
    difficulty: { level: 1, label: 'easy', hazardSpeedMultiplier: 1.0, respawnDelayMs: 1200 }
  }),

  // Level 2: Sky Bridges (~240m, open bridges without rails, spiked logs/mines, and pendulum hammer)
  buildTrackLevel({
    id: 'sky-bridges',
    name: 'Sky Bridges',
    description: 'High-altitude open bridges over the canyon abyss with spiked mines and swinging hammers.',
    waypoints: [
      { x: 0, y: 8, z: 0, width: 14, edgeType: 'walled' },
      { x: 34, y: 8, z: 0, width: 14, edgeType: 'walled' },
      { x: 76, y: 7, z: -12, width: 12, edgeType: 'open_drop' },
      { x: 120, y: 7, z: 10, width: 12, edgeType: 'open_drop' },
      { x: 162, y: 5, z: 10, width: 14, edgeType: 'walled' },
      { x: 204, y: 4, z: -4, width: 12, edgeType: 'open_drop' },
      { x: 240, y: 4, z: -4, width: 14, edgeType: 'walled' }
    ],
    checkpoints: [
      { id: 'sb-cp-1', position: { x: 40, y: 7.9, z: -1.5 }, radius: 3.2 },
      { id: 'sb-cp-2', position: { x: 132, y: 6.4, z: 10 }, radius: 3.2 },
      { id: 'sb-cp-3', position: { x: 174, y: 4.8, z: 6 }, radius: 3.2 }
    ],
    finishZone: { position: { x: 235, y: 4.78, z: -4 }, width: 6, depth: 12, radius: 3.8 },
    obstacles: [
      { id: 'sb-mine-1', type: 'spiked_shell_mine', position: { x: 64, y: 7.2, z: -9 }, radius: 1.15, driftAxis: { x: 0, z: 1 }, driftAmplitude: 3.2, driftSpeed: 1.4 },
      { id: 'sb-hammer-1', type: 'pendulum_hammer', position: { x: 98, y: 12.2, z: -1 }, rotationY: Math.PI / 2, length: 4.6, hammerRadius: 1.35, maxAngleRad: 0.85, frequencyHz: 0.45, lethal: true },
      { id: 'sb-wspike-1', type: 'wall_spikes', position: { x: 145, y: 6.2, z: 15.8 }, length: 14 },
      { id: 'sb-mine-2', type: 'spiked_shell_mine', position: { x: 184, y: 4.7, z: 2 }, radius: 1.2, driftAxis: { x: 0.3, z: 1 }, driftAmplitude: 3.0, driftSpeed: 1.6, phaseOffset: 1.2 },
      { id: 'sb-hammer-2', type: 'pendulum_hammer', position: { x: 214, y: 9.2, z: -4 }, rotationY: Math.PI / 2, length: 4.5, hammerRadius: 1.3, maxAngleRad: 0.9, frequencyHz: 0.5, phaseOffset: 0.8, lethal: true }
    ],
    difficulty: { level: 2, label: 'medium', hazardSpeedMultiplier: 1.1, respawnDelayMs: 1200 }
  }),

  // Level 3: Pinball Rapids (~250m, wide basins with spinning crosses and spiked shell mines)
  buildTrackLevel({
    id: 'pinball-rapids',
    name: 'Pinball Rapids',
    description: 'Wide rapid pools packed with 4-blade spinning crosses, drifting shell mines, and pinball bumpers.',
    waypoints: [
      { x: 0, y: 7, z: 0, width: 15, edgeType: 'walled' },
      { x: 36, y: 6, z: 0, width: 22, edgeType: 'walled' },
      { x: 82, y: 5, z: -14, width: 24, edgeType: 'walled' },
      { x: 132, y: 4, z: 12, width: 24, edgeType: 'walled' },
      { x: 184, y: 3, z: 12, width: 20, edgeType: 'walled' },
      { x: 224, y: 1, z: 0, width: 16, edgeType: 'walled' },
      { x: 254, y: 1, z: 0, width: 14, edgeType: 'walled' }
    ],
    checkpoints: [
      { id: 'pr-cp-1', position: { x: 64, y: 5.4, z: -9 }, radius: 3.4 },
      { id: 'pr-cp-2', position: { x: 126, y: 4.2, z: 9 }, radius: 3.4 },
      { id: 'pr-cp-3', position: { x: 194, y: 2.5, z: 9 }, radius: 3.4 }
    ],
    finishZone: { position: { x: 249, y: 1.78, z: 0 }, width: 6, depth: 12, radius: 3.8 },
    obstacles: [
      { id: 'pr-cross-1', type: 'spinning_cross', position: { x: 48, y: 6.1, z: -4 }, armLength: 9.0, armThickness: 0.9, height: 1.4, angularSpeed: 1.3, lethal: true },
      { id: 'pr-bump-1', type: 'bumper', position: { x: 74, y: 5.7, z: -18 }, radius: 1.5, height: 1.6, bounceImpulse: 75 },
      { id: 'pr-mine-1', type: 'spiked_shell_mine', position: { x: 98, y: 4.8, z: -5 }, radius: 1.25, driftAxis: { x: 0, z: 1 }, driftAmplitude: 5.0, driftSpeed: 1.35 },
      { id: 'pr-cross-2', type: 'spinning_cross', position: { x: 148, y: 4.0, z: 12 }, armLength: 10.0, armThickness: 0.9, height: 1.4, angularSpeed: -1.45, lethal: true },
      { id: 'pr-mine-2', type: 'spiked_shell_mine', position: { x: 172, y: 3.5, z: 8 }, radius: 1.2, driftAxis: { x: 0, z: 1 }, driftAmplitude: 4.5, driftSpeed: 1.5, phaseOffset: 1.4 },
      { id: 'pr-mine-3', type: 'spiked_shell_mine', position: { x: 210, y: 2.0, z: 4 }, radius: 1.2 }
    ],
    difficulty: { level: 3, label: 'medium', hazardSpeedMultiplier: 1.15, respawnDelayMs: 1300 }
  }),

  // Level 4: Whirlpool Lock (~260m, spiral pool with red button opening timed wooden doors + steep drops)
  buildTrackLevel({
    id: 'whirlpool-lock',
    name: 'Whirlpool Lock',
    description: 'Spiral whirlpool arena with a central red button to unlock the wooden gates, followed by steep waterfall drops.',
    waypoints: [
      { x: 0, y: 9, z: 0, width: 15, edgeType: 'walled' },
      { x: 40, y: 8, z: 0, width: 16, edgeType: 'walled' },
      { x: 86, y: 8, z: 0, width: 26, edgeType: 'walled' },
      { x: 130, y: 8, z: 0, width: 14, edgeType: 'walled' },
      { x: 174, y: 3, z: -12, width: 14, edgeType: 'walled' },
      { x: 218, y: 3, z: 6, width: 14, edgeType: 'open_drop' },
      { x: 260, y: 1, z: 6, width: 14, edgeType: 'walled' }
    ],
    checkpoints: [
      { id: 'wl-cp-1', position: { x: 46, y: 8.1, z: 0 }, radius: 3.2 },
      { id: 'wl-cp-2', position: { x: 138, y: 7.2, z: -2 }, radius: 3.2 },
      { id: 'wl-cp-3', position: { x: 196, y: 3.2, z: -3 }, radius: 3.2 }
    ],
    finishZone: { position: { x: 255, y: 1.78, z: 6 }, width: 6, depth: 12, radius: 3.8 },
    obstacles: [
      { id: 'wl-arena-1', type: 'whirlpool_button_arena', position: { x: 86, y: 8.1, z: 0 }, radius: 12, pullForce: 22, spinForce: 40, buttonRadius: 2.2, targetDoorId: 'wl-doors-1', openDurationSeconds: 14 },
      { id: 'wl-doors-1', type: 'timed_doors', position: { x: 120, y: 8.9, z: 0 }, width: 1.4, height: 3.4, depth: 12.5, openGap: 8.5, openDurationSeconds: 14 },
      { id: 'wl-wspike-1', type: 'wall_spikes', position: { x: 152, y: 5.8, z: -12.4 }, rotationY: 0.27, length: 14 },
      { id: 'wl-hammer-1', type: 'pendulum_hammer', position: { x: 188, y: 8.5, z: -6 }, rotationY: Math.PI / 2, length: 4.7, hammerRadius: 1.35, maxAngleRad: 0.85, frequencyHz: 0.5, lethal: true },
      { id: 'wl-mine-1', type: 'spiked_shell_mine', position: { x: 230, y: 2.4, z: 6 }, radius: 1.2, driftAxis: { x: 0, z: 1 }, driftAmplitude: 3.6, driftSpeed: 1.6 }
    ],
    difficulty: { level: 4, label: 'hard', hazardSpeedMultiplier: 1.2, respawnDelayMs: 1400 }
  }),

  // Level 5: The Gauntlet (~310m, long finale with every trap type and FINISH arch)
  buildTrackLevel({
    id: 'the-gauntlet',
    name: 'The Gauntlet',
    description: 'The ultimate sky-aqueduct gauntlet combining wall spikes, shell mines, spinning crosses, pendulum hammers, and locked doors.',
    waypoints: [
      { x: 0, y: 10, z: 0, width: 15, edgeType: 'walled' },
      { x: 42, y: 9, z: 0, width: 14, edgeType: 'walled' },
      { x: 88, y: 8, z: -14, width: 13, edgeType: 'open_drop' },
      { x: 136, y: 7, z: 4, width: 24, edgeType: 'walled' },
      { x: 186, y: 7, z: 4, width: 26, edgeType: 'walled' },
      { x: 232, y: 5, z: -8, width: 14, edgeType: 'walled' },
      { x: 274, y: 2, z: 4, width: 13, edgeType: 'open_drop' },
      { x: 312, y: 2, z: 4, width: 14, edgeType: 'walled' }
    ],
    checkpoints: [
      { id: 'tg-cp-1', position: { x: 98, y: 7.8, z: -10 }, radius: 3.2 },
      { id: 'tg-cp-2', position: { x: 162, y: 7.1, z: 4 }, radius: 3.2 },
      { id: 'tg-cp-3', position: { x: 244, y: 4.3, z: -5 }, radius: 3.2 }
    ],
    finishZone: { position: { x: 307, y: 2.78, z: 4 }, width: 6, depth: 12, radius: 3.8 },
    obstacles: [
      { id: 'tg-wspike-1', type: 'wall_spikes', position: { x: 28, y: 9.7, z: -6.4 }, length: 15 },
      { id: 'tg-hammer-1', type: 'pendulum_hammer', position: { x: 66, y: 13.8, z: -7 }, rotationY: Math.PI / 2, length: 4.6, hammerRadius: 1.35, maxAngleRad: 0.9, frequencyHz: 0.52, lethal: true },
      { id: 'tg-cross-1', type: 'spinning_cross', position: { x: 136, y: 7.4, z: 4 }, armLength: 10.5, armThickness: 0.9, height: 1.5, angularSpeed: 1.55, lethal: true },
      { id: 'tg-arena-1', type: 'whirlpool_button_arena', position: { x: 186, y: 7.1, z: 4 }, radius: 12, pullForce: 24, spinForce: -42, buttonRadius: 2.2, targetDoorId: 'tg-doors-1', openDurationSeconds: 14 },
      { id: 'tg-doors-1', type: 'timed_doors', position: { x: 214, y: 7.0, z: -3 }, rotationY: -0.25, width: 1.4, height: 3.4, depth: 12.5, openGap: 8.5, openDurationSeconds: 14 },
      { id: 'tg-mine-1', type: 'spiked_shell_mine', position: { x: 256, y: 3.6, z: -1 }, radius: 1.25, driftAxis: { x: 0, z: 1 }, driftAmplitude: 4.0, driftSpeed: 1.7 },
      { id: 'tg-hammer-2', type: 'pendulum_hammer', position: { x: 286, y: 7.2, z: 4 }, rotationY: Math.PI / 2, length: 4.5, hammerRadius: 1.35, maxAngleRad: 0.92, frequencyHz: 0.56, phaseOffset: 1.1, lethal: true }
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
