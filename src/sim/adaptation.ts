import {
  ADAPTATION_COSTS,
  ADAPTATION_THRESHOLDS,
  ADAPTATIONS,
  getColdSpeedMultiplier,
} from '../data/adaptations';
import { ECONOMY_CONFIG } from '../data/structures';
import { DamageType, type DamageKind } from './constants';
import type { SimWorld } from './world';

/**
 * Adds death-learning insight for the given damage type and emits a one-time
 * hive voice whisper whenever the threshold for the next unevolved rank is crossed.
 */
export function recordDeathInsight(
  world: SimWorld,
  damageType: DamageKind,
  unitCost: number,
): void {
  if (unitCost <= 0) return;
  const nextVal = world.insight[damageType] + unitCost;
  world.insight[damageType] = nextVal;

  const rank = world.adaptationRank[damageType];
  if (rank < 3) {
    const threshold = ADAPTATION_THRESHOLDS[rank];
    if (nextVal >= threshold && world.insightNotifiedRank[damageType] <= rank) {
      world.insightNotifiedRank[damageType] = rank + 1;
      const def = ADAPTATIONS[damageType];
      world.pushFeed(
        'hive',
        `our dead remember ${def.sourceLabel.toLowerCase()}. ${def.name.toLowerCase()} rank ${rank + 1} is ready to evolve.`,
      );
    }
  }
}

/**
 * Accumulates off-Bloom unit-seconds on cold worlds; every 10 unit-seconds grants 1 Cold insight.
 */
export function recordColdInsight(world: SimWorld, unitSecondsOffBloom: number): void {
  if (unitSecondsOffBloom <= 0) return;
  world.coldUnitSecAccum += unitSecondsOffBloom;
  const perPoint = ECONOMY_CONFIG.coldInsightUnitSeconds;
  if (world.coldUnitSecAccum >= perPoint) {
    const gained = Math.floor(world.coldUnitSecAccum / perPoint);
    world.coldUnitSecAccum -= gained * perPoint;
    recordDeathInsight(world, DamageType.Cold, gained);
  }
}

/**
 * Returns true if the hive can currently evolve the next rank of the given adaptation.
 */
export function canEvolveAdaptation(world: SimWorld, damageType: DamageKind): boolean {
  const rank = world.adaptationRank[damageType];
  if (rank >= 3) return false;
  return (
    world.insight[damageType] >= ADAPTATION_THRESHOLDS[rank] &&
    world.biomass >= ADAPTATION_COSTS[rank]
  );
}

/**
 * Evolves the adaptation by 1 rank if eligible, deducting biomass and emitting hive + comms lines.
 */
export function evolveAdaptation(world: SimWorld, damageType: DamageKind): boolean {
  if (!canEvolveAdaptation(world, damageType)) return false;

  const rank = world.adaptationRank[damageType];
  const cost = ADAPTATION_COSTS[rank];
  world.biomass -= cost;
  world.recordSpend(cost);

  const newRank = rank + 1;
  world.adaptationRank[damageType] = newRank;
  world.totalAdaptationsEvolved++;

  const def = ADAPTATIONS[damageType];
  world.pushFeed('hive', def.unlockHiveLine);
  if (def.unlockCommsLine) {
    world.pushFeed('comms', def.unlockCommsLine);
  }

  return true;
}

/**
 * Movement speed multiplier for off-Bloom hive units on a cold planet.
 * Returns 1.0 on non-cold worlds.
 */
export function getColdSlowFactor(world: SimWorld): number {
  if (!world.coldPlanet) return 1.0;
  return getColdSpeedMultiplier(
    world.adaptationRank[DamageType.Cold],
    world.bonuses.hasFrostmarrow,
  );
}

/**
 * Multiplier applied to Torch Trooper Bloom burn rate (0.5x at Ash-Hide Rank II+).
 */
export function getBloomBurnMult(world: SimWorld): number {
  return world.adaptationRank[DamageType.Thermal] >= 2
    ? ECONOMY_CONFIG.ashHideBloomBurnMult
    : 1.0;
}

/**
 * Returns true once Scatter Reflex Rank II+ enables active sidestepping of telegraphed shells.
 */
export function hasScatterSidestep(world: SimWorld): boolean {
  return world.adaptationRank[DamageType.Explosive] >= 2;
}

/**
 * Returns the fraction of Glasslance energy beams reflected back onto the turret (0.10 at Rank III).
 */
export function getEnergyReflectFraction(world: SimWorld): number {
  return world.adaptationRank[DamageType.Energy] >= 3
    ? ECONOMY_CONFIG.mirrorScalesReflectRatio
    : 0;
}
