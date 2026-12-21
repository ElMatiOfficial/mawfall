import type { SimPhase } from '../sim/world';

const MIN_GAIN = 0.0001;

// Rich dark D minor add9 choral intervals (Hz, A4 = 440)
// Root D2, Fifth A2, Octave D3, Minor Third F3, Ninth E3, Fifth A3
const CHORAL_INTERVALS_HZ: readonly number[] = [
  73.416, // D2 (root)
  110.0, // A2 (fifth)
  146.832, // D3 (octave)
  174.614, // F3 (minor third)
  164.814, // E3 (ninth)
  220.0, // A3 (upper fifth)
];

// Interval balance weights so the voicing stays deep, dark, and cathedral-like
const INTERVAL_WEIGHTS: readonly number[] = [1.0, 0.88, 0.82, 0.68, 0.52, 0.62];

const SUB_ROOT_HZ = 36.708; // D1 hollow sub-harmonic undertone
const VOICE_COUNT = 24;
const BASE_VOICES = 6;

// Vowel formant targets: dark "oo" <-> open cathedral "ah"
const FORMANT_OO_F1 = 300;
const FORMANT_OO_F2 = 870;
const FORMANT_AH_F1 = 730;
const FORMANT_AH_F2 = 1090;

// Detune offsets (cents) per tier of 6 voices
const TIER_DETUNE_CENTS: readonly (readonly number[])[] = [
  [-4, 4, -5, 5, -6, 6],
  [11, -11, 13, -13, 12, -12],
  [-19, 18, -21, 20, -17, 22],
  [26, -25, 28, -27, 24, -29],
];

// Stereo pan distribution per tier (-1..+1)
const TIER_PAN: readonly (readonly number[])[] = [
  [-0.2, 0.2, -0.32, 0.32, -0.15, 0.15],
  [0.46, -0.46, 0.54, -0.54, 0.4, -0.4],
  [-0.72, 0.72, -0.66, 0.66, -0.78, 0.78],
  [0.88, -0.88, 0.82, -0.82, 0.92, -0.92],
];

interface ChoirVoice {
  intervalIdx: number;
  tier: number;
  baseFreq: number;
  weight: number;
  activationThreshold: number; // 0..1 normalized log10 swarm density
  sawOsc: OscillatorNode;
  sinOsc: OscillatorNode;
  sawGain: GainNode;
  sinGain: GainNode;
  voiceGain: GainNode;
  panner: StereoPannerNode | null;
}

function clamp(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return lo;
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Generates a short dark cathedral stereo impulse response for the choir ConvolverNode.
 * Deterministic PRNG (no external audio assets).
 */
function createCathedralImpulse(ctx: AudioContext, durationSec = 1.65): AudioBuffer {
  const sampleRate = ctx.sampleRate || 44100;
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, length, sampleRate);
  let state = 0x51a7c3d9;

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let lp = 0;
    const lpAlpha = 0.14; // dark stone absorption
    for (let i = 0; i < length; i++) {
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      const white = ((state >>> 0) / 0xffffffff) * 2 - 1;
      lp += lpAlpha * (white - lp);
      const t = i / length;
      const attack = i < sampleRate * 0.03 ? i / (sampleRate * 0.03) : 1;
      const decay = Math.pow(1 - t, 2.7);
      data[i] = lp * attack * decay * 0.45;
    }
  }
  return buffer;
}

/**
 * Procedural living Hive Choir drone synthesizer.
 * Scales smoothly from 6 whispering hums to 24 detuned alien cathedral voices,
 * routed through twin parallel vowel formant bandpass filters ("oo" <-> "ah").
 */
export class ChoirSynth {
  private readonly ctx: AudioContext;
  private readonly voices: ChoirVoice[] = [];
  private readonly lfos: OscillatorNode[] = [];

  private readonly formantBus: GainNode;
  private readonly bodyBus: GainNode;
  private readonly bodyFilter: BiquadFilterNode;
  private readonly formant1: BiquadFilterNode;
  private readonly formant2: BiquadFilterNode;
  private readonly formant1Gain: GainNode;
  private readonly formant2Gain: GainNode;
  private readonly choirMix: GainNode;
  private readonly swellGain: GainNode;
  private readonly choirLevel: GainNode;
  private readonly outputGate: GainNode;
  private readonly subOsc: OscillatorNode;
  private readonly subGain: GainNode;

