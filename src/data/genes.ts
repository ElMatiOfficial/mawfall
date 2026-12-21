import { StrainId, type StrainType } from '../sim/constants';
import type { ArchiveUpgradeDef, CampaignBonuses, GeneDef, PlanetId } from '../sim/types';
import { ECONOMY_CONFIG } from './structures';

export const ARCHIVE_UPGRADES: ArchiveUpgradeDef[] = [
  {
    id: 'deep_roots',
    name: 'Deep Roots',
    desc: '+10% flora absorption per rank',
    maxRank: 3,
    costs: [10, 20, 40],
    perRankValue: 0.10,
  },
  {
    id: 'quickening',
    name: 'Quickening',
    desc: '−8% spawn interval per rank',
    maxRank: 3,
    costs: [10, 20, 40],
    perRankValue: 0.08,
  },
  {
    id: 'wider_will',
    name: 'Wider Will',
    desc: '+15% Will cap per rank',
    maxRank: 3,
    costs: [15, 30, 60],
    perRankValue: 0.15,
  },
  {
    id: 'seed_reserve',
    name: 'Seed Reserve',
    desc: '+100 starting biomass per rank',
    maxRank: 3,
    costs: [5, 10, 20],
    perRankValue: 100,
  },
  {
    id: 'hardened_broods',
    name: 'Hardened Broods',
    desc: '+10% HP for all strains per rank',
    maxRank: 3,
    costs: [15, 30, 60],
    perRankValue: 0.10,
  },
  {
    id: 'swift_bloom',
    name: 'Swift Bloom',
    desc: '+15% Bloom spread rate per rank',
    maxRank: 3,
    costs: [10, 20, 40],
    perRankValue: 0.15,
  },
  {
    id: 'reclamation',
    name: 'Reclamation',
    desc: '+10% biomass reclaimed from deaths on the Bloom per rank',
    maxRank: 2,
    costs: [15, 30],
    perRankValue: 0.10,
  },
  {
    id: 'second_voice',
    name: 'Second Voice',
    desc: '+1 maximum Cantor on the field',
    maxRank: 1,
    costs: [60],
    perRankValue: 1,
  },
];

export const ARCHIVE_UPGRADE_MAP: Record<string, ArchiveUpgradeDef> = Object.fromEntries(
  ARCHIVE_UPGRADES.map((u) => [u.id, u])
);

export const GENES: Record<string, GeneDef> = {
  verdant_gut: {
    id: 'verdant_gut',
    planetId: 'oriel',
    name: 'Verdant Gut',
    desc: '+15% flora absorption permanently.',
  },
  frostmarrow: {
    id: 'frostmarrow',
    planetId: 'rimeholt',
    name: 'Frostmarrow',
    desc: 'Cold slow halved permanently.',
  },
  glass_gut: {
    id: 'glass_gut',
    planetId: 'vitrine',
    name: 'Glass Gut',
    desc: 'Silicon flora yields 100% biomass; +10% energy resistance permanently.',
  },
};

export const GENE_LIST: GeneDef[] = [
  GENES.verdant_gut,
  GENES.frostmarrow,
  GENES.glass_gut,
];

function clampedRank(upgradeRanks: Record<string, number>, id: string): number {
  const def = ARCHIVE_UPGRADE_MAP[id];
  if (!def) return 0;
  const raw = upgradeRanks[id] ?? 0;
  if (raw <= 0) return 0;
  const floored = Math.floor(raw);
  return floored > def.maxRank ? def.maxRank : floored;
}

export function computeCampaignBonuses(
  upgradeRanks: Record<string, number>,
  conqueredPlanets: PlanetId[]
): CampaignBonuses {
  const conquered = new Set<PlanetId>(conqueredPlanets);
  const hasOriel = conquered.has('oriel');
  const hasRimeholt = conquered.has('rimeholt');
  const hasVitrine = conquered.has('vitrine');

  const deepRoots = clampedRank(upgradeRanks, 'deep_roots');
  const quickening = clampedRank(upgradeRanks, 'quickening');
  const widerWill = clampedRank(upgradeRanks, 'wider_will');
  const seedReserve = clampedRank(upgradeRanks, 'seed_reserve');
  const hardenedBroods = clampedRank(upgradeRanks, 'hardened_broods');
  const swiftBloom = clampedRank(upgradeRanks, 'swift_bloom');
  const reclamation = clampedRank(upgradeRanks, 'reclamation');
  const secondVoice = clampedRank(upgradeRanks, 'second_voice');

  const unlockedStrains: StrainType[] = [
    StrainId.Skitterling,
    StrainId.Scythejaw,
    StrainId.Retcher,
  ];
  if (hasOriel) {
    unlockedStrains.push(StrainId.Bulwark, StrainId.Murmur, StrainId.Delver);
  }
  if (hasRimeholt) {
    unlockedStrains.push(StrainId.Cantor);
  }

  return {
    absorptionMult: 1 + deepRoots * 0.10 + (hasOriel ? 0.15 : 0),
    spawnIntervalMult: Math.max(0.5, 1 - quickening * 0.08),
    willCapMult: 1 + widerWill * 0.15,
    extraStartBiomass: seedReserve * 100,
    hiveHpMult: 1 + hardenedBroods * 0.10,
    bloomSpreadMult: 1 + swiftBloom * 0.15,
    reclamationRate: ECONOMY_CONFIG.reclamationBase + reclamation * 0.10,
    maxCantors: 1 + secondVoice,
    hasFrostmarrow: hasRimeholt,
    hasGlassGut: hasVitrine,
    unlockedStrains,
  };
}
