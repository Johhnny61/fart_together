export type { CharacterColor, CharacterConfig } from './CharacterConfig';
export { CharacterManager } from './CharacterManager';
export {
  calculateCharacterPosition,
  calculateInwardYaw,
  distributeCharacterAngles
} from './CharacterPlacement';
export { CharacterVisual } from './CharacterVisual';
export type {
  CharacterModelInstance,
  CharacterModelProvider,
  CharacterMotion
} from './CharacterVisual';
export { HippoGltfProvider } from './HippoGltfProvider';
