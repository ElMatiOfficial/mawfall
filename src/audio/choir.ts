import type { SimPhase } from '../sim/world';

const MIN_GAIN = 0.0001;

function clamp(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return lo;
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Generates an unpitched stereo organic noise buffer (pink/brown/rustle blend).
 * Zero musical pitch or harmonic intervals so it never clashes with human-composed music.
 */
function createOrganicNoiseBuffer(
  ctx: AudioContext,
  durationSec: number,
  seed: number,
  mode: 'rustle' | 'rumble'
): AudioBuffer {
  const sampleRate = ctx.sampleRate || 44100;
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, length, sampleRate);
  let state = seed >>> 0;

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let prev = 0;

    for (let i = 0; i < length; i++) {
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      const white = ((state >>> 0) / 0xffffffff) * 2 - 1;

      if (mode === 'rumble') {
        // Deep unpitched earth-tremor brownian air rumble
        prev = (prev + 0.025 * white) / 1.025;
        data[i] = clamp(prev * 3.2, -1, 1);
      } else {
        // Crisp chitinous skittering/whispering rustle texture (pink + micro-clicks)
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        const pink = (b0 + b1 + b2 + white * 0.12) * 0.72;
        const microTick = Math.abs(white) > 0.988 ? white * 0.45 : 0;
        data[i] = clamp(pink + microTick, -1, 1);
      }
    }

    // Seamless crossfade loop ends (60ms)
    const fadeSamples = Math.min(Math.floor(sampleRate * 0.06), Math.floor(length * 0.2));
    for (let i = 0; i < fadeSamples; i++) {
      const t = i / fadeSamples;
      data[length - fadeSamples + i] = data[length - fadeSamples + i] * (1 - t) + data[i] * t;
    }
  }

  return buffer;
}

/**
 * Unpitched organic Swarm Ambience & Wave Release SFX synthesizer (formerly ChoirSynth).
 * Produces ZERO musical pitches, melodies, or chords — only skittering chitin rustle,
 * low air-pressure rumble scaling with log10(swarm size), and wave-release rush/thump SFX
 * so human-composed music tracks layer cleanly in any key.
 */
export class ChoirSynth {
  private readonly ctx: AudioContext;
  private readonly rustleSrc: AudioBufferSourceNode;
  private readonly rumbleSrc: AudioBufferSourceNode;
  private readonly rustleFilter: BiquadFilterNode;
  private readonly rumbleFilter: BiquadFilterNode;
  private readonly rustleGain: GainNode;
  private readonly rumbleGain: GainNode;
  private readonly masterBus: GainNode;
  private readonly outputGate: GainNode;
  private readonly releaseNoiseBuf: AudioBuffer;

  private breathPhase = 0;
  private silenceElapsed = 0;
  private wasSilence = false;
  private destroyed = false;

  constructor(ctx: AudioContext, destination: AudioNode) {
    this.ctx = ctx;
    const now = ctx.currentTime;

    const rustleBuf = createOrganicNoiseBuffer(ctx, 4.0, 0x2f6e2b1, 'rustle');
    const rumbleBuf = createOrganicNoiseBuffer(ctx, 4.5, 0x9e3779b9, 'rumble');
    this.releaseNoiseBuf = createOrganicNoiseBuffer(ctx, 2.0, 0x51a7c3d9, 'rustle');

    this.rustleSrc = ctx.createBufferSource();
    this.rustleSrc.buffer = rustleBuf;
    this.rustleSrc.loop = true;

    this.rumbleSrc = ctx.createBufferSource();
    this.rumbleSrc.buffer = rumbleBuf;
    this.rumbleSrc.loop = true;

    this.rustleFilter = ctx.createBiquadFilter();
    this.rustleFilter.type = 'bandpass';
    this.rustleFilter.frequency.setValueAtTime(1450, now);
    this.rustleFilter.Q.setValueAtTime(1.1, now);

    this.rumbleFilter = ctx.createBiquadFilter();
    this.rumbleFilter.type = 'lowpass';
    this.rumbleFilter.frequency.setValueAtTime(115, now);
    this.rumbleFilter.Q.setValueAtTime(0.8, now);

    this.rustleGain = ctx.createGain();
    this.rustleGain.gain.setValueAtTime(MIN_GAIN, now);

    this.rumbleGain = ctx.createGain();
    this.rumbleGain.gain.setValueAtTime(MIN_GAIN, now);

    this.masterBus = ctx.createGain();
    this.masterBus.gain.setValueAtTime(1.0, now);

    this.outputGate = ctx.createGain();
    this.outputGate.gain.setValueAtTime(MIN_GAIN, now);

    this.rustleSrc.connect(this.rustleFilter);
    this.rustleFilter.connect(this.rustleGain);
    this.rustleGain.connect(this.masterBus);

    this.rumbleSrc.connect(this.rumbleFilter);
    this.rumbleFilter.connect(this.rumbleGain);
    this.rumbleGain.connect(this.masterBus);

    this.masterBus.connect(this.outputGate);
    this.outputGate.connect(destination);

    this.rustleSrc.start(now);
    this.rumbleSrc.start(now);
  }

