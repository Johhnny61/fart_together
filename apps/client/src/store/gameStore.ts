import { create } from 'zustand';
import type { RoomPhase } from '@fart-together/shared';
import type { AudioVolumeSettings } from '../game/audio/AudioManager';
import type { ConnectionStatus, NetworkPlayerMeta } from '../game/network/NetworkClient';
import type { QualityLevel } from '../game/quality/QualityProfile';

export type ScreenMode = 'menu' | 'lobby' | 'playing';
export type ModalKind = 'none' | 'settings' | 'how_to_play' | 'join_room' | 'pause';

interface GameStoreState {
  sceneReady: boolean;
  screen: ScreenMode;
  modal: ModalKind;
  nickname: string;
  connectionStatus: ConnectionStatus;
  roomId: string;
  sessionId: string;
  phase: RoomPhase;
  levelId: string;
  checkpointIndex: number;
  countdownRemainingMs: number;
  raftHealth: number;
  maxRaftHealth: number;
  players: NetworkPlayerMeta[];
  lastEvent: string;
  errorMessage: string;
  quality: QualityLevel;
  audio: AudioVolumeSettings;
  setSceneReady: (ready: boolean) => void;
  setScreen: (screen: ScreenMode) => void;
  setModal: (modal: ModalKind) => void;
  setNickname: (nickname: string) => void;
  setConnectionStatus: (status: ConnectionStatus) => void;
  setRoomSnapshot: (snapshot: {
    roomId: string;
    sessionId: string;
    phase: RoomPhase;
    levelId: string;
    checkpointIndex: number;
    countdownRemainingMs: number;
    raftHealth: number;
    maxRaftHealth: number;
    players: NetworkPlayerMeta[];
  }) => void;
  setLastEvent: (event: string) => void;
  setErrorMessage: (message: string) => void;
  setQuality: (quality: QualityLevel) => void;
  setAudioSettings: (audio: AudioVolumeSettings) => void;
  resetSession: () => void;
}

export const useGameStore = create<GameStoreState>((set) => ({
  sceneReady: false,
  screen: 'menu',
  modal: 'none',
  nickname: 'Hippo',
  connectionStatus: 'disconnected',
  roomId: '',
  sessionId: '',
  phase: 'WAITING',
  levelId: 'training',
  checkpointIndex: 0,
  countdownRemainingMs: 0,
  raftHealth: 4,
  maxRaftHealth: 4,
  players: [],
  lastEvent: '',
  errorMessage: '',
  quality: 'medium',
  audio: {
    master: 0.75,
    sfx: 0.85,
    music: 0.45,
    water: 0.55,
    muted: false
  },
  setSceneReady: (sceneReady) => set({ sceneReady }),
  setScreen: (screen) => set({ screen }),
  setModal: (modal) => set({ modal }),
  setNickname: (nickname) => set({ nickname }),
  setConnectionStatus: (connectionStatus) => set({ connectionStatus }),
  setRoomSnapshot: (snapshot) =>
    set({
      roomId: snapshot.roomId,
      sessionId: snapshot.sessionId,
      phase: snapshot.phase,
      levelId: snapshot.levelId,
      checkpointIndex: snapshot.checkpointIndex,
      countdownRemainingMs: snapshot.countdownRemainingMs,
      raftHealth: snapshot.raftHealth,
      maxRaftHealth: snapshot.maxRaftHealth,
      players: snapshot.players,
      screen: snapshot.phase === 'WAITING' ? 'lobby' : 'playing'
    }),
  setLastEvent: (lastEvent) => set({ lastEvent }),
  setErrorMessage: (errorMessage) => set({ errorMessage }),
  setQuality: (quality) => set({ quality }),
  setAudioSettings: (audio) => set({ audio }),
  resetSession: () =>
    set({
      screen: 'menu',
      modal: 'none',
      roomId: '',
      sessionId: '',
      phase: 'WAITING',
      checkpointIndex: 0,
      countdownRemainingMs: 0,
      players: [],
      lastEvent: ''
    })
}));
