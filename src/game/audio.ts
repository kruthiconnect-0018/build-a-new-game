// Procedural audio: every sound effect and the music loop are synthesized with WebAudio,
// so the game ships with no audio assets.

export type SfxName =
  | 'blink'
  | 'kill'
  | 'hurt'
  | 'shieldBreak'
  | 'shieldUp'
  | 'deny'
  | 'charge'
  | 'shard'
  | 'shoot'
  | 'explode'
  | 'shock'
  | 'zap'
  | 'deflect'
  | 'overdrive'
  | 'waveStart'
  | 'waveClear'
  | 'bossWarn'
  | 'bossDie'
  | 'upgrade'
  | 'ui'
  | 'gameover'
  | 'multi'
  | 'heal'
  | 'lunge';

export interface SfxParams {
  /** Current chain length, used to pitch kills up a pentatonic scale. */
  combo?: number;
  big?: boolean;
  /** Consecutive pickups, used to pitch shards upward. */
  n?: number;
}

const BPM = 116;
const STEP = 60 / BPM / 4;

// i - VI - III - VII in A minor.
const CHORDS = [
  { root: 55.0, tones: [0, 3, 7, 12] },
  { root: 43.65, tones: [0, 4, 7, 12] },
  { root: 65.41, tones: [0, 4, 7, 12] },
  { root: 49.0, tones: [0, 4, 7, 12] },
];
const BASS = [0, -1, 0, -1, 12, -1, 0, -1, 0, -1, 0, -1, 12, -1, 7, -1];
const ARP = [0, 1, 2, 3, 2, 1, 2, 3, 0, 1, 2, 3, 2, 3, 2, 1];
const KILL_SCALE = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24, 27, 29, 31, 34, 36];

/** Minimum seconds between two plays of the same sound. */
const GAPS: Partial<Record<SfxName, number>> = {
  kill: 0.028,
  shard: 0.035,
  shoot: 0.05,
  shock: 0.05,
  explode: 0.06,
  deny: 0.25,
  charge: 0.05,
  lunge: 0.1,
};

