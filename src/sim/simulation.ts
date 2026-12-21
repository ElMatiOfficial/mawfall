import { DEF_STRUCTURES, DEF_UNITS, MILITIA_SQUAD_SIZE } from '../data/defenders';
import { generatePlanetTerrain, getPlanet } from '../data/planets/index';
import { STRAINS } from '../data/strains';
import { ECONOMY_CONFIG, HIVE_STRUCTURES } from '../data/structures';
import {
  formatVictoryLine,
  ONBOARDING_HINTS,
  PLANET_LANDING_COMMS,
  VOICE_LINES,
  type OnboardingHintId,
} from '../data/text';
import {
  canEvolveAdaptation,
  evolveAdaptation,
  getAdaptationCost,
  getAdaptationThreshold,
} from './adaptation';
import { stepAlarm } from './alarm';
import {
  paintBloomDisc,
  recomputeStructureFields,
  stepBloom,
  stepSilenceBloomFlood,
} from './bloom';
import { stepCombat } from './combat';
import {
  BLOOM_THRESHOLD,
  DAMAGE_TYPE_COUNT,
  DefStructId,
  DefUnitId,
  DefUnitState,
  DT,
  FLOW_IMPASSABLE,
  HiveStructId,
  HiveUnitState,
  MAP_H,
  MAP_TILES,
  MAP_W,
  ProjectileKind,
  StrainId,
  TerrainId,
  TICK_RATE,
  TILE_SIZE,
  VisualEventKind,
  WORLD_H,
  WORLD_W,
  type DamageKind,
  type StrainType,
} from './constants';
import { spawnDefenderSquad, stepDefenderAI } from './defenderAI';
import {
  birthCantor,
  canPlaceStructure,
  canUpgradeStructureType,
  isStructureTypeUpgraded,
  placeStructure,
  recomputeWill,
  setPitStrain,
  stepEconomy,
  upgradeStructure,
  upgradeStructureType,
} from './economy';
import {
  cycleAutoRelease,
  getMusterCounts,
  recallAllWaves,
  releaseWave,
  setAutoRelease,
  setMusterPoint,
  setWaveTarget,
  stepSwarmControl,
} from './swarmControl';
import {
  stepTutorial,
  TUTORIAL_STEP_COUNT,
  TUTORIAL_STEPS,
  type TutorialStepId,
} from './tutorial';
import type { CampaignBonuses, PlanetId, TallyReport } from './types';
import { createDefaultBonuses, type SimWorld } from './world';

const INV_TILE = 1 / TILE_SIZE;
const TIMELINE_INTERVAL_TICKS = 15 * TICK_RATE; // 450 ticks = 15s
const SILENCE_DURATION_SEC = 20;

export {
  birthCantor,
  canEvolveAdaptation,
  canPlaceStructure,
  canUpgradeStructureType,
  cycleAutoRelease,
  evolveAdaptation,
  getAdaptationCost,
  getAdaptationThreshold,
  getMusterCounts,
  isStructureTypeUpgraded,
  placeStructure,
  recallAllWaves,
  releaseWave,
  setAutoRelease,
  setMusterPoint,
  setPitStrain,
  setWaveTarget,
  TUTORIAL_STEP_COUNT,
  TUTORIAL_STEPS,
  upgradeStructure,
  upgradeStructureType,
  type TutorialStepId,
};

function cloneBonuses(bonuses?: CampaignBonuses): CampaignBonuses {
  const src = bonuses ?? createDefaultBonuses();
  return {
    ...src,
    unlockedStrains: [...src.unlockedStrains],
  };
}

/**
 * Loads a planet into `world`, generating deterministic terrain & flora,
 * spawning all defender structures (expanding Rampart wall lines + Gates),
 * initial Stronghold garrisons, patrol squads, and native Gracer herds.
 * Leaves `world.phase = 'landing'` ready for `selectLandingZone`.
 */
