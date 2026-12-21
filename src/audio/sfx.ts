const MIN_GAIN = 0.0001;
const MAX_VOICES_PER_CATEGORY = 8;

export const SfxCategory = {
  Spawn: 0,
  Death: 1,
  Bite: 2,
  Acid: 3,
  Turret: 4,
  MortarFire: 5,
  MortarImpact: 6,
  Flame: 7,
  Glasslance: 8,
  Scorch: 9,
  Collapse: 10,
  Eruption: 11,
  Hush: 12,
  Ui: 13,
  Evolve: 14,
  Shield: 15,
  Flak: 16,
} as const;
export type SfxCategoryId = (typeof SfxCategory)[keyof typeof SfxCategory];

const CATEGORY_COUNT = 17;

function clamp(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return lo;
  return v < lo ? lo : v > hi ? hi : v;
}

function makeSoftClipCurve(samples: number, amount: number): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const deg = Math.PI / 180;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

/**
 * Voice-capped procedural Web Audio SFX synthesizer for MAWFALL v0.1.
 * Strict cap of 8 simultaneous voices per category; excess high-frequency combat
 * events merge into continuous organic texture/rain beds rather than stacking oscillators.
 */
export class SfxSynth {
  private readonly ctx: AudioContext;
  private readonly output: AudioNode;

  // Pre-allocated voice expiration slots: [category * 8 + slot]
  private readonly voiceEndTimes = new Float64Array(CATEGORY_COUNT * MAX_VOICES_PER_CATEGORY);

  // Pre-generated noise buffers & waveshaper curve (zero runtime buffer allocations)
  private readonly whiteBuffer: AudioBuffer;
  private readonly pinkBuffer: AudioBuffer;
  private readonly patterBuffer: AudioBuffer;
  private readonly clipCurve: Float32Array<ArrayBuffer>;

  // Continuous organic texture beds (mass-death rain + combat overflow din)
  private rainPatterSrc: AudioBufferSourceNode | null = null;
  private rainBodySrc: AudioBufferSourceNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private rainBodyFilter: BiquadFilterNode | null = null;
  private rainBodyTrim: GainNode | null = null;
  private rainGain: GainNode | null = null;

  private dinSrc: AudioBufferSourceNode | null = null;
  private dinFilter: BiquadFilterNode | null = null;
  private dinGain: GainNode | null = null;

  private rainImpulse = 0;
  private overflowImpulse = 0;
  private rngState = 0x6d2b79f5;
  private destroyed = false;

  constructor(ctx: AudioContext, destination: AudioNode) {
    this.ctx = ctx;
    this.output = destination;

    const sampleRate = ctx.sampleRate || 44100;
    this.whiteBuffer = this.createWhiteNoiseBuffer(sampleRate, 2.0);
    this.pinkBuffer = this.createPinkNoiseBuffer(sampleRate, 2.5);
    this.patterBuffer = this.createPatterRainBuffer(sampleRate, 2.4);
    this.clipCurve = makeSoftClipCurve(256, 6.0);

    this.initTextureBeds();
  }

  private rand(): number {
    let x = this.rngState | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x;
    return ((x >>> 0) & 0xffffff) / 16777216;
  }

  private randRange(lo: number, hi: number): number {
    return lo + (hi - lo) * this.rand();
  }

  private createWhiteNoiseBuffer(sampleRate: number, seconds: number): AudioBuffer {
    const length = Math.max(1, Math.floor(sampleRate * seconds));
    const buf = this.ctx.createBuffer(1, length, sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = this.rand() * 2 - 1;
    }
    return buf;
  }

