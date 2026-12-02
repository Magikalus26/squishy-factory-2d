/**
 * SquishyAudio — Procedural ASMR Tactile Web Audio Synthesizer
 * Zero external audio files, Safari iOS WebKit safe (unlocks on first touch/pointer).
 */
export class SquishyAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;
  private lastGearTime = 0;
  private lastBloopTime = 0;
  private lastSquishTime = 0;

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.42;

      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 18;
      comp.ratio.value = 4;
      comp.attack.value = 0.005;
      comp.release.value = 0.14;

      this.masterGain.connect(comp);
      comp.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, this.ctx.currentTime, 0.03);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    if (!this.muted) {
      this.unlock();
      this.playPop(1.15);
    }
    return this.muted;
  }

  private ready(): boolean {
    if (this.muted || !this.ctx || !this.masterGain) return false;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx.state === 'running';
  }

  /** Soft muffled silicone "pop" when placing a block */
  public playPop(pitchScale = 1): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();

    osc.type = 'sine';
    const base = (240 + Math.random() * 50) * pitchScale;
    osc.frequency.setValueAtTime(base * 0.65, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.9, now + 0.045);
    osc.frequency.exponentialRampToValueAtTime(base * 0.95, now + 0.11);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.32, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  /** Soft gelatinous "squish" for mechanical press, mining, and cushioned landing */
  public playSquish(intensity = 1): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (now - this.lastSquishTime < 0.065) return;
    this.lastSquishTime = now;

    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    osc2.type = 'sine';
    const f0 = 150 + Math.random() * 35;
    osc.frequency.setValueAtTime(f0 * 1.4, now);
    osc.frequency.exponentialRampToValueAtTime(f0 * 0.48, now + 0.09);
    osc.frequency.exponentialRampToValueAtTime(f0 * 0.92, now + 0.18);

    osc2.frequency.setValueAtTime(f0 * 2.1, now);
    osc2.frequency.exponentialRampToValueAtTime(f0 * 0.85, now + 0.16);

    filter.type = 'bandpass';
    filter.Q.value = 3.2;
    filter.frequency.setValueAtTime(620, now);
    filter.frequency.exponentialRampToValueAtTime(240, now + 0.12);
    filter.frequency.exponentialRampToValueAtTime(480, now + 0.19);

    const vol = Math.min(0.36, 0.22 * intensity);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    osc2.start(now);
    osc.stop(now + 0.21);
    osc2.stop(now + 0.21);
  }

  /** Warm soothing low-pitched gear purr (throttled for cozy ASMR ambience) */
  public playGearHum(rpm: number): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const minInterval = Math.max(0.18, 0.65 - Math.min(Math.abs(rpm), 128) * 0.003);
    if (now - this.lastGearTime < minInterval) return;
    this.lastGearTime = now;

    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    const baseFreq = 68 + Math.min(Math.abs(rpm), 128) * 0.42;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.linearRampToValueAtTime(baseFreq * 0.92, now + 0.12);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(220, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.055, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  /** Liquid "bloop" for copper pipes, tanks, and fluid bulges */
  public playBloop(pitchScale = 1): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (now - this.lastBloopTime < 0.14) return;
    this.lastBloopTime = now;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    const f = (340 + Math.random() * 80) * pitchScale;
    osc.frequency.setValueAtTime(f * 0.72, now);
    osc.frequency.exponentialRampToValueAtTime(f * 1.65, now + 0.09);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  /** Crystalline harmonic chime on successful craft, HUB delivery, or Tier unlock */
  public playCrystalChime(big = false): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const notes = big ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [659.25, 880, 1174.66];

    notes.forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const start = now + i * 0.055;

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(big ? 0.18 : 0.13, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + (big ? 0.55 : 0.34));

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + (big ? 0.58 : 0.36));
    });
  }

  /** Elastic liquid absorption sound for AE2/RS digital networks */
  public playSuck(): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.11);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  /** Bouncy spring boing for jumps, balloons, and Frogports */
  public playBoing(pitch = 1): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(175 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(420 * pitch, now + 0.09);
    osc.frequency.exponentialRampToValueAtTime(280 * pitch, now + 0.18);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.19, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  /** Soft sci-fi pulse for Digital Miner, Mekanism machines, and Spatial Storage */
  public playZap(): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(760, now);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.14);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1600, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }
}
