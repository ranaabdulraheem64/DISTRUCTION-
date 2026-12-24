import type { WeaponId } from './types';

class DemolitionAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private musicEnabled = true;
  private droneGain: GainNode | null = null;
  private droneStarted = false;

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.droneGain && this.ctx) {
      this.droneGain.gain.setTargetAtTime(
        !muted && this.musicEnabled ? 0.032 : 0,
        this.ctx.currentTime,
        0.15
      );
    }
  }

  setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
    if (this.droneGain && this.ctx) {
      this.droneGain.gain.setTargetAtTime(
        !this.muted && enabled ? 0.032 : 0,
        this.ctx.currentTime,
        0.15
      );
    }
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.createNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.droneStarted && this.ctx) {
      this.startAmbientBed();
    }
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const len = this.ctx.sampleRate * 1.5;
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  private startAmbientBed(): void {
    if (!this.ctx || this.droneStarted) return;
    this.droneStarted = true;

    const gain = this.ctx.createGain();
    gain.gain.value = !this.muted && this.musicEnabled ? 0.032 : 0;
    gain.connect(this.ctx.destination);
    this.droneGain = gain;

    const osc1 = this.ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.value = 55; // low A1 industrial bed

    const osc2 = this.ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = 82.4; // E2 fifth

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 180;
    filter.Q.value = 1.6;

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    osc1.start();
    osc2.start();
  }

  private ready(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  playClick(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.exponentialRampToValueAtTime(240, t + 0.045);
    g.gain.setValueAtTime(0.08, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.06);
  }

  playBeep(pitch = 880): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(pitch, t);
    g.gain.setValueAtTime(0.045, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.08);
  }

  playLaunch(weaponId: WeaponId): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const jitter = 0.92 + Math.random() * 0.16;

    if (weaponId === 'cannon' || weaponId === 'wrecking_ball') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(140 * jitter, t);
      osc.frequency.exponentialRampToValueAtTime(34, t + 0.28);
      g.gain.setValueAtTime(0.32, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.34);
    } else if (weaponId === 'rocket' || weaponId === 'missile_system') {
      if (this.noiseBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(600 * jitter, t);
        bp.frequency.exponentialRampToValueAtTime(1900, t + 0.35);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.18, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
        src.connect(bp);
        bp.connect(g);
        g.connect(ctx.destination);
        src.start(t);
        src.stop(t + 0.4);
      }
    } else if (weaponId === 'impact_hammer') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(180 * jitter, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.2);
      g.gain.setValueAtTime(0.24, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.24);
    } else {
      // Thump / clamp for sticky bomb, TNT, grenade, barrel, demo charge
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(240 * jitter, t);
      osc.frequency.exponentialRampToValueAtTime(95, t + 0.09);
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.12);
    }
  }

  playExplosion(power = 1.0): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const scale = Math.max(0.45, Math.min(1.6, power));
    const jitter = 0.9 + Math.random() * 0.2;

    // Sub-bass punch
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(115 * jitter, t);
    sub.frequency.exponentialRampToValueAtTime(24, t + 0.55 * scale);
    subGain.gain.setValueAtTime(0.38 * Math.min(1.2, scale), t);
    subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.65 * scale);
    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(t);
    sub.stop(t + 0.7 * scale);

    // Filtered crackle noise roar
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1850 * scale, t);
      lp.frequency.exponentialRampToValueAtTime(180, t + 0.85 * scale);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.3 * Math.min(1.15, scale), t);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.95 * scale);
      noise.connect(lp);
      lp.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(t);
      noise.stop(t + 1.0 * scale);
    }
  }

  playGlassShatter(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      const freq = 2200 + Math.random() * 2400;
      osc.frequency.setValueAtTime(freq, t + i * 0.025);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.65, t + i * 0.025 + 0.09);
      g.gain.setValueAtTime(0.04, t + i * 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.025 + 0.1);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t + i * 0.025);
      osc.stop(t + i * 0.025 + 0.11);
    }
  }

  playCollapseRumble(intensity = 1): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'lowpass';
    bp.frequency.setValueAtTime(340, t);
    bp.frequency.linearRampToValueAtTime(140, t + 0.65);
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.min(0.24, 0.12 * intensity), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.72);
    src.connect(bp);
    bp.connect(g);
    g.connect(ctx.destination);
    src.start(t);
    src.stop(t + 0.75);
  }

  playVictory(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const notes = [392, 493.88, 587.33, 783.99];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      const st = t + i * 0.11;
      osc.frequency.setValueAtTime(freq, st);
      g.gain.setValueAtTime(0.11, st);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.45);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(st);
      osc.stop(st + 0.48);
    });
  }

  playDefeat(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const notes = [220, 196, 164.81];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 420;
      const st = t + i * 0.18;
      osc.frequency.setValueAtTime(freq, st);
      g.gain.setValueAtTime(0.08, st);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.38);
      osc.connect(lp);
      lp.connect(g);
      g.connect(ctx.destination);
      osc.start(st);
      osc.stop(st + 0.4);
    });
  }
}

export const audio = new DemolitionAudio();
