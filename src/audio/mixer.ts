import {
  DAMAGE_TYPE_COUNT,
  MAX_PROJECTILES,
  ProjectileKind,
  TICK_RATE,
  VisualEventKind,
} from '../sim/constants';
import type { SimWorld } from '../sim/world';
import { ChoirSynth } from './choir';
import { SfxSynth } from './sfx';

const MIN_GAIN = 0.0001;
const EVENT_BUCKET_COUNT = 20;

export interface AudioSettings {
  masterVolume: number;
  sfxVolume: number;
  droneVolume: number;
  muted: boolean;
}

type AudioContextCtor = typeof AudioContext;

interface WindowWithWebkitAudio {
  AudioContext?: AudioContextCtor;
  webkitAudioContext?: AudioContextCtor;
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function resolveAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as WindowWithWebkitAudio;
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

/**
 * Master Web Audio mixer & simulation-to-sound driver for MAWFALL v0.1.
 * Lazily initializes AudioContext on first user gesture and fails silently
 * in headless browsers or restricted autoplay environments.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private duckGain: GainNode | null = null;
  private droneGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;

  private choir: ChoirSynth | null = null;
  private sfx: SfxSynth | null = null;

  private settings: AudioSettings = {
    masterVolume: 0.75,
    sfxVolume: 0.85,
    droneVolume: 0.75,
    muted: false,
  };

  // Zero-allocation world tracking & event bucketing scratch buffers
  private readonly eventBuckets = new Int32Array(EVENT_BUCKET_COUNT);
  private readonly lastEventPlayAt = new Float64Array(EVENT_BUCKET_COUNT);
  private readonly seenProjectiles = new Uint8Array(MAX_PROJECTILES);
  private readonly lastAdaptationRank = new Uint8Array(DAMAGE_TYPE_COUNT);

  private lastTick = -1;
  private lastFeedId = 0;
  private adaptationSynced = false;
  private smoothedCombat = 0;
  private smoothedDeathRate = 0;
  private smoothedOverflow = 0;
  private lastMortarFireAt = -10;
  private lastHushAt = -10;
  private lastEvolveAt = -10;
  private lastReleaseAt = -10;
  private destroyed = false;

  // Bound once to avoid per-event closure allocations in hot loop
  private readonly onScorchDuck = (): void => {
    this.triggerMasterDuck(-9, 0.8);
  };

  constructor() {
    this.lastEventPlayAt.fill(-10);
  }

  /**
   * Lazily creates and/or resumes the Web Audio graph on a user gesture.
   * Safe to call repeatedly; never throws in headless or locked browsers.
   */
  unlock(): void {
    if (this.destroyed) return;

    try {
      if (!this.ctx) {
        const Ctor = resolveAudioContextCtor();
        if (!Ctor) return;

        const ctx = new Ctor();
        const now = ctx.currentTime;

        const masterGain = ctx.createGain();
        const compressor = ctx.createDynamicsCompressor();
        const duckGain = ctx.createGain();
        const droneGain = ctx.createGain();
        const sfxGain = ctx.createGain();

        // Master bus dynamics compressor to glue 24-voice cathedral + dense combat SFX
        compressor.threshold.setValueAtTime(-14, now);
        compressor.knee.setValueAtTime(18, now);
        compressor.ratio.setValueAtTime(4, now);
        compressor.attack.setValueAtTime(0.006, now);
        compressor.release.setValueAtTime(0.18, now);

        duckGain.gain.setValueAtTime(1.0, now);

        const effectiveMaster = this.settings.muted ? 0 : this.settings.masterVolume;
        masterGain.gain.setValueAtTime(effectiveMaster, now);
        droneGain.gain.setValueAtTime(this.settings.droneVolume, now);
        sfxGain.gain.setValueAtTime(this.settings.sfxVolume, now);

        // Signal routing: [droneGain, sfxGain] -> duckGain -> compressor -> masterGain -> destination
        droneGain.connect(duckGain);
        sfxGain.connect(duckGain);
        duckGain.connect(compressor);
        compressor.connect(masterGain);
        masterGain.connect(ctx.destination);

        this.ctx = ctx;
        this.masterGain = masterGain;
        this.compressor = compressor;
        this.duckGain = duckGain;
        this.droneGain = droneGain;
        this.sfxGain = sfxGain;

        this.choir = new ChoirSynth(ctx, droneGain);
        this.sfx = new SfxSynth(ctx, sfxGain);
      }

      if (this.ctx && this.ctx.state === 'suspended') {
        const res = this.ctx.resume();
        if (res && typeof res.catch === 'function') {
          res.catch(() => {
            // Ignore autoplay rejection in headless / non-gesture calls
          });
        }
      }
    } catch {
      // Fail safely without throwing in headless or restricted Web Audio environments
    }
  }

