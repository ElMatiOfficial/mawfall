import { setLanguage as setI18nLanguage } from '../data/i18n';
import type { CampaignBonuses, Language, PlanetId, TallyReport } from '../sim/types';
import {
  applyTallyToSave,
  buyArchiveUpgrade,
  getBonusesFromSave,
  loadSave,
  persistSave,
  resetSave,
  type GameSettings,
  type SaveData,
} from './save';

export type ScreenState =
  | 'title'
  | 'galaxy'
  | 'briefing'
  | 'landing'
  | 'play'
  | 'silence'
  | 'tally'
  | 'defeat'
  | 'archive';

export type SimSpeed = 1 | 2 | 3 | 10;

export interface LaunchOptions {
  debug: boolean;
  seed: number | null;
  planet: PlanetId | null;
  autoplay: boolean;
  stress: boolean;
}

export type SessionListener = (session: GameSession) => void;

const NORMAL_SPEEDS: readonly SimSpeed[] = [1, 2, 3] as const;
const DEBUG_SPEEDS: readonly SimSpeed[] = [1, 2, 3, 10] as const;

function parseBoolParam(raw: string | null): boolean {
  if (raw === null) return false;
  const v = raw.trim().toLowerCase();
  return v === '1' || v === 'true' || v === 'yes' || v === '';
}

function parsePlanetParam(raw: string | null): PlanetId | null {
  if (!raw) return null;
  const v = raw.trim().toLowerCase();
  if (v === 'tutorial' || v === 'oriel' || v === 'rimeholt' || v === 'vitrine') {
    return v;
  }
  return null;
}

function parseSeedParam(raw: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isFinite(parsed) || Number.isNaN(parsed)) return null;
  return parsed >>> 0;
}

/**
 * Parses URL query parameters (?debug=1, ?seed=, ?planet=, ?autoplay=1, ?stress=1).
 */
export function parseLaunchOptions(search: string): LaunchOptions {
  const params = new URLSearchParams(search);
  return {
    debug: parseBoolParam(params.get('debug')),
    seed: parseSeedParam(params.get('seed')),
    planet: parsePlanetParam(params.get('planet')),
    autoplay: parseBoolParam(params.get('autoplay')),
    stress: parseBoolParam(params.get('stress')),
  };
}