export function loadPlanet(
  world: SimWorld,
  planetId: PlanetId,
  seed: number,
  bonuses?: CampaignBonuses,
): void {
  world.reset(seed);
  world.planetId = planetId;
  world.stepHook = stepGameplayTick;
  world.bonuses = cloneBonuses(bonuses);

  const planet = getPlanet(planetId);
  world.coldPlanet = !!planet.coldPlanet;
  world.glassPlanet = !!planet.glassPlanet;
  world.tutorialStep = planet.isTutorial ? 0 : -1;
  world.tutorialStepEnteredTick = 0;

  // 1. Generate terrain, flora, and base movement cost grid
  generatePlanetTerrain(
    planetId,
    seed,
    world.terrain,
    world.flora,
    world.floraMax,
    world.terrainCost,
  );

  let initialFlora = 0;
  for (let i = 0; i < MAP_TILES; i++) {
    initialFlora += world.flora[i];
  }
  world.initialPlanetFlora = initialFlora;
  world.costGrid.set(world.terrainCost);

  // 2. Spawn Defender structures (including Rampart wall lines + Gates)
  const occupiedWallTiles = new Set<number>();
  let firstStrongholdId = -1;
  let totalStrongholds = 0;
  let totalUplinks = 0;

  for (const st of planet.structures) {
    if (st.wallToNx !== undefined && st.wallToNy !== undefined) {
      const tx0 = Math.max(1, Math.min(MAP_W - 2, Math.round(st.nx * MAP_W)));
      const ty0 = Math.max(1, Math.min(MAP_H - 2, Math.round(st.ny * MAP_H)));
      const tx1 = Math.max(1, Math.min(MAP_W - 2, Math.round(st.wallToNx * MAP_W)));
      const ty1 = Math.max(1, Math.min(MAP_H - 2, Math.round(st.wallToNy * MAP_H)));
      const steps = Math.max(1, Math.round(Math.hypot(tx1 - tx0, ty1 - ty0)));

      // Place Gates first so Rampart segments skip gate tiles cleanly
      const gateDef = DEF_STRUCTURES[DefStructId.Gate];
      if (st.gateAtT && st.gateAtT.length > 0) {
        for (const gt of st.gateAtT) {
          const gtx = Math.max(1, Math.min(MAP_W - 3, Math.round(tx0 + (tx1 - tx0) * gt)));
          const gty = Math.max(1, Math.min(MAP_H - 3, Math.round(ty0 + (ty1 - ty0) * gt)));
          const gwx = (gtx + gateDef.footprint * 0.5) * TILE_SIZE;
          const gwy = (gty + gateDef.footprint * 0.5) * TILE_SIZE;
          world.defStructs.spawn(
            DefStructId.Gate,
            gtx,
            gty,
            gwx,
            gwy,
            gateDef.hp,
            gateDef.armor,
            gateDef.footprint,
            st.label ? `${st.label} Gate` : 'Rampart Gate',
          );
          for (let dy = 0; dy < gateDef.footprint; dy++) {
            for (let dx = 0; dx < gateDef.footprint; dx++) {
              occupiedWallTiles.add((gty + dy) * MAP_W + (gtx + dx));
            }
          }
        }
      }

      // Fill Rampart segments along the line
      const rampDef = DEF_STRUCTURES[DefStructId.Rampart];
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const tx = Math.max(1, Math.min(MAP_W - 2, Math.round(tx0 + (tx1 - tx0) * t)));
        const ty = Math.max(1, Math.min(MAP_H - 2, Math.round(ty0 + (ty1 - ty0) * t)));
        const key = ty * MAP_W + tx;
        if (occupiedWallTiles.has(key)) continue;
        occupiedWallTiles.add(key);

        world.defStructs.spawn(
          DefStructId.Rampart,
          tx,
          ty,
          (tx + 0.5) * TILE_SIZE,
          (ty + 0.5) * TILE_SIZE,
          rampDef.hp,
          rampDef.armor,
          rampDef.footprint,
          st.label ?? 'Rampart',
        );
      }
      continue;
    }

    const def = DEF_STRUCTURES[st.type];
    const fp = def.footprint;
    const tx = Math.max(1, Math.min(MAP_W - fp - 1, Math.round(st.nx * MAP_W - fp * 0.5)));
    const ty = Math.max(1, Math.min(MAP_H - fp - 1, Math.round(st.ny * MAP_H - fp * 0.5)));
    const wx = (tx + fp * 0.5) * TILE_SIZE;
    const wy = (ty + fp * 0.5) * TILE_SIZE;

    let structHp = def.hp;
    if (planet.isTutorial) {
      if (st.type === DefStructId.Stronghold) structHp = 6500;
      else if (st.type === DefStructId.Redoubt) structHp = 700;
    }

    const sid = world.defStructs.spawn(
      st.type,
      tx,
      ty,
      wx,
      wy,
      structHp,
      def.armor,
      fp,
      st.label ?? def.name,
    );
    if (sid === -1) continue;

    if (st.type === DefStructId.Stronghold) {
      totalStrongholds++;
      if (firstStrongholdId === -1) firstStrongholdId = sid;
      // Spawn initial Stronghold garrison squads (3 squads of 6 Militia)
      for (let g = 0; g < ECONOMY_CONFIG.strongholdInitialSquads; g++) {
        spawnDefenderSquad(
          world,
          DefUnitId.Militia,
          wx,
          wy,
          MILITIA_SQUAD_SIZE,
          wx,
          wy,
          DefUnitState.Garrison,
          sid,
        );
      }
      world.defStructs.garrisonCount[sid] = ECONOMY_CONFIG.strongholdInitialSquads;
    } else if (st.type === DefStructId.Uplink) {
      totalUplinks++;
    } else if (st.type === DefStructId.LandingPad) {
      world.landingPadTimers[sid] = 8.0;
    } else if (st.type === DefStructId.ScorchSilo) {
      world.defStructs.siloTimer[sid] = 0;
    }
  }

  world.totalStrongholds = totalStrongholds;
  world.strongholdsRemaining = totalStrongholds;
  world.totalUplinks = totalUplinks;
  world.unJammedUplinks = totalUplinks;

  // 3. Spawn patrol squads, Torch squads, and native Gracer herds
  for (const sq of planet.squads) {
    const uDef = DEF_UNITS[sq.type];
    const baseX = sq.nx * WORLD_W;
    const baseY = sq.ny * WORLD_H;
    const patX = (sq.patrolNx ?? sq.nx) * WORLD_W;
    const patY = (sq.patrolNy ?? sq.ny) * WORLD_H;
    spawnDefenderSquad(
      world,
      sq.type,
      baseX,
      baseY,
      sq.count,
      patX,
      patY,
      uDef.isFauna ? DefUnitState.Graze : DefUnitState.Patrol,
      -1,
    );
  }

  // 4. Default Wave Target to first Stronghold
  if (firstStrongholdId !== -1) {
    world.targetStructId = firstStrongholdId;
    world.targetX = world.defStructs.x[firstStrongholdId];
    world.targetY = world.defStructs.y[firstStrongholdId];
  }

  // 5. Recompute structure fields & warm spatial hashes
  recomputeStructureFields(world);
  world.bloomDirty = false;
  world.flowDirty = false;
  world.hiveHash.rebuild(world.hive.activeList, world.hive.activeCount, world.hive.x, world.hive.y);
  world.defHash.rebuild(
    world.defUnits.activeList,
    world.defUnits.activeCount,
    world.defUnits.x,
    world.defUnits.y,
  );

  world.phase = 'landing';
  world.landingTimer = 0;
  world.selectedLandingZoneIdx = 0;
}