  private convolver: ConvolverNode | null = null;
  private reverbSend: GainNode | null = null;

  private breathPhase = 0;
  private silenceElapsed = 0;
  private swellRemaining = 0;
  private swellStrength = 0;
  private cantorPulse = 0;
  private lastReleaseSwellAt = -10;
  private active = false;
  private destroyed = false;

  constructor(ctx: AudioContext, destination: AudioNode) {
    this.ctx = ctx;
    const now = ctx.currentTime;

    // Gate controlling world-active vs menu fade-out (silences choir, reverb, and sub cleanly)
    this.outputGate = ctx.createGain();
    this.outputGate.gain.setValueAtTime(0, now);
    this.outputGate.connect(destination);

    // Swarm-scaled choir level envelope
    this.choirLevel = ctx.createGain();
    this.choirLevel.gain.setValueAtTime(0, now);
    this.choirLevel.connect(this.outputGate);

    // Dynamic swell stage (boosted during wave Release and Silence crescendo)
    this.swellGain = ctx.createGain();
    this.swellGain.gain.setValueAtTime(1.0, now);
    this.swellGain.connect(this.choirLevel);

    // Choir sum bus (post-formant + warm sub-body + optional cathedral reverb)
    this.choirMix = ctx.createGain();
    this.choirMix.gain.setValueAtTime(0.45, now);
    this.choirMix.connect(this.swellGain);

    // Optional procedural cathedral reverb send for spatial grandeur
    try {
      const conv = ctx.createConvolver();
      conv.buffer = createCathedralImpulse(ctx, 1.6);
      const send = ctx.createGain();
      send.gain.setValueAtTime(0.24, now);
      this.choirMix.connect(send);
      send.connect(conv);
      conv.connect(this.swellGain);
      this.convolver = conv;
      this.reverbSend = send;
    } catch {
      this.convolver = null;
      this.reverbSend = null;
    }

    // Twin parallel resonant bandpass vowel formant filters
    this.formantBus = ctx.createGain();
    this.formantBus.gain.setValueAtTime(1.0, now);

    this.formant1 = ctx.createBiquadFilter();
    this.formant1.type = 'bandpass';
    this.formant1.frequency.setValueAtTime(FORMANT_OO_F1, now);
    this.formant1.Q.setValueAtTime(4.8, now);

    this.formant2 = ctx.createBiquadFilter();
    this.formant2.type = 'bandpass';
    this.formant2.frequency.setValueAtTime(FORMANT_OO_F2, now);
    this.formant2.Q.setValueAtTime(5.6, now);

    this.formant1Gain = ctx.createGain();
    this.formant1Gain.gain.setValueAtTime(1.05, now);

    this.formant2Gain = ctx.createGain();
    this.formant2Gain.gain.setValueAtTime(0.72, now);

    this.formantBus.connect(this.formant1);
    this.formantBus.connect(this.formant2);
    this.formant1.connect(this.formant1Gain);
    this.formant2.connect(this.formant2Gain);
    this.formant1Gain.connect(this.choirMix);
    this.formant2Gain.connect(this.choirMix);

    // Warm low-passed chest body path so deep D2/A2 roots stay grounded below F1
    this.bodyBus = ctx.createGain();
    this.bodyBus.gain.setValueAtTime(0.26, now);
    this.bodyFilter = ctx.createBiquadFilter();
    this.bodyFilter.type = 'lowpass';
    this.bodyFilter.frequency.setValueAtTime(210, now);
    this.bodyFilter.Q.setValueAtTime(0.8, now);
    this.bodyBus.connect(this.bodyFilter);
    this.bodyFilter.connect(this.choirMix);

    // Dedicated hollow sub-harmonic D1 sine voice (for cathedral depth & Silence fade)
    this.subOsc = ctx.createOscillator();
    this.subOsc.type = 'sine';
    this.subOsc.frequency.setValueAtTime(SUB_ROOT_HZ, now);
    this.subGain = ctx.createGain();
    this.subGain.gain.setValueAtTime(0, now);
    this.subOsc.connect(this.subGain);
    this.subGain.connect(this.outputGate);
    this.subOsc.start(now);

    // 4 slow shared organic vibrato LFOs (one per voice tier)
    const lfoRates = [0.073, 0.117, 0.163, 0.211];
    const lfoDepths = [5.5, 7.5, 9.0, 10.5]; // cents
    const lfoOutputs: GainNode[] = [];
    for (let t = 0; t < 4; t++) {
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(lfoRates[t], now);
      const lfoGain = ctx.createGain();
      lfoGain.gain.setValueAtTime(lfoDepths[t], now);
      lfo.connect(lfoGain);
      lfo.start(now);
      this.lfos.push(lfo);
      lfoOutputs.push(lfoGain);
    }

    // Build all 24 blended sawtooth + sine voices (6 base + 18 scaling cathedral voices)
    const canPan = typeof ctx.createStereoPanner === 'function';
    for (let i = 0; i < VOICE_COUNT; i++) {
      const tier = (i / BASE_VOICES) | 0; // 0..3
      const intervalIdx = i % BASE_VOICES;
      const baseFreq = CHORAL_INTERVALS_HZ[intervalIdx];
      const detune = TIER_DETUNE_CENTS[tier][intervalIdx];
      const pan = TIER_PAN[tier][intervalIdx];
      const weight = INTERVAL_WEIGHTS[intervalIdx];

      const sawOsc = ctx.createOscillator();
      sawOsc.type = 'sawtooth';
      sawOsc.frequency.setValueAtTime(baseFreq, now);
      sawOsc.detune.setValueAtTime(detune, now);

      const sinOsc = ctx.createOscillator();
      sinOsc.type = 'sine';
      sinOsc.frequency.setValueAtTime(baseFreq, now);
      sinOsc.detune.setValueAtTime(detune * 0.5, now);

      // Connect tier LFO for living choral pitch shimmer
      lfoOutputs[tier].connect(sawOsc.detune);
      lfoOutputs[tier].connect(sinOsc.detune);

      const sawGain = ctx.createGain();
      sawGain.gain.setValueAtTime(0.45, now);

      const sinGain = ctx.createGain();
      sinGain.gain.setValueAtTime(0.55, now);

      const voiceGain = ctx.createGain();
      voiceGain.gain.setValueAtTime(0, now);

      sawOsc.connect(sawGain);
      sinOsc.connect(sinGain);
      sawGain.connect(voiceGain);
      sinGain.connect(voiceGain);

      let panner: StereoPannerNode | null = null;
      if (canPan) {
        try {
          panner = ctx.createStereoPanner();
          panner.pan.setValueAtTime(pan, now);
          voiceGain.connect(panner);
          panner.connect(this.formantBus);
          panner.connect(this.bodyBus);
        } catch {
          panner = null;
          voiceGain.connect(this.formantBus);
          voiceGain.connect(this.bodyBus);
        }
      } else {
        voiceGain.connect(this.formantBus);
        voiceGain.connect(this.bodyBus);
      }

      sawOsc.start(now);
      sinOsc.start(now);

      const activationThreshold = i < BASE_VOICES ? 0 : (i - BASE_VOICES + 0.5) / (VOICE_COUNT - BASE_VOICES);
      this.voices.push({
        intervalIdx,
        tier,
        baseFreq,
        weight,
        activationThreshold,
        sawOsc,
        sinOsc,
        sawGain,
        sinGain,
        voiceGain,
        panner,
      });
    }
  }

