import type { PlayerColor } from '@fart-together/shared';

export type CharacterColor = PlayerColor;

export interface CharacterConfig {
  id: string;
  nickname: string;
  color: CharacterColor;
  /** Angular position on the raft circumference in radians. */
  angle: number;
}

export const CHARACTER_PALETTE: Readonly<Record<CharacterColor, string>> = {
  brown: '#9c6644',
  pink: '#f472b6',
  cyan: '#22d3ee',
  lime: '#84cc16',
  purple: '#a855f7',
  gold: '#eab308',
  orange: '#f97316',
  red: '#e87a3d',
  blue: '#2bb8d6',
  green: '#7dd94a',
  yellow: '#4c566a'
};
