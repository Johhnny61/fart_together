import { create } from 'zustand';
import type { HippoHat, MedalTier, RoomPhase } from '@fart-together/shared';
import type { AudioVolumeSettings } from '../game/audio/AudioManager';
import type { ConnectionStatus, NetworkPlayerMeta } from '../game/network/NetworkClient';
import type { QualityLevel } from '../game/quality/QualityProfile';

export interface LevelRecord {
  bestMs: number;
  medal: MedalTier;
}

const MEDAL_RANK: Record<MedalTier, number> = { none: 0, bronze: 1, silver: 2, gold: 3 };

function loadStoredHat(): HippoHat {
  if (typeof window === 'undefined') return 'none';
  const raw = window.localStorage?.getItem('ft_hat');
  return raw === 'crown' || raw === 'duck' || raw === 'pirate' || raw === 'glasses' ? raw : 'none';
}

function loadStoredRecords(): Record<string, LevelRecord> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage?.getItem('ft_records');
    return raw ? (JSON.parse(raw) as Record<string, LevelRecord>) : {};
  } catch {
    return {};
  }
}

export type ScreenMode = 'menu' | 'lobby' | 'playing';
export type ModalKind = 'none' | 'settings' | 'how_to_play' | 'join_room' | 'pause';

interface GameStoreState {
  sceneReady: boolean;
  screen: ScreenMode;
  modal: ModalKind;
  nickname: string;
  hat: HippoHat;
  bestRecords: Record<string, LevelRecord>;
  connectionStatus: ConnectionStatus;
  roomId: string;
  sessionId: string;
  phase: RoomPhase;
  levelId: string;
  currentLevelIndex: number;
  totalLevels: number;
  checkpointIndex: number;
  countdownRemainingMs: number;
  levelElapsedMs: number;
  totalCampaignMs: number;
  nextLevelCountdownMs: number;
  raftHealth: number;
  maxRaftHealth: number;
  deathCount: number;
  trackProgress: number;
  gasEnergy: number;
  pingMs: number | null;
  players: NetworkPlayerMeta[];
  lastEvent: string;
  errorMessage: string;
  quality: QualityLevel;
  audio: AudioVolumeSettings;
  setSceneReady: (ready: boolean) => void;
  setScreen: (screen: ScreenMode) => void;
  setModal: (modal: ModalKind) => void;
  setNickname: (nickname: string) => void;
  setHat: (hat: HippoHat) => void;
  recordLevelCompletion: (levelId: string, elapsedMs: number, medal: MedalTier) => void;
  setConnectionStatus: (status: ConnectionStatus) => void;
  setRoomSnapshot: (snapshot: {
    roomId: string;
    sessionId: string;
    phase: RoomPhase;
    levelId: string;
    currentLevelIndex: number;
    totalLevels: number;
    checkpointIndex: number;
    countdownRemainingMs: number;
    levelElapsedMs: number;
    totalCampaignMs: number;
    nextLevelCountdownMs: number;
    raftHealth: number;
    maxRaftHealth: number;
    deathCount: number;
    trackProgress: number;
    players: NetworkPlayerMeta[];
  }) => void;
  setGasEnergy: (energy: number) => void;
  setPingMs: (pingMs: number | null) => void;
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
  hat: loadStoredHat(),
  bestRecords: loadStoredRecords(),
  connectionStatus: 'disconnected',
  roomId: '',
  sessionId: '',
  phase: 'LOBBY',
  levelId: 'canyon-start',
  currentLevelIndex: 0,
  totalLevels: 5,
  checkpointIndex: 0,
  countdownRemainingMs: 0,
  levelElapsedMs: 0,
  totalCampaignMs: 0,
  nextLevelCountdownMs: 0,
  raftHealth: 4,
  maxRaftHealth: 4,
  deathCount: 0,
  trackProgress: 0,
  gasEnergy: 100,
  pingMs: null,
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
  setHat: (hat) => {
    if (typeof window !== 'undefined') {
      window.localStorage?.setItem('ft_hat', hat);
    }
    set({ hat });
  },
  recordLevelCompletion: (levelId, elapsedMs, medal) =>
    set((state) => {
      const prev = state.bestRecords[levelId];
      const nextBestMs = prev ? Math.min(prev.bestMs, elapsedMs) : elapsedMs;
      const nextMedal =
        prev && MEDAL_RANK[prev.medal] > MEDAL_RANK[medal] ? prev.medal : medal;
      const nextRecords = {
        ...state.bestRecords,
        [levelId]: { bestMs: nextBestMs, medal: nextMedal }
      };
      if (typeof window !== 'undefined') {
        try {
          window.localStorage?.setItem('ft_records', JSON.stringify(nextRecords));
        } catch {
          // ignore storage quota errors
        }
      }
      return { bestRecords: nextRecords };
    }),
  setConnectionStatus: (connectionStatus) => set({ connectionStatus }),
  setRoomSnapshot: (snapshot) =>
    set({
      roomId: snapshot.roomId,
      sessionId: snapshot.sessionId,
      phase: snapshot.phase,
      levelId: snapshot.levelId,
      currentLevelIndex: snapshot.currentLevelIndex,
      totalLevels: snapshot.totalLevels,
      checkpointIndex: snapshot.checkpointIndex,
      countdownRemainingMs: snapshot.countdownRemainingMs,
      levelElapsedMs: snapshot.levelElapsedMs,
      totalCampaignMs: snapshot.totalCampaignMs,
      nextLevelCountdownMs: snapshot.nextLevelCountdownMs,
      raftHealth: snapshot.raftHealth,
      maxRaftHealth: snapshot.maxRaftHealth,
      deathCount: snapshot.deathCount,
      trackProgress: snapshot.trackProgress,
      players: snapshot.players,
      screen: snapshot.phase === 'LOBBY' ? 'lobby' : 'playing'
    }),
  setLastEvent: (lastEvent) => set({ lastEvent }),
  setGasEnergy: (gasEnergy) => set({ gasEnergy }),
  setPingMs: (pingMs) => set({ pingMs }),
  setErrorMessage: (errorMessage) => set({ errorMessage }),
  setQuality: (quality) => set({ quality }),
  setAudioSettings: (audio) => set({ audio }),
  resetSession: () =>
    set({
      screen: 'menu',
      modal: 'none',
      roomId: '',
      sessionId: '',
      phase: 'LOBBY',
      levelId: 'canyon-start',
      currentLevelIndex: 0,
      checkpointIndex: 0,
      countdownRemainingMs: 0,
      levelElapsedMs: 0,
      totalCampaignMs: 0,
      nextLevelCountdownMs: 0,
      pingMs: null,
      players: [],
      lastEvent: ''
    })
}));
