import { useState } from 'react';
import { LEVELS, getLevelById } from '@fart-together/game-config';
import {
  HIPPO_COLORS,
  type HippoHat,
  type MedalTier,
  type MedalTimesConfig,
  type PlayerColor,
  type StartSide
} from '@fart-together/shared';
import type { AudioVolumeSettings } from '../game/audio/AudioManager';
import type { QualityLevel } from '../game/quality/QualityProfile';
import { useGameStore } from '../store/gameStore';

export interface UiActions {
  onQuickPlay: () => void;
  onCreateRoom: () => void;
  onJoinRoom: (roomId: string) => void;
  onToggleReady: () => void;
  onSelectLevel: (levelId: string) => void;
  onSelectHat: (hat: HippoHat) => void;
  onSelectSide: (side: StartSide) => void;
  onSelectColor: (color: PlayerColor) => void;
  onRestartLevel: () => void;
  onRespawnCheckpoint: () => void;
  onStartRace: () => void;
  onNextLevel: () => void;
  onRestartCampaign: () => void;
  onLeaveRoom: () => void;
  onUpdateAudio: (partial: Partial<AudioVolumeSettings>) => void;
  onUpdateQuality: (quality: QualityLevel) => void;
}

const SIDE_OPTIONS: ReadonlyArray<{ id: StartSide; label: string }> = [
  { id: 'back', label: 'Сзади' },
  { id: 'left', label: 'Слева' },
  { id: 'right', label: 'Справа' },
  { id: 'front', label: 'Спереди' }
];

const COLOR_LABELS: Readonly<Record<string, string>> = {
  brown: 'Коричневый',
  pink: 'Розовый',
  cyan: 'Голубой',
  lime: 'Салатовый',
  purple: 'Фиолетовый',
  gold: 'Золотой',
  orange: 'Оранжевый'
};

const HAT_OPTIONS: ReadonlyArray<{ id: HippoHat; label: string }> = [
  { id: 'none', label: 'Без шапки' },
  { id: 'crown', label: '👑 Корона' },
  { id: 'duck', label: '🦆 Утёнок' },
  { id: 'pirate', label: '🏴‍☠️ Пиратская шляпа' },
  { id: 'glasses', label: '🕶️ Очки' }
];

function computeMedal(elapsedMs: number, medalTimes?: MedalTimesConfig): MedalTier {
  if (!medalTimes) return 'none';
  const sec = elapsedMs / 1000;
  if (sec <= medalTimes.gold) return 'gold';
  if (sec <= medalTimes.silver) return 'silver';
  if (sec <= medalTimes.bronze) return 'bronze';
  return 'none';
}

function medalLabel(medal: MedalTier): string {
  switch (medal) {
    case 'gold':
      return '🥇 Золото';
    case 'silver':
      return '🥈 Серебро';
    case 'bronze':
      return '🥉 Бронза';
    case 'none':
      return '—';
  }
}

function formatRaceTime(ms: number): string {
  const totalCentis = Math.floor(Math.max(0, ms) / 10);
  const centis = totalCentis % 100;
  const totalSeconds = Math.floor(totalCentis / 100);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
}