  /**
   * Updates the living Hive Choir continuously from simulation state.
   * @param swarmSize Active hive unit count (world.hive.activeCount)
   * @param alarm Planetary alarm percentage 0..100 (world.alarm)
   * @param phase Current simulation phase (world.phase)
   * @param combatIntensity Normalized combat density 0..1 derived from world.events
   * @param dt Frame delta seconds
   */
  update(
    swarmSize: number,
    alarm: number,
    phase: SimPhase,
    combatIntensity: number,
    dt: number,
  ): void {
    if (this.destroyed || this.ctx.state !== 'running') return;

    const safeDt = clamp(dt, 0, 0.2);
    const now = this.ctx.currentTime;
    this.active = true;
    this.breathPhase += safeDt * 0.52;

    if (this.swellRemaining > 0) {
      this.swellRemaining = Math.max(0, this.swellRemaining - safeDt);
    }
    if (this.cantorPulse > 0) {
      this.cantorPulse = Math.max(0, this.cantorPulse - safeDt * 0.75);
    }

    const safeSwarm = Math.max(0, Number.isFinite(swarmSize) ? swarmSize : 0);
    const logSwarm = Math.log10(Math.max(1, safeSwarm)); // 0 at 1, 4.0 at 10k, ~4.48 at 30k
    const density = clamp(logSwarm / 4.0, 0, 1);
    const safeCombat = clamp(combatIntensity, 0, 1);
    const safeAlarm = clamp(alarm, 0, 100);

    // Silence phase choreography: majestic cathedral swell -> hollow sub-harmonic fade
    let silenceGainMult = 1.0;
    let silenceVowelOverride = -1;
    let silenceSawMult = 1.0;
    let silenceSubBoost = 0;
    let silenceAlarmEase = 1.0;
    let silenceResolveTension = 0;

    if (phase === 'silence') {
      this.silenceElapsed += safeDt;
      const t = this.silenceElapsed;
      if (t < 1.8) {
        // Phase A (0..1.8s): Majestic cathedral swell open to "ah"
        const u = t / 1.8;
        const ease = u * u * (3 - 2 * u);
        silenceGainMult = 1.0 + 0.35 * ease;
        silenceVowelOverride = 0.45 + 0.52 * ease;
        silenceAlarmEase = 1.0 - 0.65 * ease;
        silenceSubBoost = 0.08 * ease;
      } else {
        // Phase B (1.8s..6.0s): Resolve into hollow sub-harmonic fade
        const u = clamp((t - 1.8) / 4.2, 0, 1);
        const smooth = u * u * (3 - 2 * u);
        silenceGainMult = Math.max(0.03, 1.35 * Math.pow(1 - smooth, 1.65));
        silenceVowelOverride = Math.max(0.02, 0.97 * (1 - smooth * 1.15));
        silenceSawMult = Math.max(0.05, 1 - smooth * 1.25);
        silenceAlarmEase = Math.max(0, 0.35 * (1 - smooth));
        silenceResolveTension = smooth;
        // Hollow sub-harmonic sine lingers gently then resolves
        const subBell = Math.sin(Math.min(1, u * 1.15) * Math.PI);
        silenceSubBoost = 0.24 * subBell + 0.05 * (1 - smooth);
      }
    } else {
      this.silenceElapsed = 0;
    }

    // Alarm pitch climb: up to +2 semitones as alarm approaches 100%
    const effectiveAlarm = safeAlarm * silenceAlarmEase;
    const pitchMult = Math.pow(2, (effectiveAlarm / 100) * (2 / 12));

    // Organic breathing + combat intensity + release swell -> vowel formant openness ("oo" -> "ah")
    const breath = Math.sin(this.breathPhase) * 0.055 + Math.sin(this.breathPhase * 0.43 + 1.1) * 0.035;
    const swellEnv = this.swellRemaining > 0 ? Math.sin((this.swellRemaining / 1.5) * Math.PI) * this.swellStrength : 0;

    let vowelOpen = clamp(
      0.08 + density * 0.34 + safeCombat * 0.52 + swellEnv * 0.45 + this.cantorPulse * 0.22 + breath,
      0,
      1,
    );
    if (silenceVowelOverride >= 0) {
      vowelOpen = clamp(silenceVowelOverride, 0, 1);
    }

    // Smoothly morph twin parallel formant bandpass filters ("oo" <-> "ah")
    const targetF1 = FORMANT_OO_F1 + (FORMANT_AH_F1 - FORMANT_OO_F1) * vowelOpen;
    const targetF2 = FORMANT_OO_F2 + (FORMANT_AH_F2 - FORMANT_OO_F2) * vowelOpen;
    const targetQ1 = 5.0 - vowelOpen * 1.3;
    const targetQ2 = 6.0 - vowelOpen * 1.5;

    this.formant1.frequency.setTargetAtTime(targetF1, now, 0.14);
    this.formant2.frequency.setTargetAtTime(targetF2, now, 0.14);
    this.formant1.Q.setTargetAtTime(targetQ1, now, 0.18);
    this.formant2.Q.setTargetAtTime(targetQ2, now, 0.18);
    this.bodyFilter.frequency.setTargetAtTime(185 + vowelOpen * 95, now, 0.18);

    // Master choir gain scaled by log10(max(1, swarmSize)) and simulation phase
    let targetMaster = 0;
    if (phase === 'landing') {
      targetMaster = 0.14; // distant eerie planetary hum awaiting drop
    } else if (phase === 'play') {
      targetMaster = safeSwarm > 0 ? 0.18 + density * 0.78 : 0.07;
    } else if (phase === 'silence') {
      targetMaster = (0.24 + density * 0.72) * silenceGainMult;
    } else if (phase === 'victory') {
      targetMaster = 0.06;
    } else {
      // defeat
      targetMaster = 0.03;
    }

    this.outputGate.gain.setTargetAtTime(1.0, now, 0.12);
    this.choirLevel.gain.setTargetAtTime(clamp(targetMaster, 0, 1.15), now, 0.16);

    // Sawtooth vs sine harmonic blend: small swarm = whispery sine; big swarm + combat = brassy cathedral saw
    const sawRatio = clamp((0.26 + density * 0.34 + safeCombat * 0.24) * silenceSawMult, 0.04, 0.76);
    const sinRatio = clamp(0.74 - density * 0.22 + silenceResolveTension * 0.32, 0.32, 0.95);

    // Update all 24 voices (smoothly activating voices 6..23 with log10 swarm size)
    let activeWeightSum = 0;
    for (let i = 0; i < VOICE_COUNT; i++) {
      const v = this.voices[i];
      let voiceLevel: number;
      if (i < BASE_VOICES) {
        // Core 6 voices always hum; intensify smoothly with swarm size
        voiceLevel = 0.45 + 0.55 * density;
      } else {
        // Additional 18 voices bloom smoothly across log10(swarmSize) up to 10,000+
        const span = 0.14;
        voiceLevel = clamp((density - v.activationThreshold + span) / span, 0, 1);
      }

      // During Silence resolution, ease out upper tiers and tense ninth (E3, intervalIdx 4)
      if (silenceResolveTension > 0) {
        if (v.tier >= 2) {
          voiceLevel *= Math.max(0, 1 - silenceResolveTension * 1.5);
        } else if (v.tier === 1) {
          voiceLevel *= Math.max(0.15, 1 - silenceResolveTension * 0.9);
        }
        if (v.intervalIdx === 4) {
          // Resolve ninth E3 into pure D minor / open fifth
          voiceLevel *= Math.max(0, 1 - silenceResolveTension * 1.7);
        } else if (v.intervalIdx === 3) {
          // Softly thin minor third toward hollow fifth at the very tail
          voiceLevel *= Math.max(0.2, 1 - silenceResolveTension * 0.85);
        }
      }

      const scaledVoice = voiceLevel * v.weight;
      activeWeightSum += scaledVoice;

      v.sawOsc.frequency.setTargetAtTime(v.baseFreq * pitchMult, now, 0.22);
      v.sinOsc.frequency.setTargetAtTime(v.baseFreq * pitchMult, now, 0.22);
      v.sawGain.gain.setTargetAtTime(sawRatio, now, 0.15);
      v.sinGain.gain.setTargetAtTime(sinRatio, now, 0.15);
      v.voiceGain.gain.setTargetAtTime(scaledVoice * 0.125, now, 0.18);
    }

    // Gentle energy normalization so 24 voices sound huge & lush without clipping
    const norm = activeWeightSum > 1 ? 1 / Math.pow(activeWeightSum / 3.5, 0.42) : 1.0;
    const choirMixTarget = clamp(0.46 * norm * (1 + safeCombat * 0.16 + this.cantorPulse * 0.14), 0.22, 0.72);
    this.choirMix.gain.setTargetAtTime(choirMixTarget, now, 0.16);

    // Cathedral reverb wet mix deepens with swarm size and Silence phase
    if (this.reverbSend) {
      const wetTarget = clamp(0.16 + density * 0.22 + (phase === 'silence' ? 0.16 : 0), 0.12, 0.48);
      this.reverbSend.gain.setTargetAtTime(wetTarget, now, 0.22);
    }

    // Sub-harmonic D1 undertone swells for large cathedral swarms and Silence resolution
    const baseSub = phase === 'play' ? Math.max(0, density - 0.35) * 0.24 : 0;
    const targetSub = clamp(baseSub + silenceSubBoost, 0, 0.34);
    this.subOsc.frequency.setTargetAtTime(SUB_ROOT_HZ * pitchMult, now, 0.24);
    this.subGain.gain.setTargetAtTime(targetSub, now, 0.22);
  }

