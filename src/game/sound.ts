// Synthesized Web Audio API sound effects for crisp badminton feedback

class BadmintonAudio {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;

  constructor() {
    try {
      this.muted = localStorage.getItem('badminton_muted') === '1';
    } catch {
      this.muted = false;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      localStorage.setItem('badminton_muted', muted ? '1' : '0');
    } catch {
      // ignore storage failure
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock(): void {
    this.ensureContext();
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playNoiseBurst(duration: number, filterFreq: number, volume: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.25));
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    filter.Q.value = 1.6;

    const gain = ctx.createGain();
    gain.gain.value = volume;

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start();
  }

  public playHit(kind: 'clear' | 'serve' | 'smash'): void {
    if (kind === 'smash') {
      this.playNoiseBurst(0.11, 1450, 0.28);
      this.playTone(540, 140, 0.14, 'triangle', 0.26);
      this.playTone(880, 260, 0.09, 'sine', 0.14);
    } else if (kind === 'serve') {
      this.playNoiseBurst(0.07, 1900, 0.14);
      this.playTone(460, 240, 0.09, 'sine', 0.18);
    } else {
      this.playNoiseBurst(0.08, 1700, 0.2);
      this.playTone(410, 180, 0.1, 'triangle', 0.2);
    }
  }

  public playSwing(): void {
    this.playNoiseBurst(0.06, 950, 0.06);
  }

  public playJump(): void {
    this.playTone(210, 390, 0.11, 'sine', 0.1);
  }

  public playNet(): void {
    this.playTone(170, 95, 0.12, 'sawtooth', 0.12);
  }

  public playFloor(): void {
    this.playTone(140, 55, 0.14, 'sine', 0.18);
  }

  public playPoint(playerScored: boolean): void {
    if (playerScored) {
      this.playTone(523.25, 523.25, 0.12, 'triangle', 0.14, 0);
      this.playTone(659.25, 659.25, 0.14, 'triangle', 0.15, 0.09);
      this.playTone(783.99, 783.99, 0.22, 'triangle', 0.16, 0.18);
    } else {
      this.playTone(349.23, 311.13, 0.16, 'triangle', 0.12, 0);
      this.playTone(261.63, 220, 0.24, 'triangle', 0.12, 0.12);
    }
  }

  public playCoinTick(): void {
    this.playTone(660, 880, 0.055, 'sine', 0.09);
  }

  public playMatchEnd(playerWon: boolean): void {
    if (playerWon) {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, idx) => {
        this.playTone(n, n, idx === 3 ? 0.45 : 0.16, 'triangle', 0.18, idx * 0.11);
      });
    } else {
      const notes = [392, 349.23, 311.13, 261.63];
      notes.forEach((n, idx) => {
        this.playTone(n, n * 0.96, idx === 3 ? 0.42 : 0.18, 'triangle', 0.14, idx * 0.13);
      });
    }
  }
}

export const sound = new BadmintonAudio();