  private createPinkNoiseBuffer(sampleRate: number, seconds: number): AudioBuffer {
    const length = Math.max(1, Math.floor(sampleRate * seconds));
    const buf = this.ctx.createBuffer(1, length, sampleRate);
    const data = buf.getChannelData(0);
    // Paul Kellet pink noise filter
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = this.rand() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
      data[i] = clamp(pink, -1, 1);
    }
    return buf;
  }

  /**
   * Organic droplet/chitin patter buffer used when swarm deaths reach high rates.
   * Sounds like soft, eerie pattering bio-rain rather than harsh static.
   */
  private createPatterRainBuffer(sampleRate: number, seconds: number): AudioBuffer {
    const length = Math.max(1, Math.floor(sampleRate * seconds));
    const buf = this.ctx.createBuffer(1, length, sampleRate);
    const data = buf.getChannelData(0);

    // Seed ~180 soft stochastic droplets across the buffer with micro-pop envelopes
    const dropCount = Math.floor(seconds * 85);
    for (let d = 0; d < dropCount; d++) {
      const start = Math.floor(this.rand() * length);
      const dropLen = Math.floor(sampleRate * this.randRange(0.008, 0.026));
      const freq = this.randRange(420, 1450);
      const amp = this.randRange(0.18, 0.52);
      const phaseStep = (Math.PI * 2 * freq) / sampleRate;
      let phase = 0;
      for (let k = 0; k < dropLen; k++) {
        const idx = (start + k) % length;
        const t = k / dropLen;
        const env = Math.sin(t * Math.PI) * Math.pow(1 - t, 1.5);
        // Downward pitch bend per micro-droplet
        phase += phaseStep * (1 - t * 0.45);
        const grain = Math.sin(phase) * 0.72 + (this.rand() * 2 - 1) * 0.28;
        data[idx] = clamp(data[idx] + grain * env * amp, -1, 1);
      }
    }
    return buf;
  }

  private initTextureBeds(): void {
    const now = this.ctx.currentTime;
    try {
      // 1. Mass-death organic rain patter bed
      const rainGain = this.ctx.createGain();
      rainGain.gain.setValueAtTime(0, now);
      rainGain.connect(this.output);

      const rainFilter = this.ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.setValueAtTime(1250, now);
      rainFilter.Q.setValueAtTime(1.15, now);
      rainFilter.connect(rainGain);

      const rainPatterSrc = this.ctx.createBufferSource();
      rainPatterSrc.buffer = this.patterBuffer;
      rainPatterSrc.loop = true;
      rainPatterSrc.connect(rainFilter);
      rainPatterSrc.start(now);

      const rainBodyFilter = this.ctx.createBiquadFilter();
      rainBodyFilter.type = 'bandpass';
      rainBodyFilter.frequency.setValueAtTime(640, now);
      rainBodyFilter.Q.setValueAtTime(1.4, now);

      const rainBodyTrim = this.ctx.createGain();
      rainBodyTrim.gain.setValueAtTime(0.32, now);

      const rainBodySrc = this.ctx.createBufferSource();
      rainBodySrc.buffer = this.pinkBuffer;
      rainBodySrc.loop = true;
      rainBodySrc.connect(rainBodyFilter);
      rainBodyFilter.connect(rainBodyTrim);
      rainBodyTrim.connect(rainGain);
      rainBodySrc.start(now);

      this.rainGain = rainGain;
      this.rainFilter = rainFilter;
      this.rainPatterSrc = rainPatterSrc;
      this.rainBodyFilter = rainBodyFilter;
      this.rainBodyTrim = rainBodyTrim;
      this.rainBodySrc = rainBodySrc;

      // 2. High-density combat overflow texture bed
      const dinGain = this.ctx.createGain();
      dinGain.gain.setValueAtTime(0, now);
      dinGain.connect(this.output);

      const dinFilter = this.ctx.createBiquadFilter();
      dinFilter.type = 'bandpass';
      dinFilter.frequency.setValueAtTime(860, now);
      dinFilter.Q.setValueAtTime(1.5, now);
      dinFilter.connect(dinGain);

      const dinSrc = this.ctx.createBufferSource();
      dinSrc.buffer = this.pinkBuffer;
      dinSrc.loop = true;
      dinSrc.connect(dinFilter);
      dinSrc.start(now);

      this.dinGain = dinGain;
      this.dinFilter = dinFilter;
      this.dinSrc = dinSrc;
    } catch {
      // ignore if continuous texture sources cannot start
    }
  }

  private canPlay(): boolean {
    return !this.destroyed && this.ctx.state === 'running';
  }

  /**
   * Attempts to claim one of the 8 voice slots for the given category.
   * Returns false if all 8 voices are active, optionally feeding overflow texture.
   */
  private claimVoice(category: SfxCategoryId, durationSec: number, overflowIntoTexture = false): boolean {
    if (!this.canPlay()) return false;
    const now = this.ctx.currentTime;
    const base = category * MAX_VOICES_PER_CATEGORY;
    for (let i = 0; i < MAX_VOICES_PER_CATEGORY; i++) {
      if (this.voiceEndTimes[base + i] <= now) {
        this.voiceEndTimes[base + i] = now + durationSec;
        return true;
      }
    }
    if (overflowIntoTexture) {
      if (category === SfxCategory.Death) {
        this.rainImpulse = Math.min(1.5, this.rainImpulse + 0.16);
      } else {
        this.overflowImpulse = Math.min(1.5, this.overflowImpulse + 0.14);
      }
    }
    return false;
  }

  private createNoiseSource(buffer: AudioBuffer): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    return src;
  }

  private randomOffset(buffer: AudioBuffer): number {
    return buffer.duration > 0.2 ? this.rand() * (buffer.duration - 0.1) : 0;
  }

  /**
   * Continuously updates organic mass-death pattering rain & combat overflow noise beds.
   */
  updateTextureBeds(deathRatePerSec: number, combatOverflow: number, dt: number): void {
    if (!this.canPlay()) return;
    const safeDt = clamp(dt, 0, 0.2);
    const now = this.ctx.currentTime;

    this.rainImpulse = Math.max(0, this.rainImpulse - safeDt * 1.4);
    this.overflowImpulse = Math.max(0, this.overflowImpulse - safeDt * 1.8);

    const safeDeaths = Math.max(0, Number.isFinite(deathRatePerSec) ? deathRatePerSec : 0);
    const deathNorm =
      safeDeaths > 4 ? clamp(Math.log10(safeDeaths / 3.5) / 2.2, 0, 1) : 0;
    const rainLevel = clamp(Math.max(deathNorm, this.rainImpulse * 0.65), 0, 1);

    if (this.rainGain && this.rainFilter) {
      this.rainGain.gain.setTargetAtTime(rainLevel * 0.24, now, 0.12);
      this.rainFilter.frequency.setTargetAtTime(1050 + rainLevel * 780, now, 0.18);
    }

    const safeOverflow = clamp(combatOverflow, 0, 1);
    const dinLevel = clamp(Math.max(safeOverflow, this.overflowImpulse * 0.6), 0, 1);
    if (this.dinGain && this.dinFilter) {
      this.dinGain.gain.setTargetAtTime(dinLevel * 0.12, now, 0.14);
      this.dinFilter.frequency.setTargetAtTime(720 + dinLevel * 520, now, 0.2);
    }
  }

  /**
   * Smoothly fades continuous texture beds to silence (e.g. returning to menus).
   */
  silenceTextureBeds(fadeSec = 0.3): void {
    this.rainImpulse = 0;
    this.overflowImpulse = 0;
    if (this.destroyed || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const tc = Math.max(0.03, fadeSec * 0.35);
    try {
      this.rainGain?.gain.setTargetAtTime(0, now, tc);
      this.dinGain?.gain.setTargetAtTime(0, now, tc);
    } catch {
      // ignore
    }
  }

  /**
   * Wet bandpass-swept noise + low resonant pop for Birthing Pit unit spawns.
   */
  playSpawnSquelch(intensity = 1): void {
    const dur = 0.17;
    if (!this.claimVoice(SfxCategory.Spawn, dur, true)) return;

    const now = this.ctx.currentTime;
    const scale = clamp(intensity, 0.25, 1.5);
    const jitter = this.randRange(0.88, 1.16);

    try {
      // Wet bandpass-swept pink noise
      const noise = this.createNoiseSource(this.pinkBuffer);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.setValueAtTime(5.2, now);
      bp.frequency.setValueAtTime(340 * jitter, now);
      bp.frequency.exponentialRampToValueAtTime(1280 * jitter, now + 0.065);
      bp.frequency.exponentialRampToValueAtTime(420 * jitter, now + 0.15);

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(MIN_GAIN, now);
      nGain.gain.linearRampToValueAtTime(0.16 * scale, now + 0.025);
      nGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.16);

      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(this.output);

      // Low resonant bio-pop
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(165 * jitter, now);
      osc.frequency.exponentialRampToValueAtTime(68 * jitter, now + 0.095);

      const oGain = this.ctx.createGain();
      oGain.gain.setValueAtTime(MIN_GAIN, now);
      oGain.gain.linearRampToValueAtTime(0.14 * scale, now + 0.01);
      oGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.11);

      osc.connect(oGain);
      oGain.connect(this.output);

      noise.start(now, this.randomOffset(this.pinkBuffer));
      osc.start(now);
      noise.stop(now + dur);
      osc.stop(now + 0.12);
      noise.onended = () => {
        try {
          noise.disconnect();
          bp.disconnect();
          nGain.disconnect();
          osc.disconnect();
          oGain.disconnect();
        } catch {
          // ignore
        }
      };
    } catch {
      // ignore
    }
  }

  /**
   * Quick organic pitch-drop pop that blends into soft pattering rain noise when death rate is high.
   */
  playDeathPop(rate = 1): void {
    if (!this.canPlay()) return;
    const safeRate = Math.max(0, Number.isFinite(rate) ? rate : 1);

    // Feed continuous pattering rain bed when deaths arrive rapidly
    if (safeRate > 6) {
      const boost = clamp(Math.log10(safeRate / 4) * 0.28, 0.05, 0.55);
      this.rainImpulse = Math.min(1.4, Math.max(this.rainImpulse, boost));
    }

    const dur = 0.085;
    if (!this.claimVoice(SfxCategory.Death, dur, true)) return;

    const now = this.ctx.currentTime;
    // Tuck discrete pop gain softly as continuous rain takes over
    const popGainScale = safeRate > 12 ? clamp(1.0 - Math.log10(safeRate / 12) * 0.45, 0.35, 1.0) : 1.0;
    const fStart = this.randRange(290, 480);
    const fEnd = this.randRange(72, 115);

    try {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(fStart, now);
      osc.frequency.exponentialRampToValueAtTime(fEnd, now + 0.06);

      const oGain = this.ctx.createGain();
      oGain.gain.setValueAtTime(MIN_GAIN, now);
      oGain.gain.linearRampToValueAtTime(0.11 * popGainScale, now + 0.006);
      oGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.075);

      // Tiny wet splat burst
      const noise = this.createNoiseSource(this.pinkBuffer);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(this.randRange(950, 1750), now);
      bp.Q.setValueAtTime(2.6, now);

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(MIN_GAIN, now);
      nGain.gain.linearRampToValueAtTime(0.065 * popGainScale, now + 0.005);
      nGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.055);

      osc.connect(oGain);
      oGain.connect(this.output);
      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(this.output);

      osc.start(now);
      noise.start(now, this.randomOffset(this.pinkBuffer));
      osc.stop(now + dur);
      noise.stop(now + 0.065);
      osc.onended = () => {
        try {
          osc.disconnect();
          oGain.disconnect();
          noise.disconnect();
          bp.disconnect();
          nGain.disconnect();
        } catch {
          // ignore
        }
      };
    } catch {
      // ignore
    }
  }

  /**
   * Crisp high-mid chitin snap for Hive melee bites.
   */
  playBite(): void {
    const dur = 0.065;
    if (!this.claimVoice(SfxCategory.Bite, dur, true)) return;

    const now = this.ctx.currentTime;
    const jitter = this.randRange(0.86, 1.18);

    try {
      const noise = this.createNoiseSource(this.whiteBuffer);
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(2550 * jitter, now);
      hp.Q.setValueAtTime(2.8, now);

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(MIN_GAIN, now);
      nGain.gain.linearRampToValueAtTime(0.11, now + 0.003);
      nGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.032);

      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1680 * jitter, now);
      osc.frequency.exponentialRampToValueAtTime(480 * jitter, now + 0.038);

      const oGain = this.ctx.createGain();
      oGain.gain.setValueAtTime(MIN_GAIN, now);
      oGain.gain.linearRampToValueAtTime(0.085, now + 0.003);
      oGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.045);

      noise.connect(hp);
      hp.connect(nGain);
      nGain.connect(this.output);
      osc.connect(oGain);
      oGain.connect(this.output);

      noise.start(now, this.randomOffset(this.whiteBuffer));
      osc.start(now);
      noise.stop(now + 0.04);
      osc.stop(now + dur);
      osc.onended = () => {
        try {
          noise.disconnect();
          hp.disconnect();
          nGain.disconnect();
          osc.disconnect();
          oGain.disconnect();
        } catch {
          // ignore
        }
      };
    } catch {
      // ignore
    }
  }

  /**
   * Sizzling highpass noise hiss + downward FM chirp for Retcher acid spit.
   */
  playAcidSpit(): void {
    const dur = 0.25;
    if (!this.claimVoice(SfxCategory.Acid, dur, true)) return;

    const now = this.ctx.currentTime;
    const jitter = this.randRange(0.9, 1.12);

    try {
      // Highpass caustic hiss
      const noise = this.createNoiseSource(this.whiteBuffer);
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(3200 * jitter, now);
      hp.frequency.exponentialRampToValueAtTime(5400 * jitter, now + 0.2);

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(MIN_GAIN, now);
      nGain.gain.linearRampToValueAtTime(0.09, now + 0.02);
      nGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.23);

      noise.connect(hp);
      hp.connect(nGain);
      nGain.connect(this.output);

      // Downward bubbling FM chirp
      const carrier = this.ctx.createOscillator();
      carrier.type = 'sine';
      carrier.frequency.setValueAtTime(960 * jitter, now);
      carrier.frequency.exponentialRampToValueAtTime(240 * jitter, now + 0.17);

      const mod = this.ctx.createOscillator();
      mod.type = 'sine';
      mod.frequency.setValueAtTime(185 * jitter, now);
      mod.frequency.exponentialRampToValueAtTime(65 * jitter, now + 0.17);

      const modGain = this.ctx.createGain();
      modGain.gain.setValueAtTime(260, now);
      modGain.gain.exponentialRampToValueAtTime(25, now + 0.17);

      const cGain = this.ctx.createGain();
      cGain.gain.setValueAtTime(MIN_GAIN, now);
      cGain.gain.linearRampToValueAtTime(0.095, now + 0.012);
      cGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.18);

      mod.connect(modGain);
      modGain.connect(carrier.frequency);
      carrier.connect(cGain);
      cGain.connect(this.output);

      noise.start(now, this.randomOffset(this.whiteBuffer));
      carrier.start(now);
      mod.start(now);
      noise.stop(now + dur);
      carrier.stop(now + 0.19);
      mod.stop(now + 0.19);
      noise.onended = () => {
        try {
          noise.disconnect();
          hp.disconnect();
          nGain.disconnect();
          mod.disconnect();
          modGain.disconnect();
          carrier.disconnect();
          cGain.disconnect();
        } catch {
          // ignore
        }
      };
    } catch {
      // ignore
    }
  }

  /**
   * Sharp metallic short-burst kinetic click-thump for Militia / Redoubt / Stronghold fire.
   */
  playTurretRattle(): void {
    const dur = 0.075;
    if (!this.claimVoice(SfxCategory.Turret, dur, true)) return;

    const now = this.ctx.currentTime;
    const jitter = this.randRange(0.92, 1.1);

    try {
      // Punchy low-mid kinetic thump
      const thump = this.ctx.createOscillator();
      thump.type = 'triangle';
      thump.frequency.setValueAtTime(220 * jitter, now);
      thump.frequency.exponentialRampToValueAtTime(62 * jitter, now + 0.045);

      const tGain = this.ctx.createGain();
      tGain.gain.setValueAtTime(MIN_GAIN, now);
      tGain.gain.linearRampToValueAtTime(0.11, now + 0.003);
      tGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.052);

      // Sharp metallic crack
      const noise = this.createNoiseSource(this.whiteBuffer);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2900 * jitter, now);
      bp.Q.setValueAtTime(2.4, now);

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(MIN_GAIN, now);
      nGain.gain.linearRampToValueAtTime(0.11, now + 0.002);
      nGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.036);

      // Brief metallic bolt ping
      const bolt = this.ctx.createOscillator();
      bolt.type = 'square';
      bolt.frequency.setValueAtTime(1480 * jitter, now);
      const bGain = this.ctx.createGain();
      bGain.gain.setValueAtTime(MIN_GAIN, now);
      bGain.gain.linearRampToValueAtTime(0.03, now + 0.002);
      bGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.022);

      thump.connect(tGain);
      tGain.connect(this.output);
      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(this.output);
      bolt.connect(bGain);
      bGain.connect(this.output);

      thump.start(now);
      noise.start(now, this.randomOffset(this.whiteBuffer));
      bolt.start(now);
      thump.stop(now + dur);
      noise.stop(now + 0.045);
      bolt.stop(now + 0.028);
      thump.onended = () => {
        try {
          thump.disconnect();
          tGain.disconnect();
          noise.disconnect();
          bp.disconnect();
          nGain.disconnect();
          bolt.disconnect();
          bGain.disconnect();
        } catch {
          // ignore
        }
      };
    } catch {
      // ignore
    }
  }

  /**
   * Hollow tube thump + brief falling whistle for Mortar launch.
   */
  playMortarFire(): void {
    const dur = 0.48;
    if (!this.claimVoice(SfxCategory.MortarFire, dur, false)) return;

    const now = this.ctx.currentTime;
    const jitter = this.randRange(0.94, 1.07);

    try {
      // Hollow tube thump
      const thump = this.ctx.createOscillator();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(142 * jitter, now);
      thump.frequency.exponentialRampToValueAtTime(52 * jitter, now + 0.16);

      const tGain = this.ctx.createGain();
      tGain.gain.setValueAtTime(MIN_GAIN, now);
      tGain.gain.linearRampToValueAtTime(0.22, now + 0.01);
      tGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.2);

      // Resonant tube breath
      const noise = this.createNoiseSource(this.pinkBuffer);
      const tubeBp = this.ctx.createBiquadFilter();
      tubeBp.type = 'bandpass';
      tubeBp.frequency.setValueAtTime(340 * jitter, now);
      tubeBp.Q.setValueAtTime(4.2, now);

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(MIN_GAIN, now);
      nGain.gain.linearRampToValueAtTime(0.14, now + 0.012);
      nGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.18);

      // Brief falling whistle
      const whistle = this.ctx.createOscillator();
      whistle.type = 'sine';
      whistle.frequency.setValueAtTime(980 * jitter, now + 0.06);
      whistle.frequency.exponentialRampToValueAtTime(560 * jitter, now + 0.45);

      const wGain = this.ctx.createGain();
      wGain.gain.setValueAtTime(MIN_GAIN, now);
      wGain.gain.setValueAtTime(MIN_GAIN, now + 0.06);
      wGain.gain.linearRampToValueAtTime(0.042, now + 0.16);
      wGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.46);

      thump.connect(tGain);
      tGain.connect(this.output);
      noise.connect(tubeBp);
      tubeBp.connect(nGain);
      nGain.connect(this.output);
      whistle.connect(wGain);
      wGain.connect(this.output);

      thump.start(now);
      noise.start(now, this.randomOffset(this.pinkBuffer));
      whistle.start(now + 0.05);
      thump.stop(now + 0.22);
      noise.stop(now + 0.2);
      whistle.stop(now + dur);
      whistle.onended = () => {
        try {
          thump.disconnect();
          tGain.disconnect();
          noise.disconnect();
          tubeBp.disconnect();
          nGain.disconnect();
          whistle.disconnect();
          wGain.disconnect();
        } catch {
          // ignore
        }
      };
    } catch {
      // ignore
    }
  }

  /**
   * Deep low-end boom for Mortar shell impact.
   */
  playMortarImpact(): void {
    const dur = 0.65;
    if (!this.claimVoice(SfxCategory.MortarImpact, dur, true)) return;

    const now = this.ctx.currentTime;
    const jitter = this.randRange(0.92, 1.08);

    try {
      // Low sub boom
      const sub = this.ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(98 * jitter, now);
      sub.frequency.exponentialRampToValueAtTime(30 * jitter, now + 0.52);

      const sGain = this.ctx.createGain();
      sGain.gain.setValueAtTime(MIN_GAIN, now);
      sGain.gain.linearRampToValueAtTime(0.32, now + 0.012);
      sGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.58);

      // Swept lowpass pink-noise detonation blast
      const noise = this.createNoiseSource(this.pinkBuffer);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1150 * jitter, now);
      lp.frequency.exponentialRampToValueAtTime(155, now + 0.58);
      lp.Q.setValueAtTime(1.2, now);

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(MIN_GAIN, now);
      nGain.gain.linearRampToValueAtTime(0.28, now + 0.008);
      nGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.62);

      sub.connect(sGain);
      sGain.connect(this.output);
      noise.connect(lp);
      lp.connect(nGain);
      nGain.connect(this.output);

      sub.start(now);
      noise.start(now, this.randomOffset(this.pinkBuffer));
      sub.stop(now + 0.6);
      noise.stop(now + dur);
      noise.onended = () => {
        try {
          sub.disconnect();
          sGain.disconnect();
          noise.disconnect();
          lp.disconnect();
          nGain.disconnect();
        } catch {
          // ignore
        }
      };
    } catch {
      // ignore
    }
  }

  /**
   * Filtered pink + white noise roaring sweep for Torch Trooper flame cone.
   */
  playFlameWhoosh(): void {
    const dur = 0.44;
    if (!this.claimVoice(SfxCategory.Flame, dur, true)) return;

    const now = this.ctx.currentTime;
    const jitter = this.randRange(0.9, 1.12);

    try {
      // Warm roaring pink noise sweep
      const pink = this.createNoiseSource(this.pinkBuffer);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.setValueAtTime(1.3, now);
      bp.frequency.setValueAtTime(280 * jitter, now);
      bp.frequency.exponentialRampToValueAtTime(980 * jitter, now + 0.14);
      bp.frequency.exponentialRampToValueAtTime(320 * jitter, now + 0.4);

      const pGain = this.ctx.createGain();
      pGain.gain.setValueAtTime(MIN_GAIN, now);
      pGain.gain.linearRampToValueAtTime(0.2, now + 0.055);
      pGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.42);

      // Subtle high crackle/sizzle
      const white = this.createNoiseSource(this.whiteBuffer);
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(2400 * jitter, now);

      const wGain = this.ctx.createGain();
      wGain.gain.setValueAtTime(MIN_GAIN, now);
      wGain.gain.linearRampToValueAtTime(0.05, now + 0.04);
      wGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.34);

      pink.connect(bp);
      bp.connect(pGain);
      pGain.connect(this.output);
      white.connect(hp);
      hp.connect(wGain);
      wGain.connect(this.output);

      pink.start(now, this.randomOffset(this.pinkBuffer));
      white.start(now, this.randomOffset(this.whiteBuffer));
      pink.stop(now + dur);
      white.stop(now + 0.36);
      pink.onended = () => {
        try {
          pink.disconnect();
          bp.disconnect();
          pGain.disconnect();
          white.disconnect();
          hp.disconnect();
          wGain.disconnect();
        } catch {
          // ignore
        }
      };
    } catch {
      // ignore
    }
  }

  /**
   * Crystalline FM bell hum + sharp high-energy zap for Glasslance beam.
   */
  playGlasslance(): void {
    const dur = 0.52;
    if (!this.claimVoice(SfxCategory.Glasslance, dur, false)) return;

    const now = this.ctx.currentTime;
    const jitter = this.randRange(0.96, 1.05);

    try {
      // Crystalline FM bell ring
      const carrier = this.ctx.createOscillator();
      carrier.type = 'sine';
      const base = 1320 * jitter;
      carrier.frequency.setValueAtTime(base, now);

      const mod = this.ctx.createOscillator();
      mod.type = 'sine';
      mod.frequency.setValueAtTime(base * 2.756, now); // glassy inharmonic bell ratio

      const modGain = this.ctx.createGain();
      modGain.gain.setValueAtTime(920, now);
      modGain.gain.exponentialRampToValueAtTime(45, now + 0.44);

      const bellGain = this.ctx.createGain();
      bellGain.gain.setValueAtTime(MIN_GAIN, now);
      bellGain.gain.linearRampToValueAtTime(0.13, now + 0.012);
      bellGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.5);

      mod.connect(modGain);
      modGain.connect(carrier.frequency);
      carrier.connect(bellGain);
      bellGain.connect(this.output);

      // Sharp high-energy beam zap sweep
      const zap = this.ctx.createOscillator();
      zap.type = 'sawtooth';
      zap.frequency.setValueAtTime(3650 * jitter, now);
      zap.frequency.exponentialRampToValueAtTime(460 * jitter, now + 0.18);

      const zapBp = this.ctx.createBiquadFilter();
      zapBp.type = 'bandpass';
      zapBp.frequency.setValueAtTime(2200 * jitter, now);
      zapBp.Q.setValueAtTime(2.5, now);

      const zapGain = this.ctx.createGain();
      zapGain.gain.setValueAtTime(MIN_GAIN, now);
      zapGain.gain.linearRampToValueAtTime(0.14, now + 0.006);
      zapGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.2);

      zap.connect(zapBp);
      zapBp.connect(zapGain);
      zapGain.connect(this.output);

      carrier.start(now);
      mod.start(now);
      zap.start(now);
      carrier.stop(now + dur);
      mod.stop(now + dur);
      zap.stop(now + 0.22);
      carrier.onended = () => {
        try {
          carrier.disconnect();
          mod.disconnect();
          modGain.disconnect();
          bellGain.disconnect();
          zap.disconnect();
          zapBp.disconnect();
          zapGain.disconnect();
        } catch {
          // ignore
        }
      };
    } catch {
      // ignore
    }
  }

  /**
   * Massive sub-bass drop + white-noise thermal roar for Scorch Silo blasts.
   * Invokes duckCallback to duck the master bus (-9 dB for 0.8s, smooth recovery).
   */
  playScorchBoom(duckCallback?: () => void): void {
    const dur = 1.75;
    if (!this.claimVoice(SfxCategory.Scorch, dur, false)) return;

    if (duckCallback) {
      try {
        duckCallback();
      } catch {
        // ignore callback errors
      }
    }

    const now = this.ctx.currentTime;

    try {
      // 1. Massive seismic sub-bass drop (92 Hz -> 22 Hz)
      const sub = this.ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(92, now);
      sub.frequency.exponentialRampToValueAtTime(34, now + 0.32);
      sub.frequency.exponentialRampToValueAtTime(22, now + 1.45);

      const subBody = this.ctx.createOscillator();
      subBody.type = 'triangle';
      subBody.frequency.setValueAtTime(118, now);
      subBody.frequency.exponentialRampToValueAtTime(28, now + 0.7);

      const subGain = this.ctx.createGain();
      subGain.gain.setValueAtTime(MIN_GAIN, now);
      subGain.gain.linearRampToValueAtTime(0.68, now + 0.015);
      subGain.gain.exponentialRampToValueAtTime(0.32, now + 0.45);
      subGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 1.55);

      const bodyTrim = this.ctx.createGain();
      bodyTrim.gain.setValueAtTime(0.35, now);

      const shaper = this.ctx.createWaveShaper();
      shaper.curve = this.clipCurve;
      shaper.oversample = 'none';

      sub.connect(subGain);
      subBody.connect(bodyTrim);
      bodyTrim.connect(subGain);
      subGain.connect(shaper);
      shaper.connect(this.output);

      // 2. White-noise thermal shockwave roar
      const roar = this.createNoiseSource(this.whiteBuffer);
      const roarLp = this.ctx.createBiquadFilter();
      roarLp.type = 'lowpass';
      roarLp.frequency.setValueAtTime(3400, now);
      roarLp.frequency.exponentialRampToValueAtTime(620, now + 0.45);
      roarLp.frequency.exponentialRampToValueAtTime(150, now + 1.65);
      roarLp.Q.setValueAtTime(1.1, now);

      const roarGain = this.ctx.createGain();
      roarGain.gain.setValueAtTime(MIN_GAIN, now);
      roarGain.gain.linearRampToValueAtTime(0.55, now + 0.012);
      roarGain.gain.exponentialRampToValueAtTime(0.24, now + 0.55);
      roarGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 1.7);

      roar.connect(roarLp);
      roarLp.connect(roarGain);
      roarGain.connect(this.output);

      sub.start(now);
      subBody.start(now);
      roar.start(now, this.randomOffset(this.whiteBuffer));

      sub.stop(now + 1.6);
      subBody.stop(now + 0.78);
      roar.stop(now + dur);
      roar.onended = () => {
        try {
          sub.disconnect();
          subBody.disconnect();
          bodyTrim.disconnect();
          subGain.disconnect();
          shaper.disconnect();
          roar.disconnect();
          roarLp.disconnect();
          roarGain.disconnect();
        } catch {
          // ignore
        }
      };
    } catch {
      // ignore
    }
  }

  /**
   * Layered crunchy lowpass rubble descent for collapsing Strongholds / structures.
   */
  playStructCollapse(): void {
    const dur = 1.05;
    if (!this.claimVoice(SfxCategory.Collapse, dur, false)) return;

    const now = this.ctx.currentTime;
    const jitter = this.randRange(0.92, 1.08);

    try {
      // Structural groan / deep impact
      const groan = this.ctx.createOscillator();
      groan.type = 'sawtooth';
      groan.frequency.setValueAtTime(84 * jitter, now);
      groan.frequency.exponentialRampToValueAtTime(28 * jitter, now + 0.85);

      const groanLp = this.ctx.createBiquadFilter();
      groanLp.type = 'lowpass';
      groanLp.frequency.setValueAtTime(195, now);
      groanLp.frequency.exponentialRampToValueAtTime(65, now + 0.85);

      const gGain = this.ctx.createGain();
      gGain.gain.setValueAtTime(MIN_GAIN, now);
      gGain.gain.linearRampToValueAtTime(0.24, now + 0.02);
      gGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.9);

      groan.connect(groanLp);
      groanLp.connect(gGain);
      gGain.connect(this.output);
      groan.start(now);
      groan.stop(now + 0.94);

      // 3 staggered crunchy rubble cascades
      const offsets = [0, 0.14, 0.31];
      const freqs = [1150, 760, 480];
      const gains = [0.24, 0.18, 0.13];

      const cleanupNodes: AudioNode[] = [groan, groanLp, gGain];
      let lastNoise: AudioBufferSourceNode | null = null;

      for (let i = 0; i < offsets.length; i++) {
        const t0 = now + offsets[i];
        const noise = this.createNoiseSource(i === 0 ? this.whiteBuffer : this.pinkBuffer);
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(freqs[i] * jitter, t0);
        lp.frequency.exponentialRampToValueAtTime(150, t0 + 0.58);
        lp.Q.setValueAtTime(1.8, t0);

        const nGain = this.ctx.createGain();
        nGain.gain.setValueAtTime(MIN_GAIN, t0);
        nGain.gain.linearRampToValueAtTime(gains[i], t0 + 0.015);
        nGain.gain.exponentialRampToValueAtTime(MIN_GAIN, t0 + 0.65);

        noise.connect(lp);
        lp.connect(nGain);
        nGain.connect(this.output);

        noise.start(t0, this.randomOffset(i === 0 ? this.whiteBuffer : this.pinkBuffer));
        noise.stop(t0 + 0.68);
        cleanupNodes.push(noise, lp, nGain);
        lastNoise = noise;
      }

      if (lastNoise) {
        lastNoise.onended = () => {
          for (let i = 0; i < cleanupNodes.length; i++) {
            try {
              cleanupNodes[i].disconnect();
            } catch {
              // ignore
            }
          }
        };
      }
    } catch {
      // ignore
    }
  }

  /**
   * Gravelly subterranean rumble burst for Delver eruptions & Seed impacts.
   */
  playEruption(): void {
    const dur = 0.62;
    if (!this.claimVoice(SfxCategory.Eruption, dur, false)) return;

    const now = this.ctx.currentTime;
    const jitter = this.randRange(0.92, 1.1);

    try {
      // Gravelly amplitude-modulated pink noise rumble
      const noise = this.createNoiseSource(this.pinkBuffer);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(540 * jitter, now);
      lp.frequency.exponentialRampToValueAtTime(130, now + 0.56);
      lp.Q.setValueAtTime(2.0, now);

      const rumbleEnv = this.ctx.createGain();
      rumbleEnv.gain.setValueAtTime(MIN_GAIN, now);
      rumbleEnv.gain.linearRampToValueAtTime(0.28, now + 0.03);
      rumbleEnv.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.58);

      // Fast gravel flutter LFO (26 Hz)
      const gravelLfo = this.ctx.createOscillator();
      gravelLfo.type = 'triangle';
      gravelLfo.frequency.setValueAtTime(26 * jitter, now);
      const gravelDepth = this.ctx.createGain();
      gravelDepth.gain.setValueAtTime(0.08, now);
      gravelLfo.connect(gravelDepth);
      gravelDepth.connect(rumbleEnv.gain);

      // Rising-then-falling earth-breach thump
      const sub = this.ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(48 * jitter, now);
      sub.frequency.exponentialRampToValueAtTime(112 * jitter, now + 0.08);
      sub.frequency.exponentialRampToValueAtTime(34 * jitter, now + 0.48);

      const subGain = this.ctx.createGain();
      subGain.gain.setValueAtTime(MIN_GAIN, now);
      subGain.gain.linearRampToValueAtTime(0.26, now + 0.025);
      subGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.52);

      noise.connect(lp);
      lp.connect(rumbleEnv);
      rumbleEnv.connect(this.output);
      sub.connect(subGain);
      subGain.connect(this.output);

      noise.start(now, this.randomOffset(this.pinkBuffer));
      gravelLfo.start(now);
      sub.start(now);

      noise.stop(now + dur);
      gravelLfo.stop(now + dur);
      sub.stop(now + 0.55);
      noise.onended = () => {
        try {
          noise.disconnect();
          lp.disconnect();
          rumbleEnv.disconnect();
          gravelLfo.disconnect();
          gravelDepth.disconnect();
          sub.disconnect();
          subGain.disconnect();
        } catch {
          // ignore
        }
      };
    } catch {
      // ignore
    }
  }

  /**
   * Short clipped AM radio static burst for jammed Compact comms under Hush.
   */
  playHushStatic(): void {
    const dur = 0.28;
    if (!this.claimVoice(SfxCategory.Hush, dur, false)) return;

    const now = this.ctx.currentTime;

    try {
      const noise = this.createNoiseSource(this.whiteBuffer);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1680, now);
      bp.Q.setValueAtTime(3.2, now);

      const shaper = this.ctx.createWaveShaper();
      shaper.curve = this.clipCurve;

      // Choppy clipped AM burst envelope (3 short dropouts)
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(MIN_GAIN, now);
      env.gain.linearRampToValueAtTime(0.14, now + 0.008);
      env.gain.setValueAtTime(0.14, now + 0.065);
      env.gain.linearRampToValueAtTime(0.015, now + 0.078);
      env.gain.linearRampToValueAtTime(0.13, now + 0.105);
      env.gain.setValueAtTime(0.13, now + 0.165);
      env.gain.linearRampToValueAtTime(0.01, now + 0.185);
      env.gain.linearRampToValueAtTime(0.09, now + 0.21);
      env.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.27);

      // Clipped radio carrier squelch cut-off
      const tone = this.ctx.createOscillator();
      tone.type = 'square';
      tone.frequency.setValueAtTime(1180, now);
      tone.frequency.setValueAtTime(840, now + 0.055);
      const toneGain = this.ctx.createGain();
      toneGain.gain.setValueAtTime(MIN_GAIN, now);
      toneGain.gain.linearRampToValueAtTime(0.032, now + 0.006);
      toneGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.085);

      noise.connect(bp);
      tone.connect(toneGain);
      toneGain.connect(bp);
      bp.connect(shaper);
      shaper.connect(env);
      env.connect(this.output);

      noise.start(now, this.randomOffset(this.whiteBuffer));
      tone.start(now);
      noise.stop(now + dur);
      tone.stop(now + 0.095);
      noise.onended = () => {
        try {
          noise.disconnect();
          bp.disconnect();
          shaper.disconnect();
          env.disconnect();
          tone.disconnect();
          toneGain.disconnect();
        } catch {
          // ignore
        }
      };
    } catch {
      // ignore
    }
  }

  /**
   * Subtle wet chitin UI click.
   */
  playUiClick(pitch = 1): void {
    const dur = 0.05;
    if (!this.claimVoice(SfxCategory.Ui, dur, false)) return;

    const now = this.ctx.currentTime;
    const p = clamp(pitch, 0.5, 2.2);

    try {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(940 * p, now);
      osc.frequency.exponentialRampToValueAtTime(410 * p, now + 0.024);

      const oGain = this.ctx.createGain();
      oGain.gain.setValueAtTime(MIN_GAIN, now);
      oGain.gain.linearRampToValueAtTime(0.085, now + 0.002);
      oGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.032);

      const noise = this.createNoiseSource(this.pinkBuffer);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2350 * p, now);
      bp.Q.setValueAtTime(4.8, now);

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(MIN_GAIN, now);
      nGain.gain.linearRampToValueAtTime(0.05, now + 0.002);
      nGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.022);

      osc.connect(oGain);
      oGain.connect(this.output);
      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(this.output);

      osc.start(now);
      noise.start(now, this.randomOffset(this.pinkBuffer));
      osc.stop(now + dur);
      noise.stop(now + 0.03);
      osc.onended = () => {
        try {
          osc.disconnect();
          oGain.disconnect();
          noise.disconnect();
          bp.disconnect();
          nGain.disconnect();
        } catch {
          // ignore
        }
      };
    } catch {
      // ignore
    }
  }

  /**
   * Unpitched organic bio-mutation SFX for Adaptation evolution / Gene absorption.
   * Zero musical chords so it never clashes with human-composed music.
   */
  playEvolveChime(): void {
    const dur = 0.85;
    if (!this.claimVoice(SfxCategory.Evolve, dur, false)) return;

    const now = this.ctx.currentTime;
    try {
      // 1. Wet biological pressure swell (swept resonant bandpass noise)
      const noise = this.createNoiseSource(this.pinkBuffer);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.setValueAtTime(4.2, now);
      bp.frequency.setValueAtTime(320, now);
      bp.frequency.exponentialRampToValueAtTime(2400, now + 0.28);
      bp.frequency.exponentialRampToValueAtTime(980, now + 0.78);

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(MIN_GAIN, now);
      nGain.gain.linearRampToValueAtTime(0.16, now + 0.08);
      nGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.82);

      // 2. Crisp chitin-lock snap transient + low visceral pulse
      const snap = this.createNoiseSource(this.whiteBuffer);
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(2800, now);

      const sGain = this.ctx.createGain();
      sGain.gain.setValueAtTime(MIN_GAIN, now);
      sGain.gain.linearRampToValueAtTime(0.11, now + 0.006);
      sGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.08);

      const pulse = this.ctx.createOscillator();
      pulse.type = 'sine';
      pulse.frequency.setValueAtTime(110, now);
      pulse.frequency.exponentialRampToValueAtTime(42, now + 0.28);

      const pGain = this.ctx.createGain();
      pGain.gain.setValueAtTime(MIN_GAIN, now);
      pGain.gain.linearRampToValueAtTime(0.15, now + 0.015);
      pGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.32);

      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(this.output);

      snap.connect(hp);
      hp.connect(sGain);
      sGain.connect(this.output);

      pulse.connect(pGain);
      pGain.connect(this.output);

      noise.start(now, this.randomOffset(this.pinkBuffer));
      snap.start(now, this.randomOffset(this.whiteBuffer));
      pulse.start(now);

      noise.stop(now + dur);
      snap.stop(now + 0.1);
      pulse.stop(now + 0.34);

      noise.onended = () => {
        try {
          noise.disconnect();
          bp.disconnect();
          nGain.disconnect();
          snap.disconnect();
          hp.disconnect();
          sGain.disconnect();
          pulse.disconnect();
          pGain.disconnect();
        } catch {
          // ignore
        }
      };
    } catch {
      // ignore
    }
  }

  /**
   * Subtle crisp metallic airburst for Flak cannon explosions.
   */
  playFlakBurst(): void {
    const dur = 0.16;
    if (!this.claimVoice(SfxCategory.Flak, dur, true)) return;

    const now = this.ctx.currentTime;
    const jitter = this.randRange(0.88, 1.15);

    try {
      const noise = this.createNoiseSource(this.whiteBuffer);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1750 * jitter, now);
      bp.frequency.exponentialRampToValueAtTime(520 * jitter, now + 0.12);
      bp.Q.setValueAtTime(2.0, now);

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(MIN_GAIN, now);
      nGain.gain.linearRampToValueAtTime(0.14, now + 0.004);
      nGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.14);

      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(this.output);
      noise.start(now, this.randomOffset(this.whiteBuffer));
      noise.stop(now + dur);
      noise.onended = () => {
        try {
          noise.disconnect();
          bp.disconnect();
          nGain.disconnect();
        } catch {
          // ignore
        }
      };
    } catch {
      // ignore
    }
  }

  /**
   * Subtle crystalline deflection ping for Shield Mast hits.
   */
  playShieldHit(): void {
    const dur = 0.14;
    if (!this.claimVoice(SfxCategory.Shield, dur, false)) return;

    const now = this.ctx.currentTime;
    const jitter = this.randRange(0.94, 1.08);

    try {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1580 * jitter, now);
      osc.frequency.exponentialRampToValueAtTime(1120 * jitter, now + 0.12);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(MIN_GAIN, now);
      g.gain.linearRampToValueAtTime(0.06, now + 0.005);
      g.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.13);

      osc.connect(g);
      g.connect(this.output);
      osc.start(now);
      osc.stop(now + dur);
      osc.onended = () => {
        try {
          osc.disconnect();
          g.disconnect();
        } catch {
          // ignore
        }
      };
    } catch {
      // ignore
    }
  }

  /**
   * Permanently stops and disconnects continuous noise texture beds.
   */
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;

    const sources = [this.rainPatterSrc, this.rainBodySrc, this.dinSrc];
    for (let i = 0; i < sources.length; i++) {
      try {
        sources[i]?.stop();
        sources[i]?.disconnect();
      } catch {
        // ignore
      }
    }

    const nodes = [
      this.rainFilter,
      this.rainBodyFilter,
      this.rainBodyTrim,
      this.rainGain,
      this.dinFilter,
      this.dinGain,
    ];
    for (let i = 0; i < nodes.length; i++) {
      try {
        nodes[i]?.disconnect();
      } catch {
        // ignore
      }
    }

    this.rainPatterSrc = null;
    this.rainBodySrc = null;
    this.rainFilter = null;
    this.rainBodyFilter = null;
    this.rainBodyTrim = null;
    this.rainGain = null;
    this.dinSrc = null;
    this.dinFilter = null;
    this.dinGain = null;
  }
}