  /**
   * 1.5s harmonic filter + gain crescendo + deep 55 Hz -> 28 Hz sub-bass thump
   * scaled by log10(unitCount). Fired when releasing a swarm wave.
   */
  triggerReleaseSwell(unitCount: number): void {
    if (this.destroyed || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    if (now - this.lastReleaseSwellAt < 0.14) return;
    this.lastReleaseSwellAt = now;

    const count = Math.max(1, Number.isFinite(unitCount) ? unitCount : 1);
    const scale = clamp(Math.log10(Math.max(10, count)) / 4.0, 0.25, 1.15);

    this.swellRemaining = 1.5;
    this.swellStrength = scale;

    this.outputGate.gain.setTargetAtTime(1.0, now, 0.04);

    // 1.5s Choir gain crescendo + settle
    const peakGain = 1.0 + 0.52 * scale;
    const g = this.swellGain.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(Math.max(MIN_GAIN, g.value || 1.0), now);
    g.linearRampToValueAtTime(peakGain, now + 0.45);
    g.exponentialRampToValueAtTime(1.0 + 0.22 * scale, now + 1.05);
    g.linearRampToValueAtTime(1.0, now + 1.5);

    // Briefly open formant brightness across the 1.5s crescendo
    const f1 = this.formant1.frequency;
    const f2 = this.formant2.frequency;
    f1.setTargetAtTime(FORMANT_AH_F1, now, 0.18);
    f2.setTargetAtTime(FORMANT_AH_F2, now, 0.18);

    // Harmonic choral brass/overtone surge through the formant bank (D3 + A3)
    this.spawnHarmonicSurge(now, scale);

    // Deep seismic 55 Hz -> 28 Hz sub-bass thump bypassing formant filters
    this.spawnSubThump(now, scale);
  }

  /**
   * Subtle eerie resonant swell when a Cantor emits a Dirge / Hush pulse.
   */
  triggerCantorPulse(): void {
    if (this.destroyed || this.ctx.state !== 'running') return;
    this.cantorPulse = Math.min(1, this.cantorPulse + 0.55);
  }

  private spawnHarmonicSurge(now: number, scale: number): void {
    try {
      const surgeGain = this.ctx.createGain();
      surgeGain.gain.setValueAtTime(MIN_GAIN, now);
      surgeGain.gain.exponentialRampToValueAtTime(0.14 * scale, now + 0.42);
      surgeGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 1.5);
      surgeGain.connect(this.formantBus);

      const osc1 = this.ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.setValueAtTime(146.832, now); // D3
      osc1.frequency.exponentialRampToValueAtTime(148.5, now + 1.45);

      const osc2 = this.ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(220.0, now); // A3
      osc2.frequency.exponentialRampToValueAtTime(293.665, now + 0.85); // blooms to D4

      osc1.connect(surgeGain);
      osc2.connect(surgeGain);

      const end = now + 1.54;
      osc1.start(now);
      osc2.start(now);
      osc1.stop(end);
      osc2.stop(end);
      osc1.onended = () => {
        try {
          osc1.disconnect();
          osc2.disconnect();
          surgeGain.disconnect();
        } catch {
          // ignore cleanup errors
        }
      };
    } catch {
      // ignore synthesis failure in restricted contexts
    }
  }

