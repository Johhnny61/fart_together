import { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { getLevelById } from '@fart-together/game-config';
import { PROTOCOL_VERSION, SERVER_EVENT } from '@fart-together/shared';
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
  const setErrorMessage = useGameStore((s) => s.setErrorMessage);
  const setModal = useGameStore((s) => s.setModal);
  const setAudioSettings = useGameStore((s) => s.setAudioSettings);
  const setQuality = useGameStore((s) => s.setQuality);
  const resetSession = useGameStore((s) => s.resetSession);

  const [renderFps, setRenderFps] = useState(0);
  const inputRef = useRef(new InputManager());
  const audioRef = useRef(new AudioManager());
  const sceneRef = useRef<SceneManager | undefined>(undefined);
  const networkRef = useRef<NetworkClient | undefined>(undefined);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engineManager = new EngineManager(canvas);
    const input = inputRef.current;
    const audio = audioRef.current;
    input.attach();
    const { serverUrl, inviteRoomId } = getServerUrl();

    const networkClient = new NetworkClient(serverUrl, {
      onStatusChange: (status) => setConnectionStatus(status),
      onRoomChange: (info) => {
        const lvl = getLevelById(info.levelId);
        const startX = lvl.startPosition.x;
        const finishX = lvl.finishZone.position.x;
        const trackProgress = Math.max(0, Math.min(1, (info.raftX - startX) / Math.max(1, finishX - startX)));
        setRoomSnapshot({ ...info, trackProgress });
        sceneRef.current?.syncNetworkPlayers(info.players);
        sceneRef.current?.setLevel(info.levelId, info.checkpointIndex);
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

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === 'Escape' && useGameStore.getState().screen === 'playing') {
        const currentModal = useGameStore.getState().modal;
        setModal(currentModal === 'pause' ? 'none' : 'pause');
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
        if (gasPressed && !wasGasPressed) {
          audio.playGas();
          sceneRef.current?.triggerGasRecoil();
        }
        wasGasPressed = gasPressed;

        const currentEnergy = useGameStore.getState().gasEnergy;
        const nextEnergy = gasPressed
          ? Math.max(0, currentEnergy - dt * 18)
          : Math.min(100, currentEnergy + dt * 60);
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
  }, [setConnectionStatus, setErrorMessage, setGasEnergy, setLastEvent, setModal, setRoomSnapshot, setSceneReady]);

  const actions: UiActions = useMemo(
    () => ({
      onQuickPlay: () => {
        setErrorMessage('');
        const { nickname } = useGameStore.getState();
        void networkRef.current?.connect({ nickname }).catch((err) => {
          setErrorMessage(err instanceof Error ? err.message : 'Unable to connect to server.');
        });
      },
      onCreateRoom: () => {
        setErrorMessage('');
        const { nickname } = useGameStore.getState();
        void networkRef.current?.connect({ nickname }).catch((err) => {
          setErrorMessage(err instanceof Error ? err.message : 'Unable to create room.');
        });
      },
      onJoinRoom: (roomId: string) => {
        setErrorMessage('');
        const { nickname } = useGameStore.getState();
        void networkRef.current
          ?.connect({ roomId, nickname })
          .then(() => setModal('none'))
          .catch((err) => {
            setErrorMessage(err instanceof Error ? err.message : 'Room not found.');
          });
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
        void networkRef.current?.leave().then(() => resetSession());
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
          <p className="scene-hint">A / D: Move around rim · Space / GAS: Propel</p>
          <nav className="touch-controls" aria-label="Character controls">
            <button
              type="button"
              aria-label="Move counterclockwise"
              onPointerDown={(event) => inputRef.current.onPointerDown('left', event)}
              onPointerUp={(event) => inputRef.current.onPointerUp('left', event)}
              onPointerCancel={(event) => inputRef.current.onPointerUp('left', event)}
              onLostPointerCapture={(event) => inputRef.current.onPointerUp('left', event)}
            >
              ◀
            </button>
            <button
              type="button"
              className="touch-controls__gas"
              aria-label="Gas"
              onPointerDown={(event) => inputRef.current.onPointerDown('gas', event)}
              onPointerUp={(event) => inputRef.current.onPointerUp('gas', event)}
              onPointerCancel={(event) => inputRef.current.onPointerUp('gas', event)}
              onLostPointerCapture={(event) => inputRef.current.onPointerUp('gas', event)}
            >
              GAS
            </button>
            <button
              type="button"
              aria-label="Move clockwise"
              onPointerDown={(event) => inputRef.current.onPointerDown('right', event)}
              onPointerUp={(event) => inputRef.current.onPointerUp('right', event)}
              onPointerCancel={(event) => inputRef.current.onPointerUp('right', event)}
              onLostPointerCapture={(event) => inputRef.current.onPointerUp('right', event)}
            >
              ▶
            </button>
          </nav>
        </>
      )}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<GameShell />);
