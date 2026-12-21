import { DamageType, type DamageKind } from '../sim/constants';
import type { AdaptationDef } from '../sim/types';

export const ADAPTATION_THRESHOLDS = [150, 600, 2000] as const;
export const ADAPTATION_COSTS = [100, 300, 800] as const;

export const ADAPTATIONS: Record<DamageKind, AdaptationDef> = {
  [DamageType.Kinetic]: {
    damageType: DamageType.Kinetic,
    key: 'chitin_lattice',
    name: 'Chitin Lattice',
    sourceLabel: 'Kinetic',
    icon: '◆',
    rankDescs: ['−15% kinetic damage', '−30% kinetic damage', '−45% kinetic damage'],
    unlockHiveLine: 'their slugs break against our shells. we remember the impact.',
    unlockCommsLine: '[COMPACT COMMS] Rounds are glancing off the front tide — switch to heavy mounts!',
  },
  [DamageType.Thermal]: {
    damageType: DamageType.Thermal,
    key: 'ash_hide',
    name: 'Ash-Hide',
    sourceLabel: 'Thermal',
    icon: '▲',
    rankDescs: [
      '−20% thermal damage',
      '−40% thermal damage; Bloom burns 50% slower',
      '−60% thermal damage; Bloom burns 50% slower',
    ],
    unlockHiveLine: 'we have tasted fire. we will not burn the same way twice.',
    unlockCommsLine: '[RIMEHOLT CTRL] The torches aren’t — they aren’t burning anymore.',
  },
  [DamageType.Explosive]: {
    damageType: DamageType.Explosive,
    key: 'scatter_reflex',
    name: 'Scatter Reflex',
    sourceLabel: 'Explosive',
    icon: '✹',
    rankDescs: [
      '−15% splash damage',
      '−30% splash damage; units sidestep telegraphed shells',
      '−45% splash damage; units sidestep telegraphed shells',
    ],
    unlockHiveLine: 'the sky whistles before it falls. we part around the thunder.',
    unlockCommsLine: '[BATTERY 2] They’re splitting before impact — shells are cratering empty dirt!',
  },
  [DamageType.Energy]: {
    damageType: DamageType.Energy,
    key: 'mirror_scales',
    name: 'Mirror Scales',
    sourceLabel: 'Energy',
    icon: '✦',
    rankDescs: [
      '−15% energy damage',
      '−30% energy damage',
      '−45% energy damage; reflects 10% of beams',
    ],
    unlockHiveLine: 'bright blades cut deep. we grow bright scales in answer.',
    unlockCommsLine: '[VITRINE LANCE] Beam backscatter — their carapaces are throwing the prism light back!',
  },
  [DamageType.Cold]: {
    damageType: DamageType.Cold,
    key: 'rime_blood',
    name: 'Rime Blood',
    sourceLabel: 'Cold',
    icon: '❄',
    rankDescs: [
      'Cold slow reduced by 33%',
      'Cold slow reduced by 66%',
      'Cold slow reduced by 100% (immune)',
    ],
    unlockHiveLine: 'the frost tries to still us. our veins learn to run warm.',
    unlockCommsLine: '[RIMEHOLT SENSOR] Bio-signatures crossing bare ice at full pace.',
  },
};

export const ADAPTATION_LIST: AdaptationDef[] = [
  ADAPTATIONS[DamageType.Kinetic],
  ADAPTATIONS[DamageType.Thermal],
  ADAPTATIONS[DamageType.Explosive],
  ADAPTATIONS[DamageType.Energy],
  ADAPTATIONS[DamageType.Cold],
];

const RESISTANCE_BY_RANK: Record<DamageKind, readonly [number, number, number, number]> = {
  [DamageType.Kinetic]: [0, 0.15, 0.30, 0.45],
  [DamageType.Thermal]: [0, 0.20, 0.40, 0.60],
  [DamageType.Explosive]: [0, 0.15, 0.30, 0.45],
  [DamageType.Energy]: [0, 0.15, 0.30, 0.45],
  [DamageType.Cold]: [0, 0.33, 0.66, 1.0],
};

/**
 * Canonical resistance lookup shared across simulation combat and unit tests.
 * For Kinetic/Thermal/Explosive/Energy returns fractional damage reduction (0..1).
 * For Energy, adds +0.10 permanent resistance when Glass Gut has been absorbed.
 * For Cold, returns the Rime Blood cold-slow mitigation ratio (0 / 0.33 / 0.66 / 1.0).
 */
export function getResistanceForDamage(
  damageType: DamageKind,
  rank: number,
  hasGlassGut: boolean
): number {
  const clampedRank = rank <= 0 ? 0 : rank >= 3 ? 3 : Math.floor(rank);
  let res = RESISTANCE_BY_RANK[damageType][clampedRank];
  if (damageType === DamageType.Energy && hasGlassGut) {
    res += 0.10;
  }
  return res > 1 ? 1 : res;
}

/**
 * Returns the effective movement speed multiplier for off-Bloom hive units on a cold planet.
 * Base cold penalty is −35% speed (0.65×); Frostmarrow halves the penalty; Rime Blood mitigates by 33%/66%/100%.
 */
export function getColdSpeedMultiplier(rimeRank: number, hasFrostmarrow: boolean): number {
  const basePenalty = 0.35;
  const geneFactor = hasFrostmarrow ? 0.5 : 1.0;
  const rimeMitigation = getResistanceForDamage(DamageType.Cold, rimeRank, false);
  const effectivePenalty = basePenalty * geneFactor * (1 - rimeMitigation);
  return 1 - effectivePenalty;
}
