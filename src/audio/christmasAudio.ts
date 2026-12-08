const STORAGE_KEY = 'regalo_secreto_audio_v1';

interface AudioPrefs {
  muted: boolean;
  volume: number;
}

// Melodía navideña original estilo caja de música (compás 3/4 cálido en Do mayor / La menor)
const MELODY_NOTES: Array<{ freq: number; dur: number; bass?: number }> = [
  { freq: 659.25, dur: 0.45, bass: 130.81 }, // E5 + C3
  { freq: 783.99, dur: 0.45 }, // G5
  { freq: 1046.5, dur: 0.45 }, // C6
  { freq: 987.77, dur: 0.45, bass: 196.0 }, // B5 + G3
  { freq: 880.0, dur: 0.45 }, // A5
  { freq: 783.99, dur: 0.45 }, // G5
  { freq: 698.46, dur: 0.45, bass: 174.61 }, // F5 + F3
  { freq: 659.25, dur: 0.45 }, // E5
  { freq: 587.33, dur: 0.45 }, // D5
  { freq: 523.25, dur: 0.9, bass: 130.81 }, // C5 + C3
  { freq: 0, dur: 0.45 },
  { freq: 587.33, dur: 0.45, bass: 146.83 }, // D5 + D3
  { freq: 659.25, dur: 0.45 }, // E5
  { freq: 698.46, dur: 0.45 }, // F5
  { freq: 783.99, dur: 0.45, bass: 196.0 }, // G5 + G3
  { freq: 880.0, dur: 0.45 }, // A5
  { freq: 987.77, dur: 0.45 }, // B5
  { freq: 1046.5, dur: 0.9, bass: 130.81 }, // C6 + C3
  { freq: 783.99, dur: 0.45 }, // G5
  { freq: 659.25, dur: 0.45, bass: 110.0 }, // E5 + A2
  { freq: 587.33, dur: 0.45 }, // D5
  { freq: 523.25, dur: 0.9, bass: 130.81 }, // C5 + C3
  { freq: 0, dur: 0.45 },
];

class ChristmasAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private loopTimer: number | null = null;
  private stepIndex = 0;
  private started = false;
  private prefs: AudioPrefs;

  constructor() {
    this.prefs = this.loadPrefs();
  }

  private loadPrefs(): AudioPrefs {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AudioPrefs>;
        return {
          muted: Boolean(parsed.muted),
          volume: typeof parsed.volume === 'number' ? Math.max(0, Math.min(1, parsed.volume)) : 0.45,
        };
      }
    } catch {
      // Ignorar fallos de almacenamiento
    }
    return { muted: false, volume: 0.45 };
  }

  private savePrefs() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.prefs));
    } catch {
      // Ignorar
    }
  }

  getPrefs(): AudioPrefs {
    return { ...this.prefs };
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -16;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 6;
      this.compressor.attack.value = 0.005;
      this.compressor.release.value = 0.2;

      this.masterGain = this.ctx.createGain();
      const targetGain = this.prefs.muted ? 0 : this.prefs.volume;
      this.masterGain.gain.setValueAtTime(targetGain, this.ctx.currentTime);

      this.dryGain = this.ctx.createGain();
      this.dryGain.gain.value = 0.78;
      this.wetGain = this.ctx.createGain();
      this.wetGain.gain.value = 0.26;

      const convolver = this.ctx.createConvolver();
      convolver.buffer = this.createImpulseResponse(this.ctx, 1.8, 2.6);

      this.dryGain.connect(this.compressor);
      this.wetGain.connect(convolver);
      convolver.connect(this.compressor);
      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private createImpulseResponse(ctx: AudioContext, duration: number, decay: number): AudioBuffer {
    const rate = ctx.sampleRate;
    const length = Math.floor(rate * duration);
    const impulse = ctx.createBuffer(2, length, rate);
    for (let ch = 0; ch < 2; ch++) {
      const channel = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        channel[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
      }
    }
    return impulse;
  }

  unlockAndStart() {
    const ctx = this.ensureContext();
    if (!ctx || this.started) return;
    this.started = true;
    this.scheduleNextNote();
  }

  setMuted(muted: boolean) {
    this.prefs.muted = muted;
    this.savePrefs();
    const ctx = this.ensureContext();
    if (ctx && this.masterGain) {
      const now = ctx.currentTime;
      const target = muted ? 0.0001 : Math.max(0.02, this.prefs.volume);
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
      this.masterGain.gain.linearRampToValueAtTime(muted ? 0 : target, now + 0.32);
    }
    if (!muted && !this.started) {
      this.unlockAndStart();
    }
  }

  setVolume(volume: number) {
    const clamped = Math.max(0, Math.min(1, volume));
    this.prefs.volume = clamped;
    if (clamped > 0.01 && this.prefs.muted) {
      this.prefs.muted = false;
    }
    this.savePrefs();
    const ctx = this.ensureContext();
    if (ctx && this.masterGain && !this.prefs.muted) {
      const now = ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
      this.masterGain.gain.linearRampToValueAtTime(clamped, now + 0.15);
    }
  }

  private scheduleNextNote() {
    if (!this.started) return;
    const step = MELODY_NOTES[this.stepIndex % MELODY_NOTES.length];
    this.stepIndex++;

    if (!this.prefs.muted && this.ctx && this.ctx.state === 'running') {
      if (step.freq > 0) {
        this.triggerMusicBoxTone(step.freq, 0.09, 0.9);
      }
      if (step.bass) {
        this.triggerWarmPad(step.bass, 0.055, 1.45);
        this.triggerSleighShaker(0.02);
      }
    }

    this.loopTimer = window.setTimeout(() => {
      this.scheduleNextNote();
    }, step.dur * 1000);
  }

  private triggerMusicBoxTone(freq: number, peakGain: number, duration: number) {
    if (!this.ctx || !this.dryGain || !this.wetGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const overtone = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const overGain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 2.0, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    overGain.gain.setValueAtTime(0.0001, now);
    overGain.gain.linearRampToValueAtTime(peakGain * 0.25, now + 0.008);
    overGain.gain.exponentialRampToValueAtTime(0.0001, now + duration * 0.35);

    osc.connect(gain);
    overtone.connect(overGain);
    overGain.connect(gain);

    gain.connect(this.dryGain);
    gain.connect(this.wetGain);

    osc.start(now);
    overtone.start(now);
    osc.stop(now + duration + 0.05);
    overtone.stop(now + duration + 0.05);
  }

  private triggerWarmPad(freq: number, peakGain: number, duration: number) {
    if (!this.ctx || !this.dryGain || !this.wetGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + 0.22);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.dryGain);
    gain.connect(this.wetGain);

    osc.start(now);
    osc.stop(now + duration + 0.05);
  }

  private triggerSleighShaker(peakGain: number) {
    if (!this.ctx || !this.dryGain) return;
    const now = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * 0.06);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(7500, now);
    filter.Q.value = 3.5;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.dryGain);
    src.start(now);
  }

  playJoinChime() {
    const ctx = this.ensureContext();
    if (!ctx || this.prefs.muted) return;
    this.triggerMusicBoxTone(880, 0.12, 0.6);
    window.setTimeout(() => this.triggerMusicBoxTone(1174.66, 0.13, 0.8), 110);
  }

  playEnvelopeWhoosh() {
    const ctx = this.ensureContext();
    if (!ctx || this.prefs.muted || !this.dryGain || !this.wetGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(740, now + 0.45);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.08, now + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);
    osc.connect(gain);
    gain.connect(this.dryGain);
    gain.connect(this.wetGain);
    osc.start(now);
    osc.stop(now + 0.55);
  }

  playGiftFlashChime() {
    const ctx = this.ensureContext();
    if (!ctx || this.prefs.muted) return;
    const notes = [1046.5, 1318.51, 1567.98];
    notes.forEach((f, idx) => {
      window.setTimeout(() => this.triggerMusicBoxTone(f, 0.14, 1.15), idx * 75);
    });
  }

  playRevealFanfare() {
    const ctx = this.ensureContext();
    if (!ctx || this.prefs.muted) return;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
    notes.forEach((f, idx) => {
      window.setTimeout(() => this.triggerMusicBoxTone(f, 0.15, 1.3), idx * 95);
    });
  }

  playValidationBump() {
    const ctx = this.ensureContext();
    if (!ctx || this.prefs.muted || !this.dryGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(175, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.14);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    osc.connect(gain);
    gain.connect(this.dryGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  dispose() {
    if (this.loopTimer !== null) {
      clearTimeout(this.loopTimer);
      this.loopTimer = null;
    }
    this.started = false;
  }
}

export const christmasAudio = new ChristmasAudioEngine();