/**
 * Completes the Seed-Cyst impact: spawns the Broodheart, initial r5 starter Bloom,
 * muster point 6 tiles in front of Broodheart, starting biomass, and landing voice lines.
 */
function completeLanding(world: SimWorld): void {
  const planet = getPlanet(world.planetId);
  const broodDef = HIVE_STRUCTURES[HiveStructId.Broodheart];
  const fp = broodDef.footprint;

  const wx = world.landingTargetX;
  const wy = world.landingTargetY;
  const btx = Math.max(2, Math.min(MAP_W - fp - 2, Math.round(wx * INV_TILE - fp * 0.5)));
  const bty = Math.max(2, Math.min(MAP_H - fp - 2, Math.round(wy * INV_TILE - fp * 0.5)));
  const centerX = (btx + fp * 0.5) * TILE_SIZE;
  const centerY = (bty + fp * 0.5) * TILE_SIZE;

  world.hiveStructs.spawn(
    HiveStructId.Broodheart,
    btx,
    bty,
    centerX,
    centerY,
    broodDef.hp,
    broodDef.armor,
    fp,
    world.tick,
    StrainId.Skitterling,
  );

  // Paint starter Bloom so player can root a Birthing Pit and Gut Pool right away
  // (slightly wider on tutorial so a Choir Spire on the NE edge immediately Hushes Outpost Relay)
  paintBloomDisc(world, btx + fp * 0.5, bty + fp * 0.5, planet.isTutorial ? 7.2 : 5.2);

  // Place muster point 6 tiles in front of Broodheart toward default Stronghold target
  const toTx = world.targetX - centerX;
  const toTy = world.targetY - centerY;
  const len = Math.hypot(toTx, toTy);
  const offsetPx = ECONOMY_CONFIG.defaultMusterOffsetTiles * TILE_SIZE;
  const mx = centerX + (len > 1 ? (toTx / len) * offsetPx : offsetPx);
  const my = centerY + (len > 1 ? (toTy / len) * offsetPx : 0);
  setMusterPoint(world, mx, my);

  // Starting biomass (200 + Seed Reserve bonus; +60 headroom on tutorial for Pit + Gut + Spire)
  world.biomass =
    ECONOMY_CONFIG.startingBiomass +
    world.bonuses.extraStartBiomass +
    (planet.isTutorial ? 60 : 0);

  if (planet.isTutorial) {
    world.tutorialStepEnteredTick = world.tick;
  }

  recomputeWill(world);
  recomputeStructureFields(world);
  world.bloomDirty = false;
  world.flowDirty = true;

  world.events.push(VisualEventKind.SeedImpact, centerX, centerY, 0, 0, 1, 0xff2e88ff);
  world.pushFeed('hive', VOICE_LINES.landing.hive);
  const landingComms = PLANET_LANDING_COMMS[world.planetId] ?? planet.briefingComms;
  world.pushFeed('comms', landingComms, planet.commander);

  world.landingTimer = 0;
  world.phase = 'play';
}

