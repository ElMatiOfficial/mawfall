import { ARCHIVE_UPGRADE_MAP, computeCampaignBonuses } from '../data/genes';
import type { CampaignBonuses, Language, PlanetId, TallyReport } from '../sim/types';

export const SAVE_KEY = 'mawfall_save_v1';
export const SAVE_VERSION = 1;

const ACT1_PLANETS: readonly PlanetId[] = ['oriel', 'rimeholt', 'vitrine'] as const;
const ALL_PLANETS: readonly PlanetId[] = ['tutorial', 'oriel', 'rimeholt', 'vitrine'] as const;

export interface GameSettings {
  masterVolume: number;
  sfxVolume: number;
  droneVolume: number;
  muted: boolean;
  uiScale: number;
  reduceMotion: boolean;
  hintsEnabled: boolean;
  language: Language;
}

export interface SaveData {
  version: number;
  conqueredPlanets: PlanetId[];
  bestStars: Partial<Record<PlanetId, number>>;
  essence: number;
  archiveRanks: Record<string, number>;
  settings: GameSettings;
  lastPlanetId?: PlanetId;
  hasStarted: boolean;
  tutorialCompleted: boolean;
}

export const DEFAULT_SETTINGS: Readonly<GameSettings> = {
  masterVolume: 0.75,
  sfxVolume: 0.8,
  droneVolume: 0.7,
  muted: false,
  uiScale: 100,
  reduceMotion: false,
  hintsEnabled: true,
  language: 'en',
};

function isPlanetId(value: unknown): value is PlanetId {
  return value === 'tutorial' || value === 'oriel' || value === 'rimeholt' || value === 'vitrine';
}

function isAct1Planet(value: unknown): value is PlanetId {
  return value === 'oriel' || value === 'rimeholt' || value === 'vitrine';
}

function isLanguage(value: unknown): value is Language {
  return value === 'en' || value === 'es';
}

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function sanitizeSettings(raw: unknown): GameSettings {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    masterVolume: clampNumber(obj.masterVolume, DEFAULT_SETTINGS.masterVolume, 0, 1),
    sfxVolume: clampNumber(obj.sfxVolume, DEFAULT_SETTINGS.sfxVolume, 0, 1),
    droneVolume: clampNumber(obj.droneVolume, DEFAULT_SETTINGS.droneVolume, 0, 1),
    muted: typeof obj.muted === 'boolean' ? obj.muted : DEFAULT_SETTINGS.muted,
    uiScale: Math.round(clampNumber(obj.uiScale, DEFAULT_SETTINGS.uiScale, 75, 150)),
    reduceMotion:
      typeof obj.reduceMotion === 'boolean' ? obj.reduceMotion : DEFAULT_SETTINGS.reduceMotion,
    hintsEnabled:
      typeof obj.hintsEnabled === 'boolean' ? obj.hintsEnabled : DEFAULT_SETTINGS.hintsEnabled,
    language: isLanguage(obj.language) ? obj.language : DEFAULT_SETTINGS.language,
  };
}

export function createDefaultSave(): SaveData {
  return {
    version: SAVE_VERSION,
    conqueredPlanets: [],
    bestStars: {},
    essence: 0,
    archiveRanks: {},
    settings: { ...DEFAULT_SETTINGS },
    hasStarted: false,
    tutorialCompleted: false,
  };
}

function getStorage(): Storage | null {
  try {
    if (typeof globalThis === 'undefined') return null;
    const storage = (globalThis as { localStorage?: Storage }).localStorage;
    if (!storage || typeof storage.getItem !== 'function') return null;
    return storage;
  } catch {
    return null;
  }
}

function sanitizeSave(raw: unknown): SaveData {
  if (!raw || typeof raw !== 'object') {
    return createDefaultSave();
  }
  const obj = raw as Record<string, unknown>;

  const conqueredSet = new Set<PlanetId>();
  let legacyTutorialConquered = false;
  if (Array.isArray(obj.conqueredPlanets)) {
    for (const item of obj.conqueredPlanets) {
      if (item === 'tutorial') {
        legacyTutorialConquered = true;
      } else if (isAct1Planet(item)) {
        conqueredSet.add(item);
      }
    }
  }

  const bestStars: Partial<Record<PlanetId, number>> = {};
  if (obj.bestStars && typeof obj.bestStars === 'object') {
    const rawStars = obj.bestStars as Record<string, unknown>;
    for (const pid of ALL_PLANETS) {
      const val = rawStars[pid];
      if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
        bestStars[pid] = Math.min(3, Math.max(1, Math.floor(val)));
      }
    }
  }

  const archiveRanks: Record<string, number> = {};
  if (obj.archiveRanks && typeof obj.archiveRanks === 'object') {
    const rawRanks = obj.archiveRanks as Record<string, unknown>;
    for (const [id, def] of Object.entries(ARCHIVE_UPGRADE_MAP)) {
      const val = rawRanks[id];
      if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
        const clamped = Math.min(def.maxRank, Math.floor(val));
        if (clamped > 0) {
          archiveRanks[id] = clamped;
        }
      }
    }
  }

  const essence =
    typeof obj.essence === 'number' && Number.isFinite(obj.essence) && obj.essence > 0
      ? Math.floor(obj.essence)
      : 0;

  const tutorialCompleted =
    typeof obj.tutorialCompleted === 'boolean'
      ? obj.tutorialCompleted
      : legacyTutorialConquered || (bestStars.tutorial ?? 0) > 0;

  const save: SaveData = {
    version: SAVE_VERSION,
    conqueredPlanets: Array.from(conqueredSet),
    bestStars,
    essence,
    archiveRanks,
    settings: sanitizeSettings(obj.settings),
    hasStarted:
      typeof obj.hasStarted === 'boolean' ? obj.hasStarted : conqueredSet.size > 0 || tutorialCompleted,
    tutorialCompleted,
  };

  if (isPlanetId(obj.lastPlanetId)) {
    save.lastPlanetId = obj.lastPlanetId;
  }

  return save;
}

