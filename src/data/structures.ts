import {
  FLOW_IMPASSABLE,
  HiveStructId,
  TerrainId,
  type HiveStructType,
  type TerrainType,
} from '../sim/constants';
import type { HiveStructureDef } from '../sim/types';

export const HIVE_STRUCTURES: Record<HiveStructType, HiveStructureDef> = {
  [HiveStructId.Broodheart]: {
    id: HiveStructId.Broodheart,
    key: 'broodheart',
    name: 'Broodheart',
    cost: 0,
    hp: 3000,
    armor: 6,
    footprint: 4,
    bloomRadius: 10,
    hushRadius: 0,
    gutRadius: 0,
    willBonus: 1500,
    description:
      'Living core of the landing. Radiates Bloom (r10), adds +1,500 Will, feeds 2 B/s from orbit, and births the Cantor. If it falls, this Will goes quiet.',
  },
  [HiveStructId.BirthingPit]: {
    id: HiveStructId.BirthingPit,
    key: 'birthing_pit',
    name: 'Birthing Pit',
    cost: 60,
    hp: 400,
    armor: 2,
    footprint: 2,
    bloomRadius: 0,
    hushRadius: 0,
    gutRadius: 0,
    willBonus: 0,
    hotkey: '1',
    description: 'Spawns the assigned strain on loop. Switch strain any time (progress resets).',
    upgradeName: 'Dilated Pits',
    upgradeCost: 450,
    upgradeDesc: 'All Birthing Pits (existing & future) gain +50% spawn batch size.',
  },
  [HiveStructId.GutPool]: {
    id: HiveStructId.GutPool,
    key: 'gut_pool',
    name: 'Gut Pool',
    cost: 80,
    hp: 350,
    armor: 1,
    footprint: 2,
    bloomRadius: 0,
    hushRadius: 0,
    gutRadius: 7,
    willBonus: 0,
    hotkey: '2',
    description: 'Accelerates Bloom flora absorption by +50% within 7 tiles (up to 3 stacks).',
    upgradeName: 'Deep Guts',
    upgradeCost: 500,
    upgradeDesc: 'All Gut Pools (existing & future) raise absorption bonus from +50% to +100%.',
  },
  [HiveStructId.ChoirSpire]: {
    id: HiveStructId.ChoirSpire,
    key: 'choir_spire',
    name: 'Choir Spire',
    cost: 120,
    hp: 600,
    armor: 3,
    footprint: 1,
    bloomRadius: 8,
    hushRadius: 12,
    gutRadius: 0,
    willBonus: 1000,
    hotkey: '3',
    description: 'Extends Bloom (r8), jams Uplinks with Hush (r12), and grants +1,000 Will.',
    upgradeName: 'Resonant Spires',
    upgradeCost: 600,
    upgradeDesc: 'All Choir Spires (existing & future) expand Hush to r18 and Bloom to r10.',
  },
  [HiveStructId.Breach]: {
    id: HiveStructId.Breach,
    key: 'breach',
    name: 'Breach',
    cost: 0,
    hp: 300,
    armor: 2,
    footprint: 2,
    bloomRadius: 5,
    hushRadius: 0,
    gutRadius: 0,
    willBonus: 0,
    description: 'Tunnel mouth torn open by a Delver. Radiates Bloom (r5) behind enemy lines.',
  },
};

export const BUILDABLE_STRUCTURES: HiveStructureDef[] = [
  HIVE_STRUCTURES[HiveStructId.BirthingPit],
  HIVE_STRUCTURES[HiveStructId.GutPool],
  HIVE_STRUCTURES[HiveStructId.ChoirSpire],
];

export interface EconomyConfig {
  startingBiomass: number;
  orbitFeedPerSec: number;
  baseAbsorptionPerSec: number;
  gutPoolBonus: number;
  deepGutBonus: number;
  gutMaxStacks: number;
  dilatedPitBatchMult: number;
  resonantSpireHushRadius: number;
  resonantSpireBloomRadius: number;
  bloomSpreadIntervalSec: number;
  bloomSpreadBaseProb: number;
  bloomRecedeProb: number;
  bloomSpeedBonus: number;
  bloomRegenPerSec: number;
  reclamationBase: number;
  killOffBloomMult: number;
  scorchAshDurationSec: number;
  alarmDetectRange: number;
  alarmPerUplinkPerSec: number;
  alarmPerStructDestroyed: number;
  alarmDecayPerSec: number;
  highAlertThreshold: number;
  reinforcementsThreshold: number;
  silosArmThreshold: number;
  scorchThreshold: number;
  sortieAlarmThresholds: readonly number[];
  highAlertFireRateMult: number;
  dropshipIntervalSec: number;
  siloFireIntervalSec: number;
  siloBlastDamage: number;
  siloBlastRadius: number;
  strongholdInitialSquads: number;
  strongholdGarrisonIntervalSec: number;
  strongholdMaxSquads: number;
  coldSlowMultiplier: number;
  coldInsightUnitSeconds: number;
  siliconFloraPenalty: number;
  ashHideBloomBurnMult: number;
  mirrorScalesReflectRatio: number;
  swarmChargeDistancePx: number;
  engageRangePx: number;
  homeGuardRangePx: number;
  retargetStructRangePx: number;
  murmurPriorityRangePx: number;
  defaultMusterOffsetTiles: number;
  seedFallDurationSec: number;
  essencePerBiomass: number;
  essencePerNewStar: number;
  preserveStarRatio: number;
  terrainSpreadMult: Record<TerrainType, number>;
  terrainFlora: Record<TerrainType, number>;
  terrainMoveCost: Record<TerrainType, number>;
}