/**
 * Selects a landing zone on the active planet and launches the 4-second Seed-Cyst descent
 * (or lands immediately when `instantLand` is true for fast tests / quick start).
 */
export function selectLandingZone(
  world: SimWorld,
  zoneIdx: number,
  instantLand = false,
): void {
  if (world.phase !== 'landing') return;
  if (world.landingTimer > 0 && !instantLand) return;

  const planet = getPlanet(world.planetId);
  const clampedIdx = Math.max(0, Math.min(planet.landingZones.length - 1, zoneIdx | 0));
  const lz = planet.landingZones[clampedIdx];
  world.selectedLandingZoneIdx = clampedIdx;

  const broodDef = HIVE_STRUCTURES[HiveStructId.Broodheart];
  const fp = broodDef.footprint;
  const btx = Math.max(4, Math.min(MAP_W - fp - 4, Math.round(lz.nx * MAP_W - fp * 0.5)));
  const bty = Math.max(4, Math.min(MAP_H - fp - 4, Math.round(lz.ny * MAP_H - fp * 0.5)));
  const targetX = (btx + fp * 0.5) * TILE_SIZE;
  const targetY = (bty + fp * 0.5) * TILE_SIZE;

  world.landingTargetX = targetX;
  world.landingTargetY = targetY;

  if (instantLand) {
    completeLanding(world);
    return;
  }

  const dur = ECONOMY_CONFIG.seedFallDurationSec;
  const startX = Math.max(16, Math.min(WORLD_W - 16, targetX - (targetX > WORLD_W * 0.5 ? -440 : 440)));
  const startY = Math.max(16, targetY - 400);

  world.projectiles.spawn(
    ProjectileKind.SeedCyst,
    startX,
    startY,
    targetX,
    targetY,
    dur,
    48,
    0,
    0,
    -1,
  );
  world.landingTimer = dur;
}

function showOrielHintIfNew(world: SimWorld, id: OnboardingHintId): void {
  const hint = ONBOARDING_HINTS[id];
  world.activeHint = hint.hiveText;
  if (!world.shownHints.has(id)) {
    world.shownHints.add(id);
    world.pushFeed('hint', hint.hiveText);
  }
}