function normalizeSpeed(value: number, allowDebugSpeed: boolean): SimSpeed {
  const table = allowDebugSpeed ? DEBUG_SPEEDS : NORMAL_SPEEDS;
  if (value === 1 || value === 2 || value === 3) return value;
  if (value === 10 && allowDebugSpeed) return 10;
  let closest: SimSpeed = table[0];
  let bestDiff = Math.abs(value - closest);
  for (let i = 1; i < table.length; i++) {
    const candidate = table[i];
    const diff = Math.abs(value - candidate);
    if (diff < bestDiff) {
      bestDiff = diff;
      closest = candidate;
    }
  }
  return closest;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export class GameSession {
  screen: ScreenState = 'title';
  paused = false;
  settingsOpen = false;
  speed: SimSpeed = 1;
  debugEnabled = false;
  autoplayEnabled = false;
  seed = 1337;
  activePlanetId: PlanetId = 'oriel';
  selectedLandingZoneIdx = 0;
  save: SaveData;
  lastTally: TallyReport | null = null;
  readonly listeners = new Set<SessionListener>();

  constructor(options?: Partial<LaunchOptions>, initialSave?: SaveData) {
    this.save = initialSave ?? loadSave();
    setI18nLanguage(this.save.settings.language);
    if (options) {
      if (options.debug !== undefined) this.debugEnabled = options.debug;
      if (options.autoplay !== undefined) this.autoplayEnabled = options.autoplay;
      if (options.seed !== undefined && options.seed !== null) {
        this.seed = options.seed >>> 0;
      }
      if (options.planet !== undefined && options.planet !== null) {
        this.activePlanetId = options.planet;
      }
    }
  }

  private notify(): void {
    for (const fn of this.listeners) {
      fn(this);
    }
  }

  subscribe(fn: SessionListener): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  goTitle(): void {
    this.screen = 'title';
    this.paused = false;
    this.notify();
  }

  goGalaxy(): void {
    this.screen = 'galaxy';
    this.paused = false;
    this.notify();
  }

  openBriefing(planetId: PlanetId): void {
    this.activePlanetId = planetId;
    this.screen = 'briefing';
    this.paused = false;
    this.notify();
  }

  startPlanet(planetId: PlanetId, seed?: number): void {
    this.activePlanetId = planetId;
    if (seed !== undefined) {
      this.seed = seed >>> 0;
    }
    this.selectedLandingZoneIdx = 0;
    this.lastTally = null;
    this.paused = false;
    this.save.hasStarted = true;
    this.save.lastPlanetId = planetId;
    persistSave(this.save);
    this.screen = 'landing';
    this.notify();
  }

  chooseLandingZone(zoneIdx: number): void {
    this.selectedLandingZoneIdx = zoneIdx;
    this.paused = false;
    this.screen = 'play';
    this.notify();
  }

  enterSilence(): void {
    this.screen = 'silence';
    this.paused = false;
    this.notify();
  }

  enterDefeat(tally?: TallyReport): void {
    if (tally) {
      this.lastTally = tally;
      this.save = applyTallyToSave(this.save, tally);
    }
    this.paused = false;
    this.screen = 'defeat';
    this.notify();
  }

  finishSilence(tally: TallyReport): void {
    this.lastTally = tally;
    this.save = applyTallyToSave(this.save, tally);
    this.paused = false;
    this.screen = tally.victory ? 'tally' : 'defeat';
    this.notify();
  }

  goArchive(): void {
    this.screen = 'archive';
    this.paused = false;
    this.notify();
  }

  retryPlanet(): void {
    this.startPlanet(this.activePlanetId, this.seed);
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    this.notify();
  }

  togglePaused(): void {
    this.setPaused(!this.paused);
  }

  setSettingsOpen(open: boolean): void {
    if (this.settingsOpen === open) return;
    this.settingsOpen = open;
    this.notify();
  }

  setSpeed(speed: number): void {
    // Allow explicit 10x directly via setSpeed (e.g. debug HUD or scripted tests)
    const allowTen = this.debugEnabled || speed === 10;
    const next = normalizeSpeed(speed, allowTen);
    if (this.speed === next) return;
    this.speed = next;
    this.notify();
  }

  cycleSpeed(delta: number): void {
    const table = this.debugEnabled ? DEBUG_SPEEDS : NORMAL_SPEEDS;
    let idx = table.indexOf(this.speed);
    if (idx === -1) idx = 0;
    const step = delta >= 0 ? 1 : -1;
    const nextIdx = Math.max(0, Math.min(table.length - 1, idx + step));
    const next = table[nextIdx];
    if (next === this.speed) return;
    this.speed = next;
    this.notify();
  }

  updateSettings(partial: Partial<GameSettings>): void {
    const cur = this.save.settings;
    const next: GameSettings = {
      masterVolume:
        partial.masterVolume !== undefined
          ? clamp(partial.masterVolume, 0, 1)
          : cur.masterVolume,
      sfxVolume:
        partial.sfxVolume !== undefined ? clamp(partial.sfxVolume, 0, 1) : cur.sfxVolume,
      droneVolume:
        partial.droneVolume !== undefined ? clamp(partial.droneVolume, 0, 1) : cur.droneVolume,
      muted: partial.muted !== undefined ? partial.muted : cur.muted,
      uiScale:
        partial.uiScale !== undefined ? Math.round(clamp(partial.uiScale, 75, 150)) : cur.uiScale,
      reduceMotion:
        partial.reduceMotion !== undefined ? partial.reduceMotion : cur.reduceMotion,
      hintsEnabled:
        partial.hintsEnabled !== undefined ? partial.hintsEnabled : cur.hintsEnabled,
      language:
        partial.language === 'es' || partial.language === 'en' ? partial.language : cur.language,
    };
    this.save.settings = next;
    setI18nLanguage(next.language);
    persistSave(this.save);
    this.notify();
  }

  setLanguage(lang: Language): void {
    const normalized: Language = lang === 'es' ? 'es' : 'en';
    this.save.settings = {
      ...this.save.settings,
      language: normalized,
    };
    setI18nLanguage(normalized);
    persistSave(this.save);
    this.notify();
  }

  buyUpgrade(upgradeId: string): boolean {
    const ok = buyArchiveUpgrade(this.save, upgradeId);
    if (ok) {
      this.notify();
    }
    return ok;
  }

  resetProgress(): void {
    const prevLang = this.save.settings.language;
    this.save = resetSave();
    this.save.settings.language = prevLang;
    setI18nLanguage(this.save.settings.language);
    persistSave(this.save);
    this.lastTally = null;
    this.paused = false;
    this.screen = 'title';
    this.notify();
  }

  getCampaignBonuses(): CampaignBonuses {
    return getBonusesFromSave(this.save);
  }
}