  /**
   * Applies volume and mute settings smoothly without audio clicks.
   * Structurally compatible with GameSettings.
   */
  applySettings(settings: AudioSettings): void {
    this.settings = {
      masterVolume: clamp01(settings.masterVolume),
      sfxVolume: clamp01(settings.sfxVolume),
      droneVolume: clamp01(settings.droneVolume),
      muted: Boolean(settings.muted),
    };
    this.syncBusGains();
  }

  /**
   * Toggles mute state and returns the new muted boolean.
   */
  toggleMute(): boolean {
    this.settings.muted = !this.settings.muted;
    this.syncBusGains();
    return this.settings.muted;
  }

  getSettings(): AudioSettings {
    return { ...this.settings };
  }

  isMuted(): boolean {
    return this.settings.muted;
  }

  isUnlocked(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  private syncBusGains(): void {
    if (!this.ctx || this.destroyed) return;
    const now = this.ctx.currentTime;
    const effectiveMaster = this.settings.muted ? 0 : this.settings.masterVolume;
    try {
      if (this.ctx.state === 'running') {
        this.masterGain?.gain.setTargetAtTime(effectiveMaster, now, 0.025);
        this.droneGain?.gain.setTargetAtTime(this.settings.droneVolume, now, 0.025);
        this.sfxGain?.gain.setTargetAtTime(this.settings.sfxVolume, now, 0.025);
      } else {
        this.masterGain?.gain.setValueAtTime(effectiveMaster, now);
        this.droneGain?.gain.setValueAtTime(this.settings.droneVolume, now);
        this.sfxGain?.gain.setValueAtTime(this.settings.sfxVolume, now);
      }
    } catch {
      // ignore
    }
  }

  /**
   * Ducks the master mix by `db` (e.g. -9 dB) for `holdSec` (e.g. 0.8s)
   * with a crisp transient punch window and smooth exponential recovery.
   */
  private triggerMasterDuck(db = -9, holdSec = 0.8): void {
    if (!this.ctx || !this.duckGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const targetLinear = Math.max(MIN_GAIN, Math.pow(10, db / 20));
    const transientDelay = 0.035;
    const attackEnd = now + transientDelay + 0.045;
    const holdEnd = attackEnd + Math.max(0.05, holdSec);
    const recoverEnd = holdEnd + 0.85;

    try {
      const g = this.duckGain.gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(Math.max(MIN_GAIN, g.value || 1.0), now);
      g.setValueAtTime(Math.max(MIN_GAIN, g.value || 1.0), now + transientDelay);
      g.linearRampToValueAtTime(targetLinear, attackEnd);
      g.setValueAtTime(targetLinear, holdEnd);
      g.exponentialRampToValueAtTime(1.0, recoverEnd);
    } catch {
      // ignore
    }
  }

  private resetWorldTracking(): void {
    this.lastTick = -1;
    this.lastFeedId = 0;
    this.adaptationSynced = false;
    this.lastAdaptationRank.fill(0);
    this.seenProjectiles.fill(0);
    this.eventBuckets.fill(0);
    this.lastEventPlayAt.fill(-10);
    this.smoothedCombat = 0;
    this.smoothedDeathRate = 0;
    this.smoothedOverflow = 0;
    this.lastMortarFireAt = -10;
    this.lastHushAt = -10;
    this.lastEvolveAt = -10;
    this.lastReleaseAt = -10;
  }

  /**
   * Drives the Hive Choir, voice-capped SFX, continuous mass-death rain texture,
   * mortar fire tracking, and jammed-comms static directly from SimWorld.
   */
  updateFromWorld(world: SimWorld, dt: number): void {
    if (this.destroyed) return;

    const safeDt = Number.isFinite(dt) ? Math.max(0, Math.min(0.2, dt)) : 0;

    // Detect world reset / new planet load even while audio is still locked
    if (world.tick < this.lastTick) {
      this.resetWorldTracking();
    }

    const isNewTick = world.tick !== this.lastTick;
    this.lastTick = world.tick;

    // Keep feed & adaptation cursors synced even before AudioContext is unlocked
    // so unlocking mid-battle never dumps a backlog of stale static/chimes
    let jammedCommsTriggered = false;
    const feed = world.feed;
    if (feed.length > 0) {
      const latestId = feed[feed.length - 1].id;
      if (latestId < this.lastFeedId) {
        this.lastFeedId = 0;
      }
      if (latestId > this.lastFeedId) {
        for (let i = 0; i < feed.length; i++) {
          const msg = feed[i];
          if (msg.id > this.lastFeedId && msg.jammed) {
            jammedCommsTriggered = true;
          }
        }
        this.lastFeedId = latestId;
      }
    }

    let evolvedTriggered = false;
    if (!this.adaptationSynced) {
      for (let i = 0; i < DAMAGE_TYPE_COUNT; i++) {
        this.lastAdaptationRank[i] = world.adaptationRank[i];
      }
      this.adaptationSynced = true;
    } else {
      for (let i = 0; i < DAMAGE_TYPE_COUNT; i++) {
        const cur = world.adaptationRank[i];
        if (cur > this.lastAdaptationRank[i]) {
          evolvedTriggered = true;
        }
        this.lastAdaptationRank[i] = cur;
      }
    }

    const running = this.ctx !== null && this.ctx.state === 'running';
    if (!running || !this.ctx || !this.choir || !this.sfx) {
      // Keep projectile seen mask synced quietly while locked
      if (isNewTick) {
        const alive = world.projectiles.alive;
        for (let i = 0; i < MAX_PROJECTILES; i++) {
          this.seenProjectiles[i] = alive[i];
        }
      }
      return;
    }

    const now = this.ctx.currentTime;
    const sfx = this.sfx;
    const choir = this.choir;

    if (jammedCommsTriggered) {
      this.playHushStatic();
    }
    if (evolvedTriggered) {
      this.playEvolveChime();
    }

    // Drain and bucket world.events at most once per simulation tick
    if (isNewTick) {
      const buckets = this.eventBuckets;
      buckets.fill(0);

      const ev = world.events;
      const count = ev.count;
      let releaseUnitHint = 0;

      for (let i = 0; i < count; i++) {
        const kind = ev.kind[i];
        if (kind < EVENT_BUCKET_COUNT) {
          buckets[kind]++;
          if (kind === VisualEventKind.ReleasePulse) {
            const p = ev.param[i];
            if (p > releaseUnitHint) releaseUnitHint = p;
          }
        }
      }

      // Compute mass-death rate and combat intensity
      const splats = buckets[VisualEventKind.Splat];
      const instantDeathRate = splats * TICK_RATE;
      const deathAlpha = instantDeathRate > this.smoothedDeathRate ? 0.35 : 0.1;
      this.smoothedDeathRate += (instantDeathRate - this.smoothedDeathRate) * deathAlpha;

      const combatTotal =
        splats +
        buckets[VisualEventKind.HiveBite] +
        buckets[VisualEventKind.AcidSpit] +
        buckets[VisualEventKind.Tracer] +
        buckets[VisualEventKind.MuzzleFlash] +
        buckets[VisualEventKind.FlameCone] +
        buckets[VisualEventKind.GlassBeam] +
        buckets[VisualEventKind.MortarExplosion] +
        buckets[VisualEventKind.FlakBurst] +
        buckets[VisualEventKind.Eruption] +
        buckets[VisualEventKind.StructCollapse] * 4 +
        buckets[VisualEventKind.ScorchBlast] * 12;

      const targetCombat = combatTotal > 0 ? clamp01(Math.log10(1 + combatTotal) / 2.2) : 0;
      const combatAlpha = targetCombat > this.smoothedCombat ? 0.3 : 0.06;
      this.smoothedCombat += (targetCombat - this.smoothedCombat) * combatAlpha;

      const rapidEvents =
        buckets[VisualEventKind.HiveBite] +
        buckets[VisualEventKind.Tracer] +
        buckets[VisualEventKind.FlameCone] +
        buckets[VisualEventKind.AcidSpit] +
        buckets[VisualEventKind.SpawnSquirt];
      const targetOverflow =
        rapidEvents > 6 ? clamp01(Math.log10(rapidEvents - 5) / 1.9) : 0;
      const overflowAlpha = targetOverflow > this.smoothedOverflow ? 0.25 : 0.08;
      this.smoothedOverflow += (targetOverflow - this.smoothedOverflow) * overflowAlpha;

      // Trigger bucketed / rate-throttled SFX (never spawns 1,000 oscillators on mass events)
      const lastPlay = this.lastEventPlayAt;

      if (splats > 0) {
        const deathCd = this.smoothedDeathRate > 35 ? 0.085 : 0.045;
        if (now - lastPlay[VisualEventKind.Splat] >= deathCd) {
          lastPlay[VisualEventKind.Splat] = now;
          sfx.playDeathPop(this.smoothedDeathRate);
        }
      }

      const spawns = buckets[VisualEventKind.SpawnSquirt];
      if (spawns > 0 && now - lastPlay[VisualEventKind.SpawnSquirt] >= 0.09) {
        lastPlay[VisualEventKind.SpawnSquirt] = now;
        const intensity = Math.min(1.4, 0.55 + Math.log10(1 + spawns) * 0.45);
        sfx.playSpawnSquelch(intensity);
      }

      if (
        buckets[VisualEventKind.HiveBite] > 0 &&
        now - lastPlay[VisualEventKind.HiveBite] >= 0.065
      ) {
        lastPlay[VisualEventKind.HiveBite] = now;
        sfx.playBite();
      }

      if (
        buckets[VisualEventKind.AcidSpit] > 0 &&
        now - lastPlay[VisualEventKind.AcidSpit] >= 0.095
      ) {
        lastPlay[VisualEventKind.AcidSpit] = now;
        sfx.playAcidSpit();
      }

      if (
        (buckets[VisualEventKind.Tracer] > 0 || buckets[VisualEventKind.MuzzleFlash] > 0) &&
        now - lastPlay[VisualEventKind.Tracer] >= 0.055
      ) {
        lastPlay[VisualEventKind.Tracer] = now;
        sfx.playTurretRattle();
      }

      if (
        buckets[VisualEventKind.FlameCone] > 0 &&
        now - lastPlay[VisualEventKind.FlameCone] >= 0.13
      ) {
        lastPlay[VisualEventKind.FlameCone] = now;
        sfx.playFlameWhoosh();
      }

      if (
        buckets[VisualEventKind.GlassBeam] > 0 &&
        now - lastPlay[VisualEventKind.GlassBeam] >= 0.11
      ) {
        lastPlay[VisualEventKind.GlassBeam] = now;
        sfx.playGlasslance();
      }

      if (
        buckets[VisualEventKind.MortarExplosion] > 0 &&
        now - lastPlay[VisualEventKind.MortarExplosion] >= 0.095
      ) {
        lastPlay[VisualEventKind.MortarExplosion] = now;
        sfx.playMortarImpact();
      }

      if (
        buckets[VisualEventKind.FlakBurst] > 0 &&
        now - lastPlay[VisualEventKind.FlakBurst] >= 0.085
      ) {
        lastPlay[VisualEventKind.FlakBurst] = now;
        sfx.playFlakBurst();
      }

      if (
        buckets[VisualEventKind.Eruption] > 0 &&
        now - lastPlay[VisualEventKind.Eruption] >= 0.12
      ) {
        lastPlay[VisualEventKind.Eruption] = now;
        sfx.playEruption();
      }

      if (
        buckets[VisualEventKind.StructCollapse] > 0 &&
        now - lastPlay[VisualEventKind.StructCollapse] >= 0.16
      ) {
        lastPlay[VisualEventKind.StructCollapse] = now;
        sfx.playStructCollapse();
      }

      if (
        buckets[VisualEventKind.ScorchBlast] > 0 &&
        now - lastPlay[VisualEventKind.ScorchBlast] >= 0.25
      ) {
        lastPlay[VisualEventKind.ScorchBlast] = now;
        sfx.playScorchBoom(this.onScorchDuck);
      }

      if (buckets[VisualEventKind.ReleasePulse] > 0) {
        const unitCount =
          releaseUnitHint > 1 ? releaseUnitHint : Math.max(10, world.hive.activeCount);
        this.playReleaseSwell(unitCount);
      }

      if (
        buckets[VisualEventKind.CantorPulse] > 0 &&
        now - lastPlay[VisualEventKind.CantorPulse] >= 0.35
      ) {
        lastPlay[VisualEventKind.CantorPulse] = now;
        choir.triggerCantorPulse();
      }

      if (
        buckets[VisualEventKind.SeedImpact] > 0 &&
        now - lastPlay[VisualEventKind.SeedImpact] >= 0.25
      ) {
        lastPlay[VisualEventKind.SeedImpact] = now;
        sfx.playEruption();
        choir.triggerReleaseSwell(300);
      }

      if (
        buckets[VisualEventKind.ShieldHit] > 0 &&
        now - lastPlay[VisualEventKind.ShieldHit] >= 0.095
      ) {
        lastPlay[VisualEventKind.ShieldHit] = now;
        sfx.playShieldHit();
      }

      // Track newly spawned Mortar shells for hollow mortar tube launch SFX
      const projAlive = world.projectiles.alive;
      const projKind = world.projectiles.kind;
      const seen = this.seenProjectiles;
      let mortarLaunched = false;
      for (let i = 0; i < MAX_PROJECTILES; i++) {
        const isAlive = projAlive[i];
        if (isAlive === 1 && seen[i] === 0) {
          seen[i] = 1;
          if (projKind[i] === ProjectileKind.MortarShell) {
            mortarLaunched = true;
          }
        } else if (isAlive === 0 && seen[i] === 1) {
          seen[i] = 0;
        }
      }
      if (mortarLaunched && now - this.lastMortarFireAt >= 0.11) {
        this.lastMortarFireAt = now;
        sfx.playMortarFire();
      }
    } else if (safeDt > 0) {
      // Smoothly decay transient rates on non-sim frames (or when paused)
      const decay = Math.exp(-safeDt * 1.4);
      this.smoothedDeathRate *= decay;
      this.smoothedCombat *= Math.exp(-safeDt * 0.6);
      this.smoothedOverflow *= decay;
    }

    // Update continuous living Hive Choir & organic rain/din texture beds
    choir.update(world.hive.activeCount, world.alarm, world.phase, this.smoothedCombat, safeDt);
    sfx.updateTextureBeds(this.smoothedDeathRate, this.smoothedOverflow, safeDt);
  }

  /**
   * Triggers the 1.5s harmonic filter+gain release crescendo + deep sub-bass thump.
   */
  playReleaseSwell(count: number): void {
    if (this.destroyed || !this.ctx || !this.choir || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (now - this.lastReleaseAt < 0.15) return;
    this.lastReleaseAt = now;
    this.choir.triggerReleaseSwell(count);
  }

  /**
   * Plays a subtle wet chitin UI click (also attempts safe lazy unlock on user click).
   */
  playUiClick(pitch = 1): void {
    if (this.destroyed) return;
    if (!this.ctx || this.ctx.state === 'suspended') {
      this.unlock();
    }
    this.sfx?.playUiClick(pitch);
  }

  /**
   * Plays the eerie bioluminescent chord for Adaptation / Gene evolution.
   */
  playEvolveChime(): void {
    if (this.destroyed || !this.ctx || !this.sfx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (now - this.lastEvolveAt < 0.3) return;
    this.lastEvolveAt = now;
    this.sfx.playEvolveChime();
  }

  /**
   * Plays short clipped AM radio static for Hush-jammed Compact comms.
   */
  playHushStatic(): void {
    if (this.destroyed || !this.ctx || !this.sfx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (now - this.lastHushAt < 0.2) return;
    this.lastHushAt = now;
    this.sfx.playHushStatic();
  }

  /**
   * Smoothly fades the Hive Choir and battlefield texture beds down when returning to menus.
   */
  stopWorldAudio(): void {
    if (this.destroyed) return;
    this.choir?.fadeOut(0.55);
    this.sfx?.silenceTextureBeds(0.35);
    this.resetWorldTracking();
  }

  /**
   * Permanently disposes all Web Audio nodes and closes the AudioContext safely.
   */
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;

    try {
      this.choir?.destroy();
    } catch {
      // ignore
    }
    try {
      this.sfx?.destroy();
    } catch {
      // ignore
    }

    const nodes: (AudioNode | null)[] = [
      this.droneGain,
      this.sfxGain,
      this.duckGain,
      this.compressor,
      this.masterGain,
    ];
    for (let i = 0; i < nodes.length; i++) {
      try {
        nodes[i]?.disconnect();
      } catch {
        // ignore
      }
    }

    const ctx = this.ctx;
    this.choir = null;
    this.sfx = null;
    this.droneGain = null;
    this.sfxGain = null;
    this.duckGain = null;
    this.compressor = null;
    this.masterGain = null;
    this.ctx = null;

    if (ctx && ctx.state !== 'closed') {
      try {
        const res = ctx.close();
        if (res && typeof res.catch === 'function') {
          res.catch(() => {
            // ignore close rejection
          });
        }
      } catch {
        // ignore
      }
    }
  }
}
