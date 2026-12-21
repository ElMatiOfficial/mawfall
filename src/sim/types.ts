import type {
  DamageKind,
  DefStructType,
  DefUnitType,
  HiveStructType,
  StrainType,
  VisualEventType,
} from './constants.ts';

export type PlanetId = 'tutorial' | 'oriel' | 'rimeholt' | 'vitrine';

export type Language = 'en' | 'es';

export type FeedCategory = 'hive' | 'comms' | 'alert' | 'hint';

export interface FeedMessage {
  id: number;
  tick: number;
  category: FeedCategory;
  speaker?: string;
  text: string;
  jammed?: boolean;
  i18nKey?: string;
  i18nVars?: Record<string, string | number>;
}

export interface StrainDef {
  id: StrainType;
  key: string;
  name: string;
  role: string;
  cost: number;
  batch: number;
  interval: number; // seconds
  will: number;
  hp: number;
  armor: number;
  damage: number;
  cooldown: number; // seconds
  range: number; // px (<= 20 = melee)
  speed: number; // px/s
  burrowedSpeed?: number;
  radius: number; // collision px
  flying?: boolean;
  abilityName: string;
  abilityDesc: string;
  structureDamageMult?: number;
  corrodeAmount?: number;
  corrodeDuration?: number;
  frenzyRadius?: number;
  frenzyDuration?: number;
  shellwallRadius?: number;
  shellwallReduction?: number;
  diveMult?: number;
  eruptionDamage?: number;
  eruptionRadius?: number;
  dirgeRadius?: number;
  dirgeSlow?: number;
  hushRadiusTiles?: number;
  willBonus?: number;
  bloomTrailTiles?: number;
}

export interface HiveStructureDef {
  id: HiveStructType;
  key: string;
  name: string;
  cost: number;
  hp: number;
  armor: number;
  footprint: number; // tiles (square N x N)
  bloomRadius: number; // tiles
  hushRadius: number; // tiles
  gutRadius: number; // tiles
  willBonus: number;
  hotkey?: string;
  description: string;
  upgradeName?: string;
  upgradeCost?: number;
  upgradeDesc?: string;
}

export interface DefUnitDef {
  id: DefUnitType;
  key: string;
  name: string;
  hp: number;
  armor: number;
  damage: number;
  damageType: DamageKind;
  cooldown: number;
  range: number;
  speed: number;
  radius: number;
  biomass: number;
  coneAngleRad?: number;
  isFauna?: boolean;
  threat: string;
}

export interface DefStructureDef {
  id: DefStructType;
  key: string;
  name: string;
  hp: number;
  armor: number;
  footprint: number; // tiles
  damage: number;
  damageType: DamageKind;
  cooldown: number;
  range: number;
  minRange?: number;
  splashRadius?: number;
  airOnly?: boolean;
  beamLength?: number;
  shieldRadius?: number;
  shieldReduction?: number;
  biomass: number;
  threat: string;
}

export interface AdaptationDef {
  damageType: DamageKind;
  key: string;
  name: string;
  sourceLabel: string;
  icon: string;
  rankDescs: [string, string, string];
  unlockHiveLine: string;
  unlockCommsLine?: string;
}

export interface ArchiveUpgradeDef {
  id: string;
  name: string;
  desc: string;
  maxRank: number;
  costs: number[];
  perRankValue: number;
}

export interface GeneDef {
  id: string;
  planetId: PlanetId;
  name: string;
  desc: string;
}

export interface LandingZoneDef {
  id: string;
  name: string;
  nx: number; // normalized 0..1
  ny: number;
  richness: 'Rich' | 'Medium' | 'Scarce';
  danger: 'Safe' | 'Moderate' | 'Hot';
  intel: string;
}

export interface PlanetStructurePlacement {
  type: DefStructType;
  nx: number;
  ny: number;
  label?: string;
  wallToNx?: number;
  wallToNy?: number;
  gateAtT?: number[];
}

export interface PlanetSquadPlacement {
  type: DefUnitType;
  nx: number;
  ny: number;
  count: number;
  patrolNx?: number;
  patrolNy?: number;
}

export interface PlanetDef {
  id: PlanetId;
  name: string;
  subtitle: string;
  biome: string;
  ruleSummary: string;
  parSeconds: number;
  geneId: string;
  unlocksText: string;
  commander: string;
  briefingComms: string;
  briefingHive: string;
  coldPlanet?: boolean;
  glassPlanet?: boolean;
  isTutorial?: boolean;
  skyHex: string;
  landingZones: LandingZoneDef[];
  structures: PlanetStructurePlacement[];
  squads: PlanetSquadPlacement[];
  strongholdNames: string[];
}

export interface CampaignBonuses {
  absorptionMult: number; // Deep Roots + Verdant Gut
  spawnIntervalMult: number; // Quickening
  willCapMult: number; // Wider Will
  extraStartBiomass: number; // Seed Reserve
  hiveHpMult: number; // Hardened Broods
  bloomSpreadMult: number; // Swift Bloom
  reclamationRate: number; // base 0.30 + Reclamation
  maxCantors: number; // 1 + Second Voice
  hasFrostmarrow: boolean;
  hasGlassGut: boolean;
  unlockedStrains: StrainType[];
}

export interface VisualEvent {
  kind: VisualEventType;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  param: number;
  color: number;
}

export interface IncomeBreakdown {
  absorptionPerSec: number;
  orbitPerSec: number;
  killsRecentPerSec: number;
  reclamationRecentPerSec: number;
  totalPerSec: number;
  spendRatePerSec: number;
}

export interface TelemetrySnapshot {
  tick: number;
  simTimeSec: number;
  hiveCount: number;
  defUnitCount: number;
  defStructCount: number;
  hiveStructCount: number;
  willUsed: number;
  willCap: number;
  biomass: number;
  alarm: number;
  flowCacheHits: number;
  flowCacheMisses: number;
  lastSimMs: number;
  peakSwarm: number;
}

export interface TallyReport {
  planetId: PlanetId;
  victory: boolean;
  timeSec: number;
  parSec: number;
  peakSwarm: number;
  totalSpawned: number;
  totalLost: number;
  defendersConsumed: number;
  biomassHarvested: number;
  biomassPreservedRatio: number;
  adaptationsEvolved: number;
  starsEarned: number; // 1..3
  starBreakdown: {
    conquered: boolean;
    underPar: boolean;
    preserved90: boolean;
  };
  essenceHarvest: number;
  essenceStars: number;
  essenceTotal: number;
  swarmTimeline: number[]; // sampled every 15s
}