  private spawnSubThump(now: number, scale: number): void {
    try {
      const subOsc = this.ctx.createOscillator();
      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime(55, now);
      subOsc.frequency.exponentialRampToValueAtTime(28, now + 0.72);

      const subTri = this.ctx.createOscillator();
      subTri.type = 'triangle';
      subTri.frequency.setValueAtTime(55, now);
      subTri.frequency.exponentialRampToValueAtTime(28, now + 0.58);

      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(135, now);
      lp.frequency.exponentialRampToValueAtTime(58, now + 0.9);

      const triTrim = this.ctx.createGain();
      triTrim.gain.setValueAtTime(0.35, now);

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(MIN_GAIN, now);
      env.gain.linearRampToValueAtTime(0.46 * scale, now + 0.025);
      env.gain.exponentialRampToValueAtTime(0.2 * scale, now + 0.38);
      env.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 1.15);

      subOsc.connect(lp);
      subTri.connect(triTrim);
      triTrim.connect(lp);
      lp.connect(env);
      env.connect(this.outputGate);

      const end = now + 1.2;
      subOsc.start(now);
      subTri.start(now);
      subOsc.stop(end);
      subTri.stop(end);
      subOsc.onended = () => {
        try {
          subOsc.disconnect();
          subTri.disconnect();
          triTrim.disconnect();
          lp.disconnect();
          env.disconnect();
        } catch {
          // ignore cleanup errors
        }
      };
    } catch {
      // ignore synthesis failure
    }
  }

  /**
   * Smoothly fades the choir down to silence (e.g. when returning to menus).
   */
  fadeOut(durationSec = 0.55): void {
    if (this.destroyed) return;
    this.active = false;
    this.silenceElapsed = 0;
    this.swellRemaining = 0;
    this.cantorPulse = 0;

    if (this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const dur = Math.max(0.05, durationSec);
    try {
      this.outputGate.gain.cancelScheduledValues(now);
      this.outputGate.gain.setValueAtTime(Math.max(0, this.outputGate.gain.value), now);
      this.outputGate.gain.linearRampToValueAtTime(0, now + dur);

      this.choirLevel.gain.cancelScheduledValues(now);
      this.choirLevel.gain.setValueAtTime(Math.max(0, this.choirLevel.gain.value), now);
      this.choirLevel.gain.linearRampToValueAtTime(0, now + dur);

      this.subGain.gain.cancelScheduledValues(now);
      this.subGain.gain.setValueAtTime(Math.max(0, this.subGain.gain.value), now);
      this.subGain.gain.linearRampToValueAtTime(0, now + dur);

      this.swellGain.gain.cancelScheduledValues(now);
      this.swellGain.gain.setTargetAtTime(1.0, now, 0.15);
    } catch {
      // ignore scheduling errors
    }
  }

  isActive(): boolean {
    return this.active && !this.destroyed;
  }

  /**
   * Permanently stops and disconnects all choir oscillators and filter nodes.
   */
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.active = false;

    for (let i = 0; i < this.voices.length; i++) {
      const v = this.voices[i];
      try {
        v.sawOsc.stop();
        v.sinOsc.stop();
        v.sawOsc.disconnect();
        v.sinOsc.disconnect();
        v.sawGain.disconnect();
        v.sinGain.disconnect();
        v.voiceGain.disconnect();
        v.panner?.disconnect();
      } catch {
        // ignore already stopped
      }
    }
    this.voices.length = 0;

    for (let i = 0; i < this.lfos.length; i++) {
      try {
        this.lfos[i].stop();
        this.lfos[i].disconnect();
      } catch {
        // ignore
      }
    }
    this.lfos.length = 0;

    try {
      this.subOsc.stop();
      this.subOsc.disconnect();
      this.subGain.disconnect();
      this.formantBus.disconnect();
      this.bodyBus.disconnect();
      this.bodyFilter.disconnect();
      this.formant1.disconnect();
      this.formant2.disconnect();
      this.formant1Gain.disconnect();
      this.formant2Gain.disconnect();
      this.choirMix.disconnect();
      this.reverbSend?.disconnect();
      this.convolver?.disconnect();
      this.swellGain.disconnect();
      this.choirLevel.disconnect();
      this.outputGate.disconnect();
    } catch {
      // ignore
    }
  }
}
