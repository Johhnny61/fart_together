import { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { GAME_CONFIG, getLevelById } from '@fart-together/game-config';
import {
  PROTOCOL_VERSION,
  SERVER_EVENT,
  type HippoHat,
  type MedalTier,
  type PlayerColor,
  type StartSide
} from '@fart-together/shared';
import { AudioManager, type AudioVolumeSettings } from './game/audio/AudioManager';
import { EngineManager } from './game/EngineManager';
import { InputManager } from './game/input/InputManager';
import { NetworkClient } from './game/network/NetworkClient';
import type { QualityLevel } from './game/quality/QualityProfile';
import { SceneManager } from './game/SceneManager';
import { useGameStore } from './store/gameStore';
import { GameOverlays, type UiActions } from './ui/GameOverlays';
import './styles.css';

function getServerUrl(): { serverUrl: string; inviteRoomId?: string } {
  const params = new URLSearchParams(window.location.search);
  const envUrl = import.meta.env.VITE_SERVER_URL?.trim();
  const host = window.location.hostname || 'localhost';
  const fallbackUrl = host === 'localhost' || host === '127.0.0.1' ? 'ws://localhost:2567' : `ws://${host}:2567`;
  const serverUrl = params.get('server') || envUrl || fallbackUrl;
  const inviteRoomId = params.get('room') || undefined;
  return { serverUrl, inviteRoomId };
}

function GameShell() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneReady = useGameStore((s) => s.sceneReady);
  const screen = useGameStore((s) => s.screen);
  const setSceneReady = useGameStore((s) => s.setSceneReady);
  const setConnectionStatus = useGameStore((s) => s.setConnectionStatus);
  const setRoomSnapshot = useGameStore((s) => s.setRoomSnapshot);
  const setLastEvent = useGameStore((s) => s.setLastEvent);
  const setGasEnergy = useGameStore((s) => s.setGasEnergy);
  const setPingMs = useGameStore((s) => s.setPingMs);
  const setTransportMode = useGameStore((s) => s.setTransportMode);
  const setErrorMessage = useGameStore((s) => s.setErrorMessage);
  const setModal = useGameStore((s) => s.setModal);
  const setAudioSettings = useGameStore((s) => s.setAudioSettings);
  const setQuality = useGameStore((s) => s.setQuality);
  const resetSession = useGameStore((s) => s.resetSession);

  const gasEnergy = useGameStore((s) => s.gasEnergy);
  const [renderFps, setRenderFps] = useState(0);
  const [portraitDismissed, setPortraitDismissed] = useState(false);
  const inputRef = useRef(new InputManager());
  const audioRef = useRef(new AudioManager());
  const sceneRef = useRef<SceneManager | undefined>(undefined);
  const networkRef = useRef<NetworkClient | undefined>(undefined);

  useEffect(() => {
    const preventDefault = (event: Event) => {
      event.preventDefault();
    };
    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length <= 1) return;
      const target = event.target;
      const isGameControl =
        target instanceof Element &&
        (Boolean(target.closest('.touch-controls-left, .touch-controls-right')) ||
          target.tagName === 'CANVAS');
      if (!isGameControl) {
        event.preventDefault();
      }
    };

    document.addEventListener('gesturestart', preventDefault, { passive: false });
    document.addEventListener('gesturechange', preventDefault, { passive: false });
    document.addEventListener('gestureend', preventDefault, { passive: false });
    document.addEventListener('dblclick', preventDefault, { passive: false });
    document.addEventListener('contextmenu', preventDefault, { passive: false });
    document.addEventListener('touchstart', onTouchStart, { passive: false });

    return () => {
      document.removeEventListener('gesturestart', preventDefault);
      document.removeEventListener('gesturechange', preventDefault);
      document.removeEventListener('gestureend', preventDefault);
      document.removeEventListener('dblclick', preventDefault);
      document.removeEventListener('contextmenu', preventDefault);
      document.removeEventListener('touchstart', onTouchStart);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engineManager = new EngineManager(canvas);
    const input = inputRef.current;
    const audio = audioRef.current;
    input.attach();
    const { serverUrl, inviteRoomId } = getServerUrl();

    const networkClient = new NetworkClient(serverUrl, {
      onStatusChange: (status) => {
        setConnectionStatus(status);
        if (status === 'disconnected') setPingMs(null);
      },
      onPingChange: (pingMs) => setPingMs(pingMs),
      onTransportModeChange: (mode) => setTransportMode(mode),
      onRoomClosed: (reason) => {
        audio.stopMusic();
        sceneRef.current?.syncNetworkPlayers([]);
        resetSession();
        setErrorMessage(reason);
      },
      onRoomChange: (info) => {
        const lvl = getLevelById(info.levelId);
        const startX = lvl.startPosition.x;
        const finishX = lvl.finishZone.position.x;
        const trackProgress = Math.max(0, Math.min(1, (info.raftX - startX) / Math.max(1, finishX - startX)));
        setRoomSnapshot({ ...info, trackProgress });
        sceneRef.current?.syncNetworkPlayers(info.players);
        sceneRef.current?.setLevel(info.levelId, info.checkpointIndex);
        if (info.phase === 'LEVEL_COMPLETE') {
          const lvl = getLevelById(info.levelId);
          const sec = info.levelElapsedMs / 1000;
          let medal: MedalTier = 'none';
          if (lvl.medalTimes) {
            if (sec <= lvl.medalTimes.gold) medal = 'gold';
            else if (sec <= lvl.medalTimes.silver) medal = 'silver';
            else if (sec <= lvl.medalTimes.bronze) medal = 'bronze';
          }
          useGameStore.getState().recordLevelCompletion(info.levelId, info.levelElapsedMs, medal);
        }
      },
      onGameEvent: (event) => {
        setLastEvent(event.type);
        if (event.type === SERVER_EVENT.started) audio.startMusic();
        if (event.type === SERVER_EVENT.checkpoint) audio.playCheckpoint();
        if (event.type === SERVER_EVENT.died) {
          audio.playDeath();
          sceneRef.current?.triggerSplash();
        }
        if (event.type === SERVER_EVENT.respawned) audio.playRespawn();
        if (event.type === SERVER_EVENT.finished) audio.playVictory();
      }
    });
    networkRef.current = networkClient;

    let cancelled = false;
    let lastFpsUpdate = 0;
    let wasGasPressed = false;
    let lastTickMs = performance.now();
    const gasTapTimes: number[] = [];
    let superBoostUntil = 0;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === 'Escape' && useGameStore.getState().screen === 'playing') {
        const currentModal = useGameStore.getState().modal;
        setModal(currentModal === 'pause' ? 'none' : 'pause');
      } else if (
        event.code === 'KeyR' &&
        !event.repeat &&
        useGameStore.getState().screen === 'playing' &&
        useGameStore.getState().phase === 'RACING'
      ) {
        networkRef.current?.sendRespawnCheckpoint();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    void SceneManager.create(engineManager.instance, input).then((manager) => {
      if (cancelled) {
        manager.dispose();
        return;
      }

      sceneRef.current = manager;
      manager.setNetworkClient(networkClient);
      manager.applyQualityProfile(useGameStore.getState().quality);

      if (inviteRoomId) {
        void networkClient
          .connect({ roomId: inviteRoomId, nickname: useGameStore.getState().nickname })
          .catch((err) => {
            setErrorMessage(err instanceof Error ? err.message : 'Unable to join invited room.');
          });
      }

      engineManager.start(() => {
        const now = performance.now();
        const dt = Math.min((now - lastTickMs) / 1000, 0.05);
        lastTickMs = now;
        const gasPressed = input.isPressed('gas');
        const currentEnergy = useGameStore.getState().gasEnergy;
        const canGas = gasPressed && currentEnergy > 0.5;
        if (canGas && !wasGasPressed) {
          gasTapTimes.push(now);
          while (gasTapTimes.length > 0 && now - gasTapTimes[0]! > GAME_CONFIG.gas.superBoostTapWindowMs) {
            gasTapTimes.shift();
          }
          if (gasTapTimes.length >= 3) {
            gasTapTimes.length = 0;
            superBoostUntil = now + GAME_CONFIG.gas.superBoostDurationMs;
            audio.playSuperBoost();
            sceneRef.current?.triggerSuperBoostRecoil();
          } else {
            audio.playGas();
            sceneRef.current?.triggerGasRecoil();
          }
        }
        wasGasPressed = canGas;
        void superBoostUntil;

        const nextEnergy = gasPressed
          ? Math.max(0, currentEnergy - dt * GAME_CONFIG.gas.drainPerSecond)
          : Math.min(100, currentEnergy + dt * GAME_CONFIG.gas.regenPerSecond);
        if (Math.abs(nextEnergy - currentEnergy) > 0.25) {
          setGasEnergy(nextEnergy);
        }

        manager.render();
        if (now - lastFpsUpdate > 500) {
          lastFpsUpdate = now;
          setRenderFps(Math.round(engineManager.instance.getFps()));
        }
      });
      setSceneReady(true);
    });

    return () => {
      cancelled = true;
      window.removeEventListener('keydown', onKeyDown);
      setSceneReady(false);
      audio.dispose();
      networkClient.dispose();
      networkRef.current = undefined;
      sceneRef.current?.dispose();
      sceneRef.current = undefined;
      input.dispose();
      engineManager.dispose();
    };
  }, [resetSession, setConnectionStatus, setErrorMessage, setGasEnergy, setLastEvent, setModal, setPingMs, setRoomSnapshot, setSceneReady, setTransportMode]);

  const actions: UiActions = useMemo(
    () => ({
      onQuickPlay: () => {
        setErrorMessage('');
        const { nickname, hat, hippoColor, startSide } = useGameStore.getState();
        void networkRef.current?.connect({ nickname, hat, color: hippoColor, startSide }).catch((err) => {
          setErrorMessage(err instanceof Error ? err.message : 'Unable to connect to server.');
        });
      },
      onCreateRoom: () => {
        setErrorMessage('');
        const { nickname, hat, hippoColor, startSide } = useGameStore.getState();
        void networkRef.current?.connect({ nickname, hat, color: hippoColor, startSide }).catch((err) => {
          setErrorMessage(err instanceof Error ? err.message : 'Unable to create room.');
        });
      },
      onJoinRoom: (roomId: string) => {
        setErrorMessage('');
        const { nickname, hat, hippoColor, startSide } = useGameStore.getState();
        void networkRef.current
          ?.connect({ roomId, nickname, hat, color: hippoColor, startSide })
          .then(() => setModal('none'))
          .catch((err) => {
            setErrorMessage(err instanceof Error ? err.message : 'Room not found.');
          });
      },
      onSelectHat: (hat: HippoHat) => {
        useGameStore.getState().setHat(hat);
        networkRef.current?.sendSelectHat(hat);
      },
      onSelectSide: (startSide: StartSide) => {
        useGameStore.getState().setStartSide(startSide);
        networkRef.current?.sendSelectSide(startSide);
      },
      onSelectColor: (color: PlayerColor) => {
        useGameStore.getState().setHippoColor(color);
        networkRef.current?.sendSelectColor(color);
      },
      onRestartLevel: () => {
        setModal('none');
        networkRef.current?.sendRestartLevel();
      },
      onRespawnCheckpoint: () => {
        setModal('none');
        networkRef.current?.sendRespawnCheckpoint();
      },
      onToggleReady: () => {
        const state = useGameStore.getState();
        const local = state.players.find((p) => p.id === state.sessionId);
        networkRef.current?.sendReady(!(local?.ready ?? false));
      },
      onSelectLevel: (levelId: string) => {
        networkRef.current?.sendSelectLevel(levelId);
      },
      onStartRace: () => {
        networkRef.current?.sendStart();
      },
      onNextLevel: () => {
        networkRef.current?.sendNextLevel();
      },
      onRestartCampaign: () => {
        networkRef.current?.sendRestartCampaign();
      },
      onLeaveRoom: () => {
        audioRef.current.stopMusic();
        sceneRef.current?.syncNetworkPlayers([]);
        resetSession();
        void networkRef.current?.leave();
      },
      onUpdateAudio: (partial: Partial<AudioVolumeSettings>) => {
        audioRef.current.updateSettings(partial);
        setAudioSettings(audioRef.current.volumeSettings);
      },
      onUpdateQuality: (quality: QualityLevel) => {
        setQuality(quality);
        sceneRef.current?.applyQualityProfile(quality);
      }
    }),
    [resetSession, setAudioSettings, setErrorMessage, setModal, setQuality]
  );

  return (
    <main className="game-shell">
      <canvas ref={canvasRef} className="game-canvas" aria-label="Fart Together game viewport" />
      {screen !== 'playing' && (
        <>
          <header className="game-brand" aria-label="Game status">
            <span className="game-brand__eyebrow">CO-OP WATER RUN</span>
            <h1>Fart Together</h1>
          </header>
          <aside className="scene-status">
            <span className="scene-status__dot" />
            <span>{sceneReady ? 'World online' : 'Preparing world'}</span>
            <span className="scene-status__divider">·</span>
            <span>{renderFps || '—'} FPS</span>
            <span className="scene-status__divider">·</span>
            <span>Protocol v{PROTOCOL_VERSION}</span>
          </aside>
        </>
      )}
      <GameOverlays actions={actions} />
      {screen === 'playing' && (
        <>
          {!portraitDismissed && (
            <div className="portrait-hint" role="status">
              <span>📱 Поверните телефон горизонтально для удобной игры</span>
              <button
                type="button"
                className="portrait-hint__close"
                aria-label="Скрыть подсказку"
                onClick={() => setPortraitDismissed(true)}
              >
                ✕
              </button>
            </div>
          )}
          <p className="scene-hint">A / D: Move around rim · Space / GAS: Propel · R: Checkpoint</p>
          <nav className="touch-controls-left" aria-label="Steering controls">
            <button
              type="button"
              className="touch-btn touch-btn--steer"
              aria-label="Поворот влево"
              onPointerDown={(event) => inputRef.current.onPointerDown('left', event)}
              onPointerUp={(event) => inputRef.current.onPointerUp('left', event)}
              onPointerLeave={(event) => inputRef.current.onPointerUp('left', event)}
              onPointerCancel={(event) => inputRef.current.onPointerUp('left', event)}
              onLostPointerCapture={(event) => inputRef.current.onPointerUp('left', event)}
            >
              ◄
            </button>
            <button
              type="button"
              className="touch-btn touch-btn--steer"
              aria-label="Поворот вправо"
              onPointerDown={(event) => inputRef.current.onPointerDown('right', event)}
              onPointerUp={(event) => inputRef.current.onPointerUp('right', event)}
              onPointerLeave={(event) => inputRef.current.onPointerUp('right', event)}
              onPointerCancel={(event) => inputRef.current.onPointerUp('right', event)}
              onLostPointerCapture={(event) => inputRef.current.onPointerUp('right', event)}
            >
              ►
            </button>
          </nav>
          <nav className="touch-controls-right" aria-label="Gas and checkpoint controls">
            <button
              type="button"
              className="touch-btn touch-btn--checkpoint"
              aria-label="Чекпоинт"
              onClick={actions.onRespawnCheckpoint}
            >
              ↻ Чекпоинт
            </button>
            <button
              type="button"
              className="touch-btn touch-btn--gas"
              aria-label="ГАЗ"
              style={{
                background: `radial-gradient(circle, #f2664e 0%, #c93d28 100%)`,
                boxShadow: `0 0 0 ${Math.round((gasEnergy / 100) * 5)}px rgb(255 226 139 / 45%), 0 8px 24px rgb(8 47 73 / 45%)`
              }}
              onPointerDown={(event) => inputRef.current.onPointerDown('gas', event)}
              onPointerUp={(event) => inputRef.current.onPointerUp('gas', event)}
              onPointerLeave={(event) => inputRef.current.onPointerUp('gas', event)}
              onPointerCancel={(event) => inputRef.current.onPointerUp('gas', event)}
              onLostPointerCapture={(event) => inputRef.current.onPointerUp('gas', event)}
            >
              <span>ГАЗ</span>
              <small>{Math.round(gasEnergy)}%</small>
            </button>
          </nav>
        </>
      )}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<GameShell />);