  /**
   * Scales unpitched swarm rustle & subterranean rumble smoothly with log10(swarmSize).
   */
  update(
    swarmSize: number,
    alarm: number,
    phase: SimPhase,
    combatIntensity: number,
    dt: number
  ): void {
    if (this.destroyed || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const safeDt = clamp(dt, 0, 0.2);
    this.breathPhase += safeDt * 0.45;

    const isSilence = phase === 'silence';
    if (isSilence) {
      if (!this.wasSilence) {
        this.silenceElapsed = 0;
        this.wasSilence = true;
      }
      this.silenceElapsed += safeDt;
    } else {
      this.wasSilence = false;
      this.silenceElapsed = 0;
    }

    const active = phase === 'play' || phase === 'landing' || isSilence;
    const logSwarm = swarmSize > 0 ? Math.log10(Math.max(1, swarmSize)) : 0;
    const density = clamp(logSwarm / 4.2, 0, 1); // 10 -> 0.24, 1k -> 0.71, 16k -> 1.0
    const combat = clamp(combatIntensity, 0, 1);
    const alarmNorm = clamp(alarm / 100, 0, 1);
    const breath = 0.88 + 0.12 * Math.sin(this.breathPhase);

    let gateTarget = active ? 0.95 : MIN_GAIN;
    if (isSilence) {
      // Soft wind-down over the 20s Silence harvest
      gateTarget = clamp(1 - this.silenceElapsed / 18, 0.05, 0.9);
    }

    const rustleLevel = active ? Math.max(MIN_GAIN, (0.015 + density * 0.13 + combat * 0.045) * breath) : MIN_GAIN;
    const rumbleLevel = active ? Math.max(MIN_GAIN, (0.01 + density * 0.16 + alarmNorm * 0.05) * breath) : MIN_GAIN;

    const rustleFreq = 1150 + density * 950 + combat * 650;
    const rumbleFreq = 85 + density * 65 + alarmNorm * 40;

    try {
      this.outputGate.gain.setTargetAtTime(gateTarget, now, 0.22);
      this.rustleGain.gain.setTargetAtTime(rustleLevel, now, 0.2);
      this.rumbleGain.gain.setTargetAtTime(rumbleLevel, now, 0.24);
      this.rustleFilter.frequency.setTargetAtTime(rustleFreq, now, 0.25);
      this.rumbleFilter.frequency.setTargetAtTime(rumbleFreq, now, 0.25);
    } catch {
      // ignore scheduling issues on context teardown
    }
  }

  /**
   * Unpitched wave-release SFX: sweeping rush-of-chitin whoosh + low percussive impact thump.
   * Contains no musical pitch or chord.
   */
  triggerReleaseSwell(unitCount: number): void {
    if (this.destroyed || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const mag = clamp(Math.log10(Math.max(10, unitCount)) / 4.0, 0.25, 1.0);

    try {
      // 1. Low percussive sub-thump transient (rapid unpitched drop 68 -> 24 Hz)
      const thump = this.ctx.createOscillator();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(68, now);
      thump.frequency.exponentialRampToValueAtTime(24, now + 0.38);

      const thumpGain = this.ctx.createGain();
      thumpGain.gain.setValueAtTime(MIN_GAIN, now);
      thumpGain.gain.linearRampToValueAtTime(0.28 * mag, now + 0.02);
      thumpGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.45);

      thump.connect(thumpGain);
      thumpGain.connect(this.masterBus);
      thump.start(now);
      thump.stop(now + 0.48);

      // 2. Sweeping unpitched rush-of-swarm air whoosh (1.3 s)
      const rush = this.ctx.createBufferSource();
      rush.buffer = this.releaseNoiseBuf;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.setValueAtTime(1.5, now);
      bp.frequency.setValueAtTime(260, now);
      bp.frequency.exponentialRampToValueAtTime(2200, now + 0.55);
      bp.frequency.exponentialRampToValueAtTime(420, now + 1.35);

      const rushGain = this.ctx.createGain();
      rushGain.gain.setValueAtTime(MIN_GAIN, now);
      rushGain.gain.linearRampToValueAtTime(0.22 * mag, now + 0.35);
      rushGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 1.4);

      rush.connect(bp);
      bp.connect(rushGain);
      rushGain.connect(this.masterBus);
      rush.start(now);
      rush.stop(now + 1.45);

      rush.onended = () => {
        try {
          thump.disconnect();
          thumpGain.disconnect();
          rush.disconnect();
          bp.disconnect();
          rushGain.disconnect();
        } catch {
          // ignore
        }
      };
    } catch {
      // ignore
    }
  }

  /**
   * Unpitched hollow pressure-pulse SFX when the Cantor emits a Dirge / Hush wave.
   */
  triggerCantorPulse(): void {
    if (this.destroyed || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    try {
      const rush = this.ctx.createBufferSource();
      rush.buffer = this.releaseNoiseBuf;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.setValueAtTime(3.0, now);
      bp.frequency.setValueAtTime(620, now);
      bp.frequency.exponentialRampToValueAtTime(190, now + 0.65);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(MIN_GAIN, now);
      g.gain.linearRampToValueAtTime(0.16, now + 0.08);
      g.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.72);

      rush.connect(bp);
      bp.connect(g);
      g.connect(this.masterBus);
      rush.start(now);
      rush.stop(now + 0.76);
      rush.onended = () => {
        try {
          rush.disconnect();
          bp.disconnect();
          g.disconnect();
        } catch {
          // ignore
        }
      };
    } catch {
      // ignore
    }
  }

  fadeOut(durationSec = 0.55): void {
    if (this.destroyed || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const tc = Math.max(0.05, durationSec * 0.33);
    try {
      this.outputGate.gain.setTargetAtTime(MIN_GAIN, now, tc);
    } catch {
      // ignore
    }
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    try {
      this.rustleSrc.stop();
      this.rumbleSrc.stop();
    } catch {
      // ignore
    }
    try {
      this.rustleSrc.disconnect();
      this.rumbleSrc.disconnect();
      this.rustleFilter.disconnect();
      this.rumbleFilter.disconnect();
      this.rustleGain.disconnect();
      this.rumbleGain.disconnect();
      this.masterBus.disconnect();
      this.outputGate.disconnect();
    } catch {
      // ignore
    }
  }
}