export const ECONOMY_CONFIG: EconomyConfig = {
  startingBiomass: 200,
  orbitFeedPerSec: 2,
  baseAbsorptionPerSec: 0.05,
  gutPoolBonus: 0.5,
  deepGutBonus: 1.0,
  gutMaxStacks: 3,
  dilatedPitBatchMult: 1.5,
  resonantSpireHushRadius: 18,
  resonantSpireBloomRadius: 10,
  bloomSpreadIntervalSec: 0.5,
  bloomSpreadBaseProb: 0.15,
  bloomRecedeProb: 0.05,
  bloomSpeedBonus: 0.20,
  bloomRegenPerSec: 0.02,
  reclamationBase: 0.30,
  killOffBloomMult: 0.5,
  scorchAshDurationSec: 90,
  alarmDetectRange: 260,
  alarmPerUplinkPerSec: 0.35,
  alarmPerStructDestroyed: 2,
  alarmDecayPerSec: 0.15,
  highAlertThreshold: 25,
  reinforcementsThreshold: 50,
  silosArmThreshold: 75,
  scorchThreshold: 100,
  sortieAlarmThresholds: [25, 50, 75],
  highAlertFireRateMult: 1.2,
  dropshipIntervalSec: 45,
  siloFireIntervalSec: 25,
  siloBlastDamage: 400,
  siloBlastRadius: 120,
  strongholdInitialSquads: 3,
  strongholdGarrisonIntervalSec: 30,
  strongholdMaxSquads: 4,
  coldSlowMultiplier: 0.65,
  coldInsightUnitSeconds: 10,
  siliconFloraPenalty: 0.25,
  ashHideBloomBurnMult: 0.5,
  mirrorScalesReflectRatio: 0.1,
  swarmChargeDistancePx: 250,
  engageRangePx: 120,
  homeGuardRangePx: 150,
  retargetStructRangePx: 500,
  murmurPriorityRangePx: 300,
  defaultMusterOffsetTiles: 6,
  seedFallDurationSec: 4,
  essencePerBiomass: 20_000,
  essencePerNewStar: 10,
  preserveStarRatio: 0.9,
  terrainSpreadMult: {
    [TerrainId.Meadow]: 1.0,
    [TerrainId.Field]: 1.2,
    [TerrainId.Orchard]: 1.0,
    [TerrainId.Forest]: 0.8,
    [TerrainId.Water]: 0.0,
    [TerrainId.Soil]: 1.0,
    [TerrainId.Snow]: 0.75,
    [TerrainId.Ice]: 0.75,
    [TerrainId.Rock]: 0.5,
    [TerrainId.Taiga]: 0.8,
    [TerrainId.KrillLake]: 0.75,
    [TerrainId.Glass]: 0.5,
    [TerrainId.Dune]: 0.5,
    [TerrainId.ChimeCoral]: 0.5,
    [TerrainId.Oasis]: 1.0,
    [TerrainId.Bridge]: 0.9,
  },
  terrainFlora: {
    [TerrainId.Meadow]: 30,
    [TerrainId.Field]: 50,
    [TerrainId.Orchard]: 60,
    [TerrainId.Forest]: 40,
    [TerrainId.Water]: 0,
    [TerrainId.Soil]: 15,
    [TerrainId.Snow]: 8,
    [TerrainId.Ice]: 4,
    [TerrainId.Rock]: 0,
    [TerrainId.Taiga]: 40,
    [TerrainId.KrillLake]: 70,
    [TerrainId.Glass]: 4,
    [TerrainId.Dune]: 4,
    [TerrainId.ChimeCoral]: 60,
    [TerrainId.Oasis]: 50,
    [TerrainId.Bridge]: 0,
  },
  terrainMoveCost: {
    [TerrainId.Meadow]: 10,
    [TerrainId.Field]: 10,
    [TerrainId.Orchard]: 11,
    [TerrainId.Forest]: 13,
    [TerrainId.Water]: FLOW_IMPASSABLE,
    [TerrainId.Soil]: 10,
    [TerrainId.Snow]: 12,
    [TerrainId.Ice]: 11,
    [TerrainId.Rock]: FLOW_IMPASSABLE,
    [TerrainId.Taiga]: 13,
    [TerrainId.KrillLake]: 12,
    [TerrainId.Glass]: 10,
    [TerrainId.Dune]: 12,
    [TerrainId.ChimeCoral]: 11,
    [TerrainId.Oasis]: 10,
    [TerrainId.Bridge]: 10,
  },
};