function updateOrielOnboardingHints(world: SimWorld): void {
  if (world.planetId !== 'oriel') {
    world.activeHint = null;
    return;
  }

  const hs = world.hiveStructs;
  let hasPit = false;
  let hasGut = false;
  for (let i = 0; i < hs.activeCount; i++) {
    const k = hs.kind[hs.activeList[i]];
    if (k === HiveStructId.BirthingPit) hasPit = true;
    else if (k === HiveStructId.GutPool) hasGut = true;
  }

  // Check if any adaptation is ready to evolve
  let anyEvolveReady = false;
  for (let d = 0; d < DAMAGE_TYPE_COUNT; d++) {
    if (canEvolveAdaptation(world, d as DamageKind)) {
      anyEvolveReady = true;
      break;
    }
  }

  // Check if Scorch Silo is alive
  let hasSilo = false;
  const ds = world.defStructs;
  for (let i = 0; i < ds.activeCount; i++) {
    if (ds.kind[ds.activeList[i]] === DefStructId.ScorchSilo) {
      hasSilo = true;
      break;
    }
  }

  if (world.alarm >= 65 && hasSilo) {
    showOrielHintIfNew(world, 'silo');
  } else if (anyEvolveReady) {
    showOrielHintIfNew(world, 'evolve');
  } else if (world.alarm >= 10 && world.unJammedUplinks > 0 && !world.shownHints.has('hush')) {
    showOrielHintIfNew(world, 'hush');
  } else if (!hasPit) {
    showOrielHintIfNew(world, 'pit');
  } else if (!hasGut) {
    showOrielHintIfNew(world, 'gut');
  } else if (world.lastReleaseTick < 0 && world.hive.activeCount >= 10) {
    showOrielHintIfNew(world, 'release');
  } else if (world.lastReleaseTick >= 0 && !world.shownHints.has('target')) {
    showOrielHintIfNew(world, 'target');
  } else {
    world.activeHint = null;
  }
}

function checkFlavorTriggers(world: SimWorld): void {
  // Vitrine Chime-Coral resonance line
  if (world.glassPlanet && !world.vitrineChimeTriggered && (world.tick % 30) === 0) {
    const terrain = world.terrain;
    const bloom = world.bloom;
    for (let i = 0; i < MAP_TILES; i += 4) {
      if (terrain[i] === TerrainId.ChimeCoral && bloom[i] >= BLOOM_THRESHOLD) {
        world.vitrineChimeTriggered = true;
        world.pushFeed('hive', VOICE_LINES.vitrineChime.hive);
        if (VOICE_LINES.vitrineChime.comms) {
          world.pushFeed('comms', VOICE_LINES.vitrineChime.comms);
        }
        break;
      }
    }
  }

  // Walls narrative line when swarm nears a Rampart
  if (!world.wallsLineTriggered && (world.tick % 30) === 15) {
    const ds = world.defStructs;
    const hive = world.hive;
    for (let i = 0; i < ds.activeCount; i++) {
      const sid = ds.activeList[i];
      if (ds.kind[sid] !== DefStructId.Rampart) continue;
      if (world.hiveHash.queryNearest(ds.x[sid], ds.y[sid], 110, hive.x, hive.y) !== -1) {
        world.wallsLineTriggered = true;
        world.pushFeed('hive', VOICE_LINES.walls.hive);
        if (VOICE_LINES.walls.comms) {
          world.pushFeed('comms', VOICE_LINES.walls.comms);
        }
        break;
      }
    }
  }
}

/**
 * Orchestrates one deterministic 30 Hz gameplay simulation tick.
 */
