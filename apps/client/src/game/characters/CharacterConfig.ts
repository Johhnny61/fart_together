export type CharacterColor = 'red' | 'blue' | 'green' | 'yellow';

export interface CharacterConfig {
  id: string;
  nickname: string;
  color: CharacterColor;
  /** Angular position on the raft circumference in radians. */
  angle: number;
}

export const CHARACTER_PALETTE: Readonly<Record<CharacterColor, string>> = {
  red: '#f05d58',
  blue: '#55c9f4',
  green: '#85d86d',
  yellow: '#f5ce54'
};
