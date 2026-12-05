export type CharacterColor = 'red' | 'blue' | 'green' | 'yellow';

export interface CharacterConfig {
  id: string;
  nickname: string;
  color: CharacterColor;
  /** Angular position on the raft circumference in radians. */
  angle: number;
}

export const CHARACTER_PALETTE: Readonly<Record<CharacterColor, string>> = {
  red: '#e87a3d',
  blue: '#2bb8d6',
  green: '#7dd94a',
  yellow: '#4c566a'
};