export function stepGameplayTick(world: SimWorld): void {
  world.events.clear();

  if (world.phase === 'victory' || world.phase === 'defeat') {
    return;
  }

  world.tick++;

  // 1. Landing Phase (awaiting zone click or Seed-Cyst 4s descent)
  if (world.phase === 'landing') {
    if (world.landingTimer > 0) {
      const proj = world.projectiles;
      for (let i = proj.activeCount - 1; i >= 0; i--) {
        const pid = proj.activeList[i];
        if (proj.kind[pid] !== ProjectileKind.SeedCyst) continue;
        const p = proj.progress[pid] + DT / proj.duration[pid];
        proj.progress[pid] = p > 1 ? 1 : p;
        proj.x[pid] = proj.startX[pid] + (proj.targetX[pid] - proj.startX[pid]) * proj.progress[pid];
        proj.y[pid] = proj.startY[pid] + (proj.targetY[pid] - proj.startY[pid]) * proj.progress[pid];
      }

      world.landingTimer -= DT;
      if (world.landingTimer <= 1e-4) {
        // Clear completed SeedCyst projectiles and complete landing
        for (let i = proj.activeCount - 1; i >= 0; i--) {
          const pid = proj.activeList[i];
          if (proj.kind[pid] === ProjectileKind.SeedCyst) proj.kill(pid);
        }
        completeLanding(world);
      }
    }
    return;
  }

  // 2. Refresh structure fields & flow-field cache if invalidated
  if (world.bloomDirty) {
    recomputeStructureFields(world);
    world.bloomDirty = false;
  }
  if (world.flowDirty) {
    world.flowCache.invalidateAll();
    world.flowDirty = false;
  }

  // 3. Rebuild spatial hashes
  world.hiveHash.rebuild(world.hive.activeList, world.hive.activeCount, world.hive.x, world.hive.y);
  world.defHash.rebuild(
    world.defUnits.activeList,
    world.defUnits.activeCount,
    world.defUnits.x,
    world.defUnits.y,
  );

  // 4. Silence Phase (20s planetary digestion & Bloom flood after all Strongholds fall)
  if (world.phase === 'silence') {
    stepSilenceBloomFlood(world);
    stepDefenderAI(world);
    stepSwarmControl(world);

    world.silenceTimer -= DT;
    const silenceFrac = Math.max(0, Math.min(1, 1 - world.silenceTimer / SILENCE_DURATION_SEC));
    world.conquestProgress = 0.7 + 0.3 * silenceFrac;

    if (world.tick - world.lastTimelineSampleTick >= TIMELINE_INTERVAL_TICKS) {
      world.lastTimelineSampleTick = world.tick;
      world.stats.swarmTimeline.push(world.hive.activeCount);
    }

    if (world.silenceTimer <= 1e-4) {
      // Harvest all remaining un-scorched planet flora into the Archive
      let remaining = 0;
      const flora = world.flora;
      for (let i = 0; i < MAP_TILES; i++) {
        if (flora[i] > 0) {
          remaining += flora[i];
          flora[i] = 0;
        }
      }
      world.biomass += remaining;
      world.totalBiomassHarvested += remaining;
      world.silenceTimer = 0;
      world.conquestProgress = 1.0;
      world.phase = 'victory';
      const planet = getPlanet(world.planetId);
      world.pushFeed('hive', formatVictoryLine(planet.name));
    }
    return;
  }

  // 5. Play Phase subsystems
  stepBloom(world);
  stepEconomy(world);
  stepAlarm(world);
  stepDefenderAI(world);
  stepSwarmControl(world);
  stepCombat(world);

  // 6. Periodic swarm timeline sampling (every 15s)
  if (world.tick - world.lastTimelineSampleTick >= TIMELINE_INTERVAL_TICKS) {
    world.lastTimelineSampleTick = world.tick;
    world.stats.swarmTimeline.push(world.hive.activeCount);
  }

  // 7. Count remaining Strongholds & check Broodheart alive
  const ds = world.defStructs;
  let strongholds = 0;
  for (let i = 0; i < ds.activeCount; i++) {
    if (ds.kind[ds.activeList[i]] === DefStructId.Stronghold) strongholds++;
  }
  world.strongholdsRemaining = strongholds;

  if (world.totalStrongholds > 0) {
    world.conquestProgress =
      ((world.totalStrongholds - strongholds) / world.totalStrongholds) * 0.7;
  }

  let hasBroodheart = false;
  const hs = world.hiveStructs;
  for (let i = 0; i < hs.activeCount; i++) {
    if (hs.kind[hs.activeList[i]] === HiveStructId.Broodheart) {
      hasBroodheart = true;
      break;
    }
  }

  // 8. Guided tutorial progression, narrative flavor & Oriel onboarding hints
  stepTutorial(world);
  checkFlavorTriggers(world);
  if (world.planetId === 'oriel' && (world.tick % 15) === 0) {
    updateOrielOnboardingHints(world);
  } else if (world.planetId !== 'oriel') {
    world.activeHint = null;
  }

  // 9. Win / Loss state transitions
  if (!hasBroodheart && world.phase === 'play') {
    world.phase = 'defeat';
    world.pushFeed('hive', VOICE_LINES.defeat.hive);
    return;
  }

  if (world.totalStrongholds > 0 && strongholds === 0 && world.phase === 'play') {
    world.phase = 'silence';
    world.silenceTimer = SILENCE_DURATION_SEC;
    world.pushFeed('alert', 'ALL STRONGHOLDS CONSUMED — THE SILENCE BEGINS');
    world.pushFeed('hive', 'their voices fade. the bloom drinks the last warmth.');
  }
}