export function GameOverlays({ actions }: { actions: UiActions }) {
  const {
    screen,
    modal,
    nickname,
    hat,
    bestRecords,
    connectionStatus,
    roomId,
    sessionId,
    phase,
    levelId,
    currentLevelIndex,
    totalLevels,
    checkpointIndex,
    countdownRemainingMs,
    levelElapsedMs,
    totalCampaignMs,
    nextLevelCountdownMs,
    raftHealth,
    maxRaftHealth,
    deathCount,
    trackProgress,
    gasEnergy,
    pingMs,
    transportMode,
    hostId,
    isHost,
    players,
    errorMessage,
    quality,
    audio,
    setModal,
    setNickname,
    setErrorMessage
  } = useGameStore();

  const [joinCode, setJoinCode] = useState('');
  const [copiedLabel, setCopiedLabel] = useState('');

  const level = getLevelById(levelId);
  const localPlayer = players.find((p) => p.id === sessionId);
  const currentMedal = computeMedal(levelElapsedMs, level.medalTimes);
  const bestRecord = bestRecords[level.id];

  const copyText = (text: string, label: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedLabel(label);
    setTimeout(() => setCopiedLabel(''), 1800);
  };

  return (
    <>
      {screen === 'menu' && (
        <section className="overlay-backdrop" aria-label="Main Menu">
          <div className="panel-card">
            <span className="panel-eyebrow">CO-OP WATER RUN</span>
            <h2>Fart Together</h2>
            <label className="field-label">
              Nickname
              <input
                type="text"
                maxLength={20}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="Hippo"
              />
            </label>
            {errorMessage && <p className="panel-error">{errorMessage}</p>}
            <div className="button-stack">
              <button type="button" className="btn-primary" onClick={actions.onQuickPlay}>
                Play
              </button>
              <button type="button" className="btn-secondary" onClick={actions.onCreateRoom}>
                Create Room
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setErrorMessage('');
                  setModal('join_room');
                }}
              >
                Join Room
              </button>
              <div className="button-row">
                <button type="button" className="btn-ghost" onClick={() => setModal('settings')}>
                  Settings
                </button>
                <button type="button" className="btn-ghost" onClick={() => setModal('how_to_play')}>
                  How to Play
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {screen === 'lobby' && (
        <section className="overlay-backdrop" aria-label="Room Lobby">
          <div className="panel-card panel-card--wide">
            <div className="panel-header">
              <div>
                <span className="panel-eyebrow">ROOM LOBBY</span>
                <h2>Code: {roomId || '—'}</h2>
              </div>
              <div className="button-row">
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => copyText(roomId, 'Code copied!')}
                >
                  Copy Code
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() =>
                    copyText(`${window.location.origin}?room=${roomId}`, 'Invite link copied!')
                  }
                >
                  Copy Invite Link
                </button>
              </div>
            </div>
            {copiedLabel && <p className="panel-success">{copiedLabel}</p>}

            <label className="field-label">
              Level
              <select value={levelId} onChange={(e) => actions.onSelectLevel(e.target.value)}>
                {LEVELS.map((lvl) => (
                  <option key={lvl.id} value={lvl.id}>
                    {lvl.name} ({lvl.difficulty.label})
                  </option>
                ))}
              </select>
            </label>
            <p className="panel-muted">{level.description}</p>
            {level.medalTimes && (
              <p className="panel-muted">
                🥇 {level.medalTimes.gold}s · 🥈 {level.medalTimes.silver}s · 🥉 {level.medalTimes.bronze}s
                {bestRecord ? ` · Рекорд: ${(bestRecord.bestMs / 1000).toFixed(1)}s (${medalLabel(bestRecord.medal)})` : ''}
              </p>
            )}

            <label className="field-label">
              Аксессуар бегемота
              <select value={hat} onChange={(e) => actions.onSelectHat(e.target.value as HippoHat)}>
                {HAT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="lobby-custom-row">
              <div className="field-label">
                Позиция на плоту
                <div className="chip-group" role="group" aria-label="Позиция на плоту">
                  {SIDE_OPTIONS.map((opt) => {
                    const active = (localPlayer?.startSide ?? 'back') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        className={`chip-btn ${active ? 'chip-btn--active' : ''}`}
                        onClick={() => actions.onSelectSide(opt.id)}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="field-label">
                Цвет бегемота
                <div className="chip-group" role="group" aria-label="Цвет бегемота">
                  {HIPPO_COLORS.map((c) => {
                    const active = localPlayer?.color === c;
                    return (
                      <button
                        key={c}
                        type="button"
                        title={COLOR_LABELS[c] ?? c}
                        className={`color-swatch color-dot--${c} ${active ? 'color-swatch--active' : ''}`}
                        onClick={() => actions.onSelectColor(c)}
                      />
                    );
                  })}
                </div>
              </div>
            </div>

            <ul className="player-list">
              {players.map((p) => {
                const sideLabel = SIDE_OPTIONS.find((s) => s.id === p.startSide)?.label ?? 'Сзади';
                const statusBadge =
                  p.status !== 'connected'
                    ? '🟡 Подключается...'
                    : p.ready
                      ? '🟢 Готов'
                      : '⚪ Ожидание';
                return (
                  <li key={p.id} className="player-row">
                    <span className={`color-dot color-dot--${p.color}`} />
                    <span className="player-row__name">
                      {p.nickname} {p.id === sessionId ? '(You)' : ''}{' '}
                      {p.id === hostId ? '· HOST' : ''} · {sideLabel}
                    </span>
                    <span className="player-row__badge">{statusBadge}</span>
                  </li>
                );
              })}
            </ul>

            {players.length > 1 && !players.every((p) => p.status === 'connected' && p.ready) && (
              <p className="panel-muted">Ожидаем готовности всех игроков...</p>
            )}

            <div className="button-row">
              <button type="button" className="btn-secondary" onClick={actions.onToggleReady}>
                {localPlayer?.ready ? 'Unready' : 'Ready'}
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={
                  (players.length > 1 && !isHost) ||
                  (players.length > 1 && !players.every((p) => p.status === 'connected' && p.ready))
                }
                onClick={actions.onStartRace}
              >
                Start Race
              </button>
              <button type="button" className="btn-ghost" onClick={actions.onLeaveRoom}>
                Leave
              </button>
            </div>
          </div>
        </section>
      )}

      {screen === 'playing' && (
        <>
          {/* Top-Left: Hippo Icon + Gas Energy Bar */}
          <div className="hud-top-left" aria-label="Gas Energy">
            <div className="hud-hippo-badge" title={`Net: ${connectionStatus}`}>
              🦛
            </div>
            <div className="hud-energy-wrap">
              <div className="hud-energy-track">
                <div
                  className="hud-energy-fill"
                  style={{ width: `${Math.max(4, Math.min(100, gasEnergy))}%` }}
                />
              </div>
              <span className="hud-energy-label">GAS {Math.round(gasEnergy)}%</span>
            </div>
          </div>

          {/* Top-Center: Race Timer + Track Progress Bar */}
          <div className="hud-top-center" aria-label="Race Progress">
            <div className="hud-timer">
              {formatRaceTime(levelElapsedMs)}
              {level.medalTimes && currentMedal !== 'none' && (
                <span style={{ marginLeft: 8, fontSize: '0.85em' }}>{medalLabel(currentMedal)}</span>
              )}
            </div>
            <div className="hud-progress-track">
              <div
                className="hud-progress-fill"
                style={{ width: `${Math.max(0, Math.min(100, trackProgress * 100))}%` }}
              />
              {level.checkpoints.map((cp, idx) => {
                const startX = level.startPosition.x;
                const finishX = level.finishZone.position.x;
                const pct = Math.max(
                  5,
                  Math.min(95, ((cp.position.x - startX) / Math.max(1, finishX - startX)) * 100)
                );
                return (
                  <span
                    key={cp.id}
                    className={`hud-cp-mark ${idx < checkpointIndex ? 'hud-cp-mark--done' : ''}`}
                    style={{ left: `${pct}%` }}
                  />
                );
              })}
              <span
                className="hud-raft-icon"
                style={{ left: `${Math.max(2, Math.min(98, trackProgress * 100))}%` }}
              >
                🛟
              </span>
            </div>
          </div>

          {/* Top-Right: Ping + Transport Mode + Wipes + Hull + Checkpoint (R) + Pause */}
          <div className="hud-top-right">
            {pingMs !== null && (
              <span className="hud-pill hud-ping-pill" title="Network Ping (RTT) & Transport">
                {pingMs} ms · {transportMode === 'p2p' ? 'P2P' : transportMode === 'relay' ? 'Relay' : 'Host'}
              </span>
            )}
            <span className="hud-pill hud-wipe-pill" title="Team Wipes">
              🦛 {deathCount}
            </span>
            <span className="hud-pill">
              Hull {raftHealth}/{maxRaftHealth}
            </span>
            <button
              type="button"
              className="hud-btn"
              title="Respawn at Checkpoint (R)"
              onClick={actions.onRespawnCheckpoint}
            >
              ↺ (R)
            </button>
            <button type="button" className="hud-btn" onClick={() => setModal('pause')}>
              Pause
            </button>
          </div>

          {/* Bottom-Left: ESC / Выход */}
          <button
            type="button"
            className="hud-exit-btn"
            onClick={actions.onLeaveRoom}
          >
            ESC / Выход
          </button>

          <ul className="hud-players" aria-label="Players">
            {players.map((p) => (
              <li key={p.id} className="hud-player-chip">
                <span className={`color-dot color-dot--${p.color}`} />
                <span>{p.nickname}</span>
                {p.status !== 'connected' && <small>({p.status})</small>}
              </li>
            ))}
          </ul>
        </>
      )}

      {screen === 'playing' && phase === 'COUNTDOWN' && (
        <div className="phase-banner">
          <h2>Get Ready!</h2>
          <p>{Math.ceil(countdownRemainingMs / 1000) || 1}</p>
        </div>
      )}

      {screen === 'playing' && (phase === 'DEAD' || phase === 'RESPAWNING') && (
        <div className="phase-banner phase-banner--danger">
          <h2>{phase === 'DEAD' ? 'Wiped Out!' : 'Respawning...'}</h2>
          <p>Returning raft to checkpoint {checkpointIndex}</p>
        </div>
      )}

      {screen === 'playing' && phase === 'LEVEL_COMPLETE' && (
        <section className="overlay-backdrop" aria-label="Level Complete Screen">
          <div className="panel-card">
            <span className="panel-eyebrow">
              LEVEL {currentLevelIndex + 1} / {totalLevels} COMPLETE
            </span>
            <h2>{level.name} Cleared!</h2>
            <p className="panel-muted">
              Level Time: <strong>{(levelElapsedMs / 1000).toFixed(1)}s</strong> ({medalLabel(currentMedal)}) · Wipes:{' '}
              <strong>{deathCount}</strong> · Campaign: <strong>{(totalCampaignMs / 1000).toFixed(1)}s</strong>
            </p>
            {bestRecord && (
              <p className="panel-muted">
                Лучший рекорд: <strong>{(bestRecord.bestMs / 1000).toFixed(1)}s</strong> ({medalLabel(bestRecord.medal)})
              </p>
            )}
            <p className="panel-muted">
              Next level starts in <strong>{Math.ceil(nextLevelCountdownMs / 1000)}s</strong>
            </p>
            <div className="button-row">
              <button type="button" className="btn-primary" onClick={actions.onNextLevel}>
                Next Level Now
              </button>
              <button type="button" className="btn-ghost" onClick={actions.onLeaveRoom}>
                Leave
              </button>
            </div>
          </div>
        </section>
      )}

      {screen === 'playing' && phase === 'CAMPAIGN_COMPLETE' && (
        <section className="overlay-backdrop" aria-label="Campaign Complete Screen">
          <div className="panel-card">
            <span className="panel-eyebrow">CAMPAIGN COMPLETE</span>
            <h2>All {totalLevels} Levels Cleared!</h2>
            <p className="panel-muted">
              Total Team Time: <strong>{(totalCampaignMs / 1000).toFixed(1)}s</strong> · Players:{' '}
              {players.length}
            </p>
            <div className="button-row">
              <button type="button" className="btn-primary" onClick={actions.onRestartCampaign}>
                Restart from Level 1
              </button>
              <button type="button" className="btn-ghost" onClick={actions.onLeaveRoom}>
                Back to Menu
              </button>
            </div>
          </div>
        </section>
      )}

      {modal === 'join_room' && (
        <section className="overlay-backdrop" aria-label="Join Room">
          <div className="panel-card">
            <h3>Join Room</h3>
            <label className="field-label">
              Room Code
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.trim())}
                placeholder="Enter room ID"
              />
            </label>
            {errorMessage && <p className="panel-error">{errorMessage}</p>}
            <div className="button-row">
              <button
                type="button"
                className="btn-primary"
                onClick={() => actions.onJoinRoom(joinCode)}
                disabled={!joinCode}
              >
                Join
              </button>
              <button type="button" className="btn-ghost" onClick={() => setModal('none')}>
                Cancel
              </button>
            </div>
          </div>
        </section>
      )}

      {modal === 'settings' && (
        <section className="overlay-backdrop" aria-label="Settings">
          <div className="panel-card">
            <h3>Settings</h3>
            <label className="field-label">
              Quality Profile
              <select
                value={quality}
                onChange={(e) => actions.onUpdateQuality(e.target.value as QualityLevel)}
              >
                <option value="low">Low (Mobile / Battery)</option>
                <option value="medium">Medium (Balanced)</option>
                <option value="high">High (Enhanced 3D)</option>
              </select>
            </label>
            <label className="field-label">
              Master Volume ({Math.round(audio.master * 100)}%)
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={audio.master}
                onChange={(e) => actions.onUpdateAudio({ master: Number(e.target.value) })}
              />
            </label>
            <label className="field-label">
              SFX Volume ({Math.round(audio.sfx * 100)}%)
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={audio.sfx}
                onChange={(e) => actions.onUpdateAudio({ sfx: Number(e.target.value) })}
              />
            </label>
            <label className="field-label">
              Music Volume ({Math.round(audio.music * 100)}%)
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={audio.music}
                onChange={(e) => actions.onUpdateAudio({ music: Number(e.target.value) })}
              />
            </label>
            <label className="field-label">
              Water Volume ({Math.round(audio.water * 100)}%)
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={audio.water}
                onChange={(e) => actions.onUpdateAudio({ water: Number(e.target.value) })}
              />
            </label>
            <div className="button-row">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => actions.onUpdateAudio({ muted: !audio.muted })}
              >
                {audio.muted ? 'Unmute All' : 'Mute All'}
              </button>
              <button type="button" className="btn-primary" onClick={() => setModal('none')}>
                Done
              </button>
            </div>
          </div>
        </section>
      )}

      {modal === 'how_to_play' && (
        <section className="overlay-backdrop" aria-label="How to Play">
          <div className="panel-card">
            <h3>How to Play</h3>
            <p className="panel-muted">
              Move around the raft rim with <strong>A / D</strong> (or touch arrows) and hold{' '}
              <strong>Space / GAS</strong> to propel the raft forward in the opposite direction!
              Work together with up to 4 players, hit checkpoints, dodge spikes, and cross the
              finish line.
            </p>
            <button type="button" className="btn-primary" onClick={() => setModal('none')}>
              Got it!
            </button>
          </div>
        </section>
      )}

      {modal === 'pause' && (
        <section className="overlay-backdrop" aria-label="Pause Menu">
          <div className="panel-card">
            <h3>Paused</h3>
            <div className="button-stack">
              <button type="button" className="btn-primary" onClick={() => setModal('none')}>
                Resume
              </button>
              <button type="button" className="btn-secondary" onClick={actions.onRespawnCheckpoint}>
                Чекпоинт (R)
              </button>
              <button type="button" className="btn-secondary" onClick={actions.onRestartLevel}>
                Рестарт уровня
              </button>
              <button type="button" className="btn-secondary" onClick={() => setModal('settings')}>
                Settings
              </button>
              <button type="button" className="btn-ghost" onClick={actions.onLeaveRoom}>
                Leave Room
              </button>
            </div>
          </div>
        </section>
      )}
    </>
  );
}
