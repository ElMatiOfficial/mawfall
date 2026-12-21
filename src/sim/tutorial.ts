import {
  recordDeathInsight,
  TUTORIAL_EVOLVE_COST,
  TUTORIAL_INSIGHT_THRESHOLD,
} from './adaptation';
import { DamageType, DefStructId, HiveStructId, TICK_RATE } from './constants';
import type { SimWorld } from './world';

export { TUTORIAL_EVOLVE_COST, TUTORIAL_INSIGHT_THRESHOLD };

export const TUTORIAL_STEP_COUNT = 7;

export type TutorialStepId =
  | 'pit'
  | 'gut'
  | 'release'
  | 'target'
  | 'spire'
  | 'evolve'
  | 'consume';

export const TUTORIAL_STEPS: readonly TutorialStepId[] = [
  'pit',
  'gut',
  'release',
  'target',
  'spire',
  'evolve',
  'consume',
];

const EVOLVE_GRACE_TICKS = 8 * TICK_RATE;
const EVOLVE_LOSS_THRESHOLD = 5;

/**
 * Guided 7-step interactive tutorial state machine for Cinder-Zero (`planetId === 'tutorial'`).
 * Zero per-tick heap allocations; advances `world.tutorialStep` monotonically from 0 to 6.
 */
export function stepTutorial(world: SimWorld): void {
  if (world.planetId !== 'tutorial' || world.phase !== 'play') return;

  if (world.tutorialStep < 0) {
    world.tutorialStep = 0;
    world.tutorialStepEnteredTick = world.tick;
  }

  // Scan Hive structures once (zero allocations)
  const hs = world.hiveStructs;
  let hasPit = false;
  let hasGut = false;
  let hasSpire = false;
  for (let i = 0; i < hs.activeCount; i++) {
    const k = hs.kind[hs.activeList[i]];
    if (k === HiveStructId.BirthingPit) hasPit = true;
    else if (k === HiveStructId.GutPool) hasGut = true;
    else if (k === HiveStructId.ChoirSpire) hasSpire = true;
  }

  // Scan Defender structures once for Step 3 fallback (Redoubt or Stronghold already destroyed)
  const ds = world.defStructs;
  let hasRedoubt = false;
  let hasStronghold = false;
  for (let i = 0; i < ds.activeCount; i++) {
    const k = ds.kind[ds.activeList[i]];
    if (k === DefStructId.Redoubt) hasRedoubt = true;
    else if (k === DefStructId.Stronghold) hasStronghold = true;
  }

  // Monotonically advance through any already-satisfied steps (0 -> 6)
  while (world.tutorialStep < TUTORIAL_STEP_COUNT - 1) {
    const step = world.tutorialStep;
    let completed = false;

    if (step === 0) {
      // 'pit': place at least 1 Birthing Pit
      completed = hasPit;
    } else if (step === 1) {
      // 'gut': place at least 1 Gut Pool
      completed = hasGut;
    } else if (step === 2) {
      // 'release': release at least 1 wave
      completed = world.lastReleaseTick >= 0;
    } else if (step === 3) {
      // 'target': aim the swarm (or already broke the Redoubt/Stronghold)
      completed = world.playerSetTargetTick >= 0 || !hasRedoubt || !hasStronghold;
    } else if (step === 4) {
      // 'spire': raise at least 1 Choir Spire to Hush the Outpost Relay
      completed = hasSpire;
    } else if (step === 5) {
      // 'evolve': unlock & evolve an adaptation (Chitin Lattice Rank I)
      if (world.totalAdaptationsEvolved >= 1) {
        completed = true;
      } else if (world.insight[DamageType.Kinetic] < TUTORIAL_INSIGHT_THRESHOLD) {
        const elapsed = world.tick - world.tutorialStepEnteredTick;
        if (world.stats.totalLost >= EVOLVE_LOSS_THRESHOLD || elapsed >= EVOLVE_GRACE_TICKS) {
          const needed = TUTORIAL_INSIGHT_THRESHOLD - world.insight[DamageType.Kinetic];
          recordDeathInsight(world, DamageType.Kinetic, needed);
        }
      }
    }

    if (!completed) break;

    world.tutorialStep = step + 1;
    world.tutorialStepEnteredTick = world.tick;
  }
}