/**
 * Computes the end-of-planet Tally Report (stars, preserved flora ratio, and Essence).
 */
export function computeTallyReport(world: SimWorld, previousBestStars = 0): TallyReport {
  const planet = getPlanet(world.planetId);
  const victory = world.phase === 'victory';
  const timeSec = world.tick * DT;
  const parSec = planet.parSeconds;

  const preservedRatio =
    world.initialPlanetFlora > 0
      ? Math.max(0, Math.min(1, 1 - world.scorchedFloraLost / world.initialPlanetFlora))
      : 1;

  const conquered = victory;
  const underPar = victory && timeSec <= parSec;
  const preserved90 = victory && preservedRatio >= ECONOMY_CONFIG.preserveStarRatio;

  const starsEarned = (conquered ? 1 : 0) + (underPar ? 1 : 0) + (preserved90 ? 1 : 0);
  const prevClamped = Math.max(0, Math.min(3, previousBestStars | 0));
  const newlyEarnedStars = Math.max(0, starsEarned - prevClamped);

  const essenceHarvest = Math.floor(world.totalBiomassHarvested / ECONOMY_CONFIG.essencePerBiomass);
  const essenceStars = newlyEarnedStars * ECONOMY_CONFIG.essencePerNewStar;
  const essenceTotal = essenceHarvest + essenceStars;

  return {
    planetId: world.planetId,
    victory,
    timeSec,
    parSec,
    peakSwarm: world.stats.peakSwarm,
    totalSpawned: world.stats.totalSpawned,
    totalLost: world.stats.totalLost,
    defendersConsumed: world.stats.defendersConsumed,
    biomassHarvested: world.totalBiomassHarvested,
    biomassPreservedRatio: preservedRatio,
    adaptationsEvolved: world.totalAdaptationsEvolved,
    starsEarned,
    starBreakdown: {
      conquered,
      underPar,
      preserved90,
    },
    essenceHarvest,
    essenceStars,
    essenceTotal,
    swarmTimeline: [...world.stats.swarmTimeline],
  };
}

/**
 * Returns the ID of the alive Hive structure covering world point (wx, wy), or -1.
 */
export function findHiveStructAt(world: SimWorld, wx: number, wy: number): number {
  const hs = world.hiveStructs;
  const pad = 6;
  let bestId = -1;
  let bestD2 = Infinity;

  for (let i = 0; i < hs.activeCount; i++) {
    const id = hs.activeList[i];
    const halfW = hs.footprint[id] * TILE_SIZE * 0.5 + pad;
    const dx = wx - hs.x[id];
    const dy = wy - hs.y[id];
    if (Math.abs(dx) <= halfW && Math.abs(dy) <= halfW) {
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestId = id;
      }
    }
  }
  return bestId;
}

/**
 * Returns the ID of the alive Defender structure covering world point (wx, wy), or -1.
 */
export function findDefStructAt(world: SimWorld, wx: number, wy: number): number {
  const ds = world.defStructs;
  const pad = 6;
  let bestId = -1;
  let bestD2 = Infinity;

  for (let i = 0; i < ds.activeCount; i++) {
    const id = ds.activeList[i];
    const halfW = ds.footprint[id] * TILE_SIZE * 0.5 + pad;
    const dx = wx - ds.x[id];
    const dy = wy - ds.y[id];
    if (Math.abs(dx) <= halfW && Math.abs(dy) <= halfW) {
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestId = id;
      }
    }
  }
  return bestId;
}

/**
 * Returns the ID of the nearest alive Defender unit within `radiusPx` of (wx, wy), or -1.
 */
