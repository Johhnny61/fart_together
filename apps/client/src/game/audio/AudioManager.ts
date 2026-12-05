export interface AudioVolumeSettings {
  master: number;
  sfx: number;
  music: number;
  water: number;
  muted: boolean;
}

/** Future-ready WebRTC voice chat extension point. */
export interface VoiceChannelPort {
  joinChannel(roomId: string, playerId: string): Promise<void>;
  leaveChannel(): Promise<void>;
  setPeerVolume(playerId: string, volume: number): void;
  setMuted(muted: boolean): void;
}

export class AudioManager {
  private ctx?: AudioContext;
  private musicTimer?: ReturnType<typeof setInterval>;
  private musicStep = 0;
  private settings: AudioVolumeSettings = {
    master: 0.75,
    sfx: 0.85,
    music: 0.45,
    water: 0.55,
    muted: false
  };
  private voiceAdapter?: VoiceChannelPort;

  get volumeSettings(): AudioVolumeSettings {
    return { ...this.settings };
  }

  updateSettings(partial: Partial<AudioVolumeSettings>): void {
    this.settings = {
      master: clamp01(partial.master ?? this.settings.master),
      sfx: clamp01(partial.sfx ?? this.settings.sfx),
      music: clamp01(partial.music ?? this.settings.music),
      water: clamp01(partial.water ?? this.settings.water),
      muted: partial.muted ?? this.settings.muted
    };
  }

  registerVoiceAdapter(adapter: VoiceChannelPort): void {
    this.voiceAdapter = adapter;
  }

  get voice(): VoiceChannelPort | undefined {
    return this.voiceAdapter;
  }

  playGas(): void {
    this.playTone(135, 72, 0.16, 'sawtooth', this.effectiveGain('sfx') * 0.28);
  }

  playSuperBoost(): void {
    const g = this.effectiveGain('sfx') * 0.34;
    this.playTone(185, 92, 0.28, 'sawtooth', g);
    setTimeout(() => this.playTone(260, 140, 0.22, 'square', g * 0.75), 45);
  }

  playWater(): void {
    this.playTone(260, 140, 0.14, 'triangle', this.effectiveGain('water') * 0.22);
  }

  playCollision(): void {
    this.playTone(180, 65, 0.22, 'square', this.effectiveGain('sfx') * 0.25);
  }

  playCheckpoint(): void {
    const g = this.effectiveGain('sfx') * 0.25;
    this.playTone(523.25, 659.25, 0.14, 'sine', g);
    setTimeout(() => this.playTone(659.25, 783.99, 0.18, 'sine', g), 90);
  }

  playDeath(): void {
    const g = this.effectiveGain('sfx') * 0.3;
    this.playTone(340, 110, 0.45, 'sawtooth', g);
  }

  playRespawn(): void {
    const g = this.effectiveGain('sfx') * 0.25;
    this.playTone(330, 587.33, 0.24, 'triangle', g);
  }

  playVictory(): void {
    const g = this.effectiveGain('sfx') * 0.28;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      setTimeout(() => this.playTone(freq, freq, 0.22, 'triangle', g), idx * 110);
    });
  }

  startMusic(): void {
    if (this.musicTimer) return;
    const notes = [261.63, 329.63, 392.0, 329.63, 293.66, 349.23, 440.0, 392.0];
    this.musicTimer = setInterval(() => {
      const gain = this.effectiveGain('music') * 0.12;
      if (gain <= 0.001) return;
      const freq = notes[this.musicStep % notes.length]!;
      this.musicStep += 1;
      this.playTone(freq, freq * 0.99, 0.22, 'sine', gain);
    }, 360);
  }

  stopMusic(): void {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = undefined;
    }
  }

  dispose(): void {
    this.stopMusic();
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close().catch(() => {});
    }
    this.ctx = undefined;
  }

  private effectiveGain(channel: 'sfx' | 'music' | 'water'): number {
    if (this.settings.muted) return 0;
    return this.settings.master * this.settings[channel];
  }

  private ensureContext(): AudioContext | undefined {
    if (typeof window === 'undefined') return undefined;
    const AudioCtx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return undefined;
    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
      } catch {
        return undefined;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    startFreq: number,
    endFreq: number,
    durationSec: number,
    type: OscillatorType,
    volume: number
  ): void {
    if (volume <= 0.001) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + durationSec);
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + durationSec + 0.02);
    } catch {
      // Non-blocking: ignore audio errors in restricted browser contexts.
    }
  }
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}