const semi = (n: number): number => Math.pow(2, n / 12);

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private arpBus: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private timer: number | null = null;
  private nextTime = 0;
  private step = 0;
  private last: Partial<Record<SfxName, number>> = {};
  private paused = false;

  muted = false;
  musicOn = true;
  /** 0..1, drives filter brightness and drum density of the music. */
  intensity = 0;

  /** Must be called from a user gesture (browsers block audio until then). */
  init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
    const AC = w.AudioContext ?? w.webkitAudioContext;
    if (!AC) return;

    const c = new AC();
    this.ctx = c;

    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 18;
    comp.ratio.value = 5;
    comp.attack.value = 0.003;
    comp.release.value = 0.2;
    comp.connect(c.destination);

    this.master = c.createGain();
    this.master.gain.value = this.muted ? 0 : 0.85;
    this.master.connect(comp);

    this.sfxBus = c.createGain();
    this.sfxBus.gain.value = 0.9;
    this.sfxBus.connect(this.master);

    this.musicBus = c.createGain();
    this.musicBus.gain.value = this.musicOn ? 0.5 : 0;
    this.musicBus.connect(this.master);

    // The arpeggio gets a dotted-eighth feedback delay for width.
    this.arpBus = c.createGain();
    this.arpBus.connect(this.musicBus);
    const delay = c.createDelay(1);
    delay.delayTime.value = STEP * 3;
    const feedback = c.createGain();
    feedback.gain.value = 0.38;
    const damp = c.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 2400;
    this.arpBus.connect(delay);
    delay.connect(damp);
    damp.connect(feedback);
    feedback.connect(delay);
    damp.connect(this.musicBus);

    const len = Math.floor(c.sampleRate * 2);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(muted ? 0 : 0.85, this.ctx.currentTime, 0.02);
  }

  setMusic(on: boolean): void {
    this.musicOn = on;
    this.applyMusicGain();
  }

  /** Ducks the music while the game is paused. */
  setPaused(paused: boolean): void {
    this.paused = paused;
    this.applyMusicGain();
  }

  private applyMusicGain(): void {
    if (!this.ctx || !this.musicBus) return;
    const target = !this.musicOn ? 0 : this.paused ? 0.16 : 0.5;
    this.musicBus.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
  }

  play(name: SfxName, p?: SfxParams): void {
    const c = this.ctx;
    if (!c || !this.sfxBus || this.muted) return;
    const now = c.currentTime;
    const gap = GAPS[name] ?? 0.02;
    if (now - (this.last[name] ?? -1) < gap) return;
    this.last[name] = now;

    switch (name) {
      case 'blink':
        this.noise(0.18, 0.2, 'bandpass', 700, 4200, 1.2);
        this.tone('sine', 260, 880, 0.12, 0.11);
        break;
      case 'kill': {
        const f = 330 * semi(KILL_SCALE[Math.min(p?.combo ?? 0, KILL_SCALE.length - 1)]);
        this.tone('triangle', f, f * 1.01, 0.13, 0.2);
        this.tone('square', f * 2, f * 2, 0.045, 0.04);
        this.noise(0.06, 0.09, 'highpass', 3000, 6000);
        if (p?.big) {
          this.tone('sawtooth', f / 2, f / 4, 0.3, 0.14);
          this.noise(0.3, 0.2, 'lowpass', 1800, 200);
        }
        break;
      }
      case 'hurt':
        this.tone('sawtooth', 180, 45, 0.35, 0.3);
        this.noise(0.25, 0.3, 'lowpass', 1400, 150);
        break;
      case 'shieldBreak':
        this.tone('triangle', 1400, 300, 0.25, 0.22);
        this.noise(0.18, 0.18, 'highpass', 2500, 5000);
        break;
      case 'shieldUp':
        this.tone('sine', 500, 1000, 0.25, 0.13);
        break;
      case 'deny':
        this.tone('square', 140, 110, 0.09, 0.07);
        break;
      case 'charge':
        this.tone('sine', 1250, 1500, 0.07, 0.06);
        break;
      case 'shard': {
        const f = 880 * semi(Math.min(p?.n ?? 0, 12));
        this.tone('sine', f, f * 1.5, 0.06, 0.055);
        break;
      }
      case 'shoot':
        this.tone('square', 620, 240, 0.1, 0.045);
        break;
      case 'explode':
        this.noise(0.5, 0.42, 'lowpass', 1600, 60);
        this.tone('sine', 110, 30, 0.45, 0.34);
        break;
      case 'shock':
        this.noise(0.16, 0.15, 'bandpass', 900, 200, 0.8);
        break;
      case 'zap':
        this.tone('sawtooth', 1800, 300, 0.09, 0.06);
        this.noise(0.07, 0.07, 'highpass', 4000, 7000);
        break;
      case 'deflect':
        this.tone('triangle', 2000, 900, 0.08, 0.12);
        break;
      case 'overdrive':
        [0, 4, 7, 12].forEach((s, i) => this.tone('sawtooth', 220 * semi(s), 440 * semi(s), 0.5, 0.085, i * 0.05));
        this.noise(0.6, 0.13, 'bandpass', 400, 5000);
        break;
      case 'waveStart':
        this.tone('triangle', 440, 440, 0.16, 0.13);
        this.tone('triangle', 659.25, 659.25, 0.3, 0.13, 0.13);
        break;
      case 'waveClear':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone('triangle', f, f, 0.28, 0.12, i * 0.08));
        break;
      case 'bossWarn':
        this.tone('sawtooth', 70, 55, 0.9, 0.28);
        this.tone('square', 140, 110, 0.9, 0.09);
        break;
      case 'bossDie':
        this.noise(1.2, 0.5, 'lowpass', 2400, 50);
        this.tone('sine', 160, 25, 1.0, 0.42);
        [0, 3, 7, 12, 15].forEach((s, i) => this.tone('triangle', 330 * semi(s), 330 * semi(s), 0.4, 0.1, 0.15 + i * 0.07));
        break;
      case 'upgrade':
        [0, 7, 12, 16].forEach((s, i) => this.tone('triangle', 392 * semi(s), 392 * semi(s), 0.35, 0.12, i * 0.06));
        break;
      case 'ui':
        this.tone('sine', 700, 900, 0.05, 0.06);
        break;
      case 'gameover':
        [0, -2, -5, -9].forEach((s, i) => this.tone('sawtooth', 330 * semi(s), 330 * semi(s) * 0.97, 0.5, 0.12, i * 0.2));
        break;
      case 'multi':
        this.tone('triangle', 660, 1320, 0.18, 0.13);
        break;
      case 'heal':
        this.tone('sine', 520, 780, 0.2, 0.13);
        this.tone('sine', 780, 1040, 0.2, 0.09, 0.1);
        break;
      case 'lunge':
        this.noise(0.2, 0.07, 'bandpass', 500, 2500);
        break;
    }
  }

  startMusic(): void {
    const c = this.ctx;
    if (!c || this.timer !== null) return;
    this.nextTime = c.currentTime + 0.1;
    this.timer = window.setInterval(this.schedule, 25);
  }

  stopMusic(): void {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }

  private schedule = (): void => {
    const c = this.ctx;
    if (!c) return;
    // If the tab was throttled, skip ahead rather than burst-scheduling old notes.
    if (this.nextTime < c.currentTime) this.nextTime = c.currentTime + 0.05;
    while (this.nextTime < c.currentTime + 0.15) {
      this.playStep(this.step, this.nextTime);
      this.nextTime += STEP;
      this.step = (this.step + 1) % 64;
    }
  };

  private playStep(step: number, t: number): void {
    if (!this.musicOn || !this.ctx || !this.musicBus) return;
    const bar = Math.floor(step / 16) % 4;
    const s = step % 16;
    const chord = CHORDS[bar];
    const level = this.intensity;

    const bassSemi = BASS[s];
    if (bassSemi >= 0) this.mBass(chord.root * semi(bassSemi), t, STEP * 1.8);

    this.mArp(chord.root * 4 * semi(chord.tones[ARP[s]]), t, STEP * 0.95);

    if (s % 4 === 0) this.mKick(t);
    if (s === 4 || s === 12) this.mSnare(t);
    if (s % 2 === 0) this.mHat(t, s % 4 === 2 ? 0.06 : 0.035);
    else if (level > 0.6) this.mHat(t, 0.022);
    if (s === 0) this.mPad(chord, t, STEP * 16, level);
  }

  private mBass(f: number, t: number, dur: number): void {
    const c = this.ctx!;
    const o = c.createOscillator();
    const fl = c.createBiquadFilter();
    const g = c.createGain();
    const cutoff = 360 + this.intensity * 900;
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f, t);
    fl.type = 'lowpass';
    fl.Q.value = 6;
    fl.frequency.setValueAtTime(cutoff * 2.4, t);
    fl.frequency.exponentialRampToValueAtTime(cutoff, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.3, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(fl);
    fl.connect(g);
    g.connect(this.musicBus!);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private mArp(f: number, t: number, dur: number): void {
    const c = this.ctx!;
    const o = c.createOscillator();
    const fl = c.createBiquadFilter();
    const g = c.createGain();
    o.type = 'square';
    o.frequency.setValueAtTime(f, t);
    fl.type = 'lowpass';
    fl.frequency.value = 1500 + this.intensity * 1800;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.04 + this.intensity * 0.02, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(fl);
    fl.connect(g);
    g.connect(this.arpBus!);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private mPad(chord: { root: number; tones: number[] }, t: number, dur: number, level: number): void {
    const c = this.ctx!;
    const fl = c.createBiquadFilter();
    fl.type = 'lowpass';
    fl.frequency.value = 500 + level * 900;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.05, t + dur * 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur * 1.05);
    fl.connect(g);
    g.connect(this.musicBus!);
    for (const tone of [chord.tones[0], chord.tones[1], chord.tones[2]]) {
      for (const detune of [-7, 7]) {
        const o = c.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = chord.root * 2 * semi(tone);
        o.detune.value = detune;
        o.connect(fl);
        o.start(t);
        o.stop(t + dur * 1.1);
      }
    }
  }

  private mKick(t: number): void {
    const c = this.ctx!;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    o.connect(g);
    g.connect(this.musicBus!);
    o.start(t);
    o.stop(t + 0.26);
  }

  private mSnare(t: number): void {
    this.noise(0.16, 0.2, 'bandpass', 1900, 1500, 0.8, 0, this.musicBus!, t);
    const c = this.ctx!;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(190, t);
    o.frequency.exponentialRampToValueAtTime(120, t + 0.09);
    g.gain.setValueAtTime(0.11, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    o.connect(g);
    g.connect(this.musicBus!);
    o.start(t);
    o.stop(t + 0.12);
  }

  private mHat(t: number, vol: number): void {
    this.noise(0.035, vol, 'highpass', 7500, 7500, 0.7, 0, this.musicBus!, t);
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0): void {
    const c = this.ctx!;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(this.sfxBus!);
    o.start(t);
    o.stop(t + dur + 0.03);
  }

  private noise(
    dur: number,
    vol: number,
    type: BiquadFilterType,
    f0: number,
    f1: number,
    q = 0.7,
    delay = 0,
    bus?: AudioNode,
    at?: number,
  ): void {
    const c = this.ctx!;
    const t = at ?? c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    const fl = c.createBiquadFilter();
    fl.type = type;
    fl.Q.value = q;
    fl.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) fl.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(fl);
    fl.connect(g);
    g.connect(bus ?? this.sfxBus!);
    src.start(t, Math.random() * 0.5, dur + 0.05);
  }
}