export function findDefUnitAt(world: SimWorld, wx: number, wy: number, radiusPx = 18): number {
  const du = world.defUnits;
  if (world.defHash.entityCount === du.activeCount && du.activeCount > 0) {
    return world.defHash.queryNearest(wx, wy, radiusPx, du.x, du.y);
  }
  let bestId = -1;
  let bestD2 = radiusPx * radiusPx;
  for (let i = 0; i < du.activeCount; i++) {
    const id = du.activeList[i];
    const dx = du.x[id] - wx;
    const dy = du.y[id] - wy;
    const d2 = dx * dx + dy * dy;
    if (d2 <= bestD2) {
      bestD2 = d2;
      bestId = id;
    }
  }
  return bestId;
}

/**
 * Debug helper: adds biomass directly to the Hive pool.
 */
export function debugAddBiomass(world: SimWorld, amount: number): void {
  world.biomass += amount;
  if (amount > 0) world.totalBiomassHarvested += amount;
}

/**
 * Debug helper: spawns `count` Hive units of `strain` near (wx, wy) or muster point.
 */
export function debugSpawnUnits(
  world: SimWorld,
  strain: StrainType,
  count: number,
  wx?: number,
  wy?: number,
): number {
  const sDef = STRAINS[strain];
  if (!sDef || count <= 0) return 0;

  const cx = wx ?? world.musterX;
  const cy = wy ?? world.musterY;
  const hp = sDef.hp * world.bonuses.hiveHpMult;
  let spawned = 0;

  for (let i = 0; i < count; i++) {
    const ang = world.rng.range(0, Math.PI * 2);
    const rad = world.rng.range(0, 24);
    let sx = Math.max(12, Math.min(WORLD_W - 12, cx + Math.cos(ang) * rad));
    let sy = Math.max(12, Math.min(WORLD_H - 12, cy + Math.sin(ang) * rad));
    const tx = (sx * INV_TILE) | 0;
    const ty = (sy * INV_TILE) | 0;
    if (!sDef.flying && world.terrainCost[ty * MAP_W + tx] === FLOW_IMPASSABLE) {
      sx = cx;
      sy = cy;
    }

    const id = world.hive.spawn(strain, sx, sy, hp, ang);
    if (id === -1) break;
    world.hive.state[id] = HiveUnitState.Muster;
    world.hive.targetX[id] = world.musterX;
    world.hive.targetY[id] = world.musterY;
    world.hive.animPhase[id] = world.rng.range(0, 6.283185);
    spawned++;
  }

  world.stats.totalSpawned += spawned;
  if (world.hive.activeCount > world.stats.peakSwarm) {
    world.stats.peakSwarm = world.hive.activeCount;
  }
  recomputeWill(world);
  if (strain === StrainId.Cantor) {
    world.bloomDirty = true;
    recomputeStructureFields(world);
    world.bloomDirty = false;
  }
  return spawned;
}

/**
 * Debug helper: destroys all remaining Strongholds, harvests planet flora, and marks victory.
 */
export function debugInstantWin(world: SimWorld): void {
  const ds = world.defStructs;
  for (let i = ds.activeCount - 1; i >= 0; i--) {
    const sid = ds.activeList[i];
    if (ds.kind[sid] === DefStructId.Stronghold) {
      ds.kill(sid);
    }
  }
  world.strongholdsRemaining = 0;
  let remaining = 0;
  for (let i = 0; i < MAP_TILES; i++) {
    if (world.flora[i] > 0) {
      remaining += world.flora[i];
      world.flora[i] = 0;
    }
  }
  world.biomass += remaining;
  world.totalBiomassHarvested += remaining;
  world.conquestProgress = 1.0;
  world.silenceTimer = 0;
  world.phase = 'victory';
  const planet = getPlanet(world.planetId);
  world.pushFeed('hive', formatVictoryLine(planet.name));
}

/**
 * Debug helper: destroys the Broodheart and transitions immediately to defeat.
 */
export function debugInstantLoss(world: SimWorld): void {
  const hs = world.hiveStructs;
  for (let i = hs.activeCount - 1; i >= 0; i--) {
    const sid = hs.activeList[i];
    if (hs.kind[sid] === HiveStructId.Broodheart) {
      hs.kill(sid);
    }
  }
  recomputeWill(world);
  world.phase = 'defeat';
  world.pushFeed('hive', VOICE_LINES.defeat.hive);
}