export function loadSave(): SaveData {
  const storage = getStorage();
  if (!storage) {
    return createDefaultSave();
  }
  try {
    const rawText = storage.getItem(SAVE_KEY);
    if (!rawText) {
      return createDefaultSave();
    }
    const parsed: unknown = JSON.parse(rawText);
    return sanitizeSave(parsed);
  } catch {
    return createDefaultSave();
  }
}

export function persistSave(save: SaveData): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // Ignore storage quota or privacy-mode errors gracefully
  }
}

export function resetSave(): SaveData {
  const storage = getStorage();
  if (storage) {
    try {
      storage.removeItem(SAVE_KEY);
    } catch {
      // Ignore storage errors gracefully
    }
  }
  return createDefaultSave();
}

const BASE_GESTATION_BY_COUNT = [0, 33, 67, 100] as const;

/**
 * Returns Act I gestation progress percentage (0..100):
 * 0% at start, 33% after 1 planet, 67% after 2, 100% after all 3 Act I planets,
 * plus a small bonus from extra stars earned (capped at 100%).
 */
export function getGestationPercent(save: SaveData): number {
  let conqueredCount = 0;
  let extraStars = 0;

  for (const pid of ACT1_PLANETS) {
    if (save.conqueredPlanets.includes(pid)) {
      conqueredCount++;
      const stars = save.bestStars[pid] ?? 0;
      if (stars > 1) {
        extraStars += Math.min(3, Math.floor(stars)) - 1;
      }
    }
  }

  if (conqueredCount <= 0) return 0;
  if (conqueredCount >= ACT1_PLANETS.length) return 100;

  const base = BASE_GESTATION_BY_COUNT[conqueredCount];
  return Math.min(99, base + extraStars * 2);
}

export function isPlanetUnlocked(save: SaveData, planetId: PlanetId): boolean {
  switch (planetId) {
    case 'tutorial':
      return true;
    case 'oriel':
      return true;
    case 'rimeholt':
      return save.conqueredPlanets.includes('oriel');
    case 'vitrine':
      return save.conqueredPlanets.includes('rimeholt');
  }
}

export function applyTallyToSave(save: SaveData, tally: TallyReport): SaveData {
  save.hasStarted = true;
  save.lastPlanetId = tally.planetId;

  if (tally.victory) {
    if (tally.planetId === 'tutorial') {
      save.tutorialCompleted = true;
    } else if (!save.conqueredPlanets.includes(tally.planetId)) {
      save.conqueredPlanets.push(tally.planetId);
    }
    const prevStars = save.bestStars[tally.planetId] ?? 0;
    const earned = Math.min(3, Math.max(1, Math.floor(tally.starsEarned)));
    if (earned > prevStars) {
      save.bestStars[tally.planetId] = earned;
    }
  }

  const gainedEssence = Math.max(0, Math.floor(tally.essenceTotal));
  save.essence += gainedEssence;

  persistSave(save);
  return save;
}

export function getNextUpgradeCost(save: SaveData, upgradeId: string): number | null {
  const def = ARCHIVE_UPGRADE_MAP[upgradeId];
  if (!def) return null;
  const rank = Math.max(0, Math.floor(save.archiveRanks[upgradeId] ?? 0));
  if (rank >= def.maxRank) return null;
  return def.costs[rank] ?? null;
}

export function buyArchiveUpgrade(save: SaveData, upgradeId: string): boolean {
  const def = ARCHIVE_UPGRADE_MAP[upgradeId];
  if (!def) return false;

  const currentRank = Math.max(0, Math.floor(save.archiveRanks[upgradeId] ?? 0));
  if (currentRank >= def.maxRank) return false;

  const cost = def.costs[currentRank];
  if (cost === undefined || save.essence < cost) return false;

  save.essence -= cost;
  save.archiveRanks[upgradeId] = currentRank + 1;
  persistSave(save);
  return true;
}

export function getBonusesFromSave(save: SaveData): CampaignBonuses {
  return computeCampaignBonuses(save.archiveRanks, save.conqueredPlanets);
}
