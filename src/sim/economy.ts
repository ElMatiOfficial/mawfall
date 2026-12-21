import { STRAINS } from '../data/strains';
import { ECONOMY_CONFIG, HIVE_STRUCTURES } from '../data/structures';
import { recomputeStructureFields } from './bloom';
import {
  BLOOM_THRESHOLD,
  DT,
  FLOW_IMPASSABLE,
  HiveStructId,
  HiveUnitState,
  MAP_H,
  MAP_TILES,
  MAP_W,
  StrainId,
  TerrainId,
  TICK_RATE,
  TILE_SIZE,
  VisualEventKind,
  WORLD_H,
  WORLD_W,
  type HiveStructType,
  type StrainType,
} from './constants';
import type { SimWorld } from './world';

const INV_TILE = 1 / TILE_SIZE;
const STRAIN_WILL = new Uint8Array([
  STRAINS[StrainId.Skitterling].will,
  STRAINS[StrainId.Scythejaw].will,
  STRAINS[StrainId.Retcher].will,
  STRAINS[StrainId.Bulwark].will,
  STRAINS[StrainId.Murmur].will,
  STRAINS[StrainId.Delver].will,
  STRAINS[StrainId.Cantor].will,
]);

function isOnBloom(world: SimWorld, wx: number, wy: number): boolean {
  let tx = (wx * INV_TILE) | 0;
  let ty = (wy * INV_TILE) | 0;
  if (tx < 0) tx = 0;
  else if (tx >= MAP_W) tx = MAP_W - 1;
  if (ty < 0) ty = 0;
  else if (ty >= MAP_H) ty = MAP_H - 1;
  return world.bloom[ty * MAP_W + tx] >= BLOOM_THRESHOLD;
}

/**
 * Recomputes exact Will capacity (Broodheart +1500, Choir Spire +1000, Cantor +500,
 * multiplied by willCapMult) and exact Will usage across all alive hive units.
 */
export function recomputeWill(world: SimWorld): void {
  const hs = world.hiveStructs;
  const hsList = hs.activeList;
  const hsCount = hs.activeCount;
  let baseCap = 0;

  const broodBonus = HIVE_STRUCTURES[HiveStructId.Broodheart].willBonus;
  const spireBonus = HIVE_STRUCTURES[HiveStructId.ChoirSpire].willBonus;

  for (let i = 0; i < hsCount; i++) {
    const k = hs.kind[hsList[i]];
    if (k === HiveStructId.Broodheart) baseCap += broodBonus;
    else if (k === HiveStructId.ChoirSpire) baseCap += spireBonus;
  }

  const hive = world.hive;
  const hList = hive.activeList;
  const hCount = hive.activeCount;
  const hStrain = hive.strain;
  const cantorWillBonus = STRAINS[StrainId.Cantor].willBonus ?? 500;

  let used = 0;
  for (let i = 0; i < hCount; i++) {
    const s = hStrain[hList[i]];
    used += STRAIN_WILL[s];
    if (s === StrainId.Cantor) {
      baseCap += cantorWillBonus;
    }
  }

  world.willCap = Math.round(baseCap * world.bonuses.willCapMult);
  world.willUsed = used;
}

/**
 * Validates whether a Hive structure of `kind` can be placed at top-left tile `(tileX, tileY)`:
 * bounds, biomass affordability, every footprint tile on active non-ash Bloom and passable terrain,
 * no overlap with existing Hive structures, and at least 1 tile clearance from any Defender structure.
 */
export function canPlaceStructure(
  world: SimWorld,
  kind: HiveStructType,
  tileX: number,
  tileY: number,
): boolean {
  const def = HIVE_STRUCTURES[kind];
  if (!def) return false;
  if (kind === HiveStructId.Broodheart || kind === HiveStructId.Breach) return false;

  const fp = def.footprint;
  if (tileX < 0 || tileY < 0 || tileX + fp > MAP_W || tileY + fp > MAP_H) return false;
  if (world.biomass < def.cost) return false;

  const bloom = world.bloom;
  const ash = world.ashTimer;
  const terrainCost = world.terrainCost;

  for (let dy = 0; dy < fp; dy++) {
    const row = (tileY + dy) * MAP_W;
    for (let dx = 0; dx < fp; dx++) {
      const idx = row + tileX + dx;
      if (bloom[idx] < BLOOM_THRESHOLD) return false;
      if (ash[idx] > 0) return false;
      if (terrainCost[idx] === FLOW_IMPASSABLE) return false;
    }
  }

  // No overlap with existing alive Hive structures
  const hs = world.hiveStructs;
  for (let i = 0; i < hs.activeCount; i++) {
    const sid = hs.activeList[i];
    const sx = hs.tileX[sid];
    const sy = hs.tileY[sid];
    const sfp = hs.footprint[sid];
    if (tileX < sx + sfp && tileX + fp > sx && tileY < sy + sfp && tileY + fp > sy) {
      return false;
    }
  }

  // At least 1 full tile clearance from any alive Defender structure
  const ds = world.defStructs;
  for (let i = 0; i < ds.activeCount; i++) {
    const did = ds.activeList[i];
    const dx = ds.tileX[did];
    const dy = ds.tileY[did];
    const dfp = ds.footprint[did];
    if (
      tileX < dx + dfp + 1 &&
      tileX + fp + 1 > dx &&
      tileY < dy + dfp + 1 &&
      tileY + fp + 1 > dy
    ) {
      return false;
    }
  }

  return true;
}

/**
 * Places a Hive structure if valid, deducting biomass, updating Will and structure fields.
 * Returns the new structure ID or -1 on failure.
 */
export function placeStructure(
  world: SimWorld,
  kind: HiveStructType,
  tileX: number,
  tileY: number,
  initialStrain?: StrainType,
): number {
  if (!canPlaceStructure(world, kind, tileX, tileY)) return -1;

  const def = HIVE_STRUCTURES[kind];
  const fp = def.footprint;
  const wx = (tileX + fp * 0.5) * TILE_SIZE;
  const wy = (tileY + fp * 0.5) * TILE_SIZE;

  let strain: StrainType = StrainId.Skitterling;
  if (
    kind === HiveStructId.BirthingPit &&
    initialStrain !== undefined &&
    initialStrain !== StrainId.Cantor &&
    world.bonuses.unlockedStrains.includes(initialStrain)
  ) {
    strain = initialStrain;
  }

  const id = world.hiveStructs.spawn(
    kind,
    tileX,
    tileY,
    wx,
    wy,
    def.hp,
    def.armor,
    fp,
    world.tick,
    strain,
  );
  if (id === -1) return -1;

  world.hiveStructs.upgraded[id] = world.structUpgraded[kind];

  world.biomass -= def.cost;
  world.recordSpend(def.cost);
  world.bloomDirty = true;
  world.flowDirty = true;

  recomputeWill(world);
  recomputeStructureFields(world);
  world.bloomDirty = false;

  return id;
}

/**
 * Returns true if the global hive-wide evolution for `kind` has been unlocked on this planet.
 */
export function isStructureTypeUpgraded(world: SimWorld, kind: HiveStructType): boolean {
  return world.structUpgraded[kind] > 0;
}

/**
 * Returns true if the global hive-wide evolution for `kind` is defined, not yet unlocked,
 * and currently affordable with available biomass.
 */
export function canUpgradeStructureType(world: SimWorld, kind: HiveStructType): boolean {
  const def = HIVE_STRUCTURES[kind];
  if (!def || def.upgradeCost === undefined) return false;
  if (world.structUpgraded[kind] !== 0) return false;
  return world.biomass >= def.upgradeCost;
}

/**
 * Purchases the global hive-wide evolution for `kind` (Dilated Pits 450 B, Deep Guts 500 B,
 * Resonant Spires 600 B), immediately upgrading all existing and future structures of that type.
 */
export function upgradeStructureType(world: SimWorld, kind: HiveStructType): boolean {
  if (!canUpgradeStructureType(world, kind)) return false;

  const def = HIVE_STRUCTURES[kind];
  const cost = def.upgradeCost;
  if (cost === undefined) return false;

  world.biomass -= cost;
  world.recordSpend(cost);
  world.structUpgraded[kind] = 1;

  const hs = world.hiveStructs;
  const hsList = hs.activeList;
  const hsCount = hs.activeCount;
  for (let i = 0; i < hsCount; i++) {
    const sid = hsList[i];
    if (hs.kind[sid] === kind) {
      hs.upgraded[sid] = 1;
      hs.pulseTimer[sid] = 0.8;
    }
  }

  if (kind === HiveStructId.GutPool || kind === HiveStructId.ChoirSpire) {
    world.bloomDirty = true;
    recomputeStructureFields(world);
    world.bloomDirty = false;
  }

  if (kind === HiveStructId.BirthingPit) {
    world.pushFeed('alert', 'DILATED PITS EVOLVED — ALL BIRTHING PITS +50% BATCH');
  } else if (kind === HiveStructId.GutPool) {
    world.pushFeed('alert', 'DEEP GUTS EVOLVED — ALL GUT POOLS +100% ABSORPTION');
  } else if (kind === HiveStructId.ChoirSpire) {
    world.pushFeed('alert', 'RESONANT SPIRES EVOLVED — ALL CHOIR SPIRES HUSH r18 & BLOOM r10');
  }

  return true;
}

/**
 * Backwards-compatible wrapper that triggers the global hive-wide evolution
 * for the given alive structure's type.
 */
export function upgradeStructure(world: SimWorld, structId: number): boolean {
  const hs = world.hiveStructs;
  if (structId < 0 || structId >= hs.capacity || hs.alive[structId] === 0) return false;
  return upgradeStructureType(world, hs.kind[structId] as HiveStructType);
}

/**
 * Switches a Birthing Pit's assigned strain (if unlocked) and resets its spawn timer.
 */
export function setPitStrain(world: SimWorld, structId: number, strain: StrainType): boolean {
  const hs = world.hiveStructs;
  if (structId < 0 || structId >= hs.capacity || hs.alive[structId] === 0) return false;
  if (hs.kind[structId] !== HiveStructId.BirthingPit) return false;
  if (strain === StrainId.Cantor) return false;
  if (!world.bonuses.unlockedStrains.includes(strain)) return false;

  hs.spawnStrain[structId] = strain;
  hs.spawnTimer[structId] = 0;
  return true;
}

/**
 * Births a Cantor hero organism near the alive Broodheart (300 B, capped by maxCantors).
 */
export function birthCantor(world: SimWorld): boolean {
  if (!world.bonuses.unlockedStrains.includes(StrainId.Cantor)) return false;

  const cantorDef = STRAINS[StrainId.Cantor];
  if (world.biomass < cantorDef.cost) return false;

  // Check active Cantor cap
  const hive = world.hive;
  let activeCantors = 0;
  for (let i = 0; i < hive.activeCount; i++) {
    if (hive.strain[hive.activeList[i]] === StrainId.Cantor) activeCantors++;
  }
  if (activeCantors >= world.bonuses.maxCantors) return false;

  // Locate alive Broodheart
  const hs = world.hiveStructs;
  let broodId = -1;
  for (let i = 0; i < hs.activeCount; i++) {
    const sid = hs.activeList[i];
    if (hs.kind[sid] === HiveStructId.Broodheart) {
      broodId = sid;
      break;
    }
  }
  if (broodId === -1) return false;

  const bx = hs.x[broodId];
  const by = hs.y[broodId];
  const toMx = world.musterX - bx;
  const toMy = world.musterY - by;
  const dist = Math.hypot(toMx, toMy);
  const offsetDist = 42;
  let sx = bx + (dist > 1 ? (toMx / dist) * offsetDist : offsetDist);
  let sy = by + (dist > 1 ? (toMy / dist) * offsetDist : 0);
  sx = Math.max(20, Math.min(WORLD_W - 20, sx));
  sy = Math.max(20, Math.min(WORLD_H - 20, sy));

  const hp = cantorDef.hp * world.bonuses.hiveHpMult;
  const id = hive.spawn(StrainId.Cantor, sx, sy, hp, 0);
  if (id === -1) return false;

  hive.state[id] = HiveUnitState.Muster;
  hive.targetX[id] = world.musterX;
  hive.targetY[id] = world.musterY;
  hive.animPhase[id] = world.rng.range(0, 6.283185);

  world.biomass -= cantorDef.cost;
  world.recordSpend(cantorDef.cost);
  world.stats.totalSpawned++;
  if (hive.activeCount > world.stats.peakSwarm) {
    world.stats.peakSwarm = hive.activeCount;
  }

  recomputeWill(world);
  world.bloomDirty = true;
  recomputeStructureFields(world);
  world.bloomDirty = false;

  world.events.push(VisualEventKind.SpawnSquirt, bx, by, sx, sy, 1.5, 0xff2e88ff);
  world.events.push(
    VisualEventKind.CantorPulse,
    sx,
    sy,
    0,
    0,
    cantorDef.dirgeRadius ?? 160,
    0xff2e88ff,
  );

  return true;
}

/**
 * Awards kill biomass: 1.0x on Bloom, 0.5x off Bloom.
 */
export function awardKillBiomass(
  world: SimWorld,
  wx: number,
  wy: number,
  baseBiomass: number,
): number {
  if (baseBiomass <= 0) return 0;
  const mult = isOnBloom(world, wx, wy) ? 1.0 : ECONOMY_CONFIG.killOffBloomMult;
  const gain = baseBiomass * mult;
  world.biomass += gain;
  world.totalBiomassHarvested += gain;
  world.recordKillIncome(gain);
  return gain;
}

/**
 * Awards Bloom death reclamation biomass (unitCost * bonuses.reclamationRate) if unit died on Bloom.
 */
export function awardReclamation(
  world: SimWorld,
  wx: number,
  wy: number,
  unitCost: number,
): number {
  if (unitCost <= 0 || !isOnBloom(world, wx, wy)) return 0;
  const gain = unitCost * world.bonuses.reclamationRate;
  world.biomass += gain;
  world.totalBiomassHarvested += gain;
  world.recordReclaimIncome(gain);
  return gain;
}

// Preallocated scratch for nearest GutPool/Broodheart sink lookup
const SINK_OUT = new Float32Array(2);

function findNearestBiomassSink(world: SimWorld, wx: number, wy: number): boolean {
  const hs = world.hiveStructs;
  const list = hs.activeList;
  const count = hs.activeCount;
  let bestD2 = Infinity;
  let bx = 0;
  let by = 0;
  let found = false;

  for (let i = 0; i < count; i++) {
    const id = list[i];
    const k = hs.kind[id];
    if (k !== HiveStructId.GutPool && k !== HiveStructId.Broodheart) continue;
    const dx = hs.x[id] - wx;
    const dy = hs.y[id] - wy;
    const d2 = (dx * dx + dy * dy) * (k === HiveStructId.GutPool ? 0.72 : 1.0);
    if (d2 < bestD2) {
      bestD2 = d2;
      bx = hs.x[id];
      by = hs.y[id];
      found = true;
    }
  }

  if (found) {
    SINK_OUT[0] = bx;
    SINK_OUT[1] = by;
  }
  return found;
}

/**
 * Runs one fixed-step economy tick:
 * - Orbit feed (2 B/s while Broodheart lives)
 * - Bloom flora digestion (with Gut Pool stacking & Vitrine silicon rule)
 * - Birthing Pit spawning (respecting Will cap & biomass cost)
 * - Rolling income breakdown updates
 */
export function stepEconomy(world: SimWorld): void {
  const hs = world.hiveStructs;
  const hsList = hs.activeList;
  const hsCount = hs.activeCount;

  // 1. Check Broodheart alive & decay structure visual timers
  let hasBroodheart = false;
  for (let i = 0; i < hsCount; i++) {
    const id = hsList[i];
    if (hs.kind[id] === HiveStructId.Broodheart) hasBroodheart = true;
    if (hs.pulseTimer[id] > 0) {
      const next = hs.pulseTimer[id] - DT;
      hs.pulseTimer[id] = next > 0 ? next : 0;
    }
    if (hs.hitFlash[id] > 0) {
      const next = hs.hitFlash[id] - DT;
      hs.hitFlash[id] = next > 0 ? next : 0;
    }
  }

  // 2. Orbit feed
  let orbitPerSec = 0;
  if (hasBroodheart) {
    orbitPerSec = ECONOMY_CONFIG.orbitFeedPerSec;
    const orbitGain = orbitPerSec * DT;
    world.biomass += orbitGain;
    world.totalBiomassHarvested += orbitGain;
  }

  // 3. Bloom flora absorption
  const bloom = world.bloom;
  const flora = world.flora;
  const gutMult = world.gutBonusMult;
  const terrain = world.terrain;
  const baseTileRate = ECONOMY_CONFIG.baseAbsorptionPerSec * world.bonuses.absorptionMult * DT;
  const applySiliconPenalty = world.glassPlanet && !world.bonuses.hasGlassGut;
  const siliconMult = ECONOMY_CONFIG.siliconFloraPenalty;

  let absorbedTick = 0;
  for (let i = 0; i < MAP_TILES; i++) {
    if (bloom[i] < BLOOM_THRESHOLD) continue;
    const fl = flora[i];
    if (fl <= 0) continue;

    let rate = baseTileRate * gutMult[i];
    if (applySiliconPenalty && terrain[i] === TerrainId.ChimeCoral) {
      rate *= siliconMult;
    }
    const taken = rate < fl ? rate : fl;
    flora[i] = fl - taken;
    absorbedTick += taken;
  }

  if (absorbedTick > 0) {
    world.biomass += absorbedTick;
    world.totalBiomassHarvested += absorbedTick;

    // Rate-limited biomass mote visual events streaming toward nearest GutPool/Broodheart
    if ((world.tick % 6) === 0 && world.events.count < 3072) {
      let cursor = world.moteCursor;
      let emitted = 0;
      for (let s = 0; s < 48 && emitted < 4; s++) {
        cursor = (cursor + 173) % MAP_TILES;
        if (bloom[cursor] >= BLOOM_THRESHOLD && flora[cursor] > 0.05) {
          const ty = (cursor / MAP_W) | 0;
          const tx = cursor - ty * MAP_W;
          const wx = (tx + 0.5) * TILE_SIZE;
          const wy = (ty + 0.5) * TILE_SIZE;
          if (findNearestBiomassSink(world, wx, wy)) {
            world.events.push(
              VisualEventKind.MoteSpawn,
              wx,
              wy,
              SINK_OUT[0],
              SINK_OUT[1],
              1,
              0xff2e88ff,
            );
            emitted++;
          }
        }
      }
      world.moteCursor = cursor;
    }
  }

  // 4. Birthing Pits spawning
  const hive = world.hive;
  const rng = world.rng;
  const spawnIntervalMult = world.bonuses.spawnIntervalMult;
  const hpMult = world.bonuses.hiveHpMult;

  for (let i = 0; i < hsCount; i++) {
    const pid = hsList[i];
    if (hs.kind[pid] !== HiveStructId.BirthingPit) continue;

    const strain = hs.spawnStrain[pid] as StrainType;
    const sDef = STRAINS[strain];
    if (!sDef) continue;

    const interval = sDef.interval * spawnIntervalMult;
    const rawBatch =
      hs.upgraded[pid] > 0
        ? Math.round(sDef.batch * ECONOMY_CONFIG.dilatedPitBatchMult)
        : sDef.batch;
    const batch = rawBatch > 0 ? rawBatch : 1;
    const batchCost = batch * sDef.cost;
    const batchWill = batch * sDef.will;

    let timer = hs.spawnTimer[pid] + DT;
    if (timer >= interval) {
      if (world.willUsed + batchWill <= world.willCap && world.biomass >= batchCost) {
        const px = hs.x[pid];
        const py = hs.y[pid];
        const unitHp = sDef.hp * hpMult;
        let spawnedCount = 0;

        for (let b = 0; b < batch; b++) {
          const ang = rng.range(0, 6.283185);
          const rad = rng.range(8, 18);
          const ux = Math.max(10, Math.min(WORLD_W - 10, px + Math.cos(ang) * rad));
          const uy = Math.max(10, Math.min(WORLD_H - 10, py + Math.sin(ang) * rad));
          const uid = hive.spawn(strain, ux, uy, unitHp, ang);
          if (uid === -1) break;

          hive.state[uid] = HiveUnitState.Muster;
          hive.targetX[uid] = world.musterX;
          hive.targetY[uid] = world.musterY;
          hive.animPhase[uid] = rng.range(0, 6.283185);
          spawnedCount++;

          if (b < 2 && world.events.count < 3072) {
            world.events.push(VisualEventKind.SpawnSquirt, px, py, ux, uy, 1, 0xff5ca8ff);
          }
        }

        if (spawnedCount > 0) {
          const spent = spawnedCount * sDef.cost;
          world.biomass -= spent;
          world.recordSpend(spent);
          world.willUsed += spawnedCount * sDef.will;
          world.stats.totalSpawned += spawnedCount;
          hs.pulseTimer[pid] = 0.25;
          timer -= interval;
          if (timer > interval) timer = interval;
        } else {
          timer = interval;
        }
      } else {
        // Hold ready while paused by Will cap or waiting for biomass
        timer = interval;
      }
    }
    hs.spawnTimer[pid] = timer;
  }

  if (hive.activeCount > world.stats.peakSwarm) {
    world.stats.peakSwarm = hive.activeCount;
  }

  // 5. Rolling 5-second income breakdown
  world.incomeBucketTicks++;
  if (world.incomeBucketTicks >= TICK_RATE) {
    world.incomeBucketTicks = 0;
    world.incomeElapsedSecs++;
    world.incomeBucketIdx = (world.incomeBucketIdx + 1) % 5;
    world.killIncomeBuckets[world.incomeBucketIdx] = 0;
    world.reclaimIncomeBuckets[world.incomeBucketIdx] = 0;
    world.spendBuckets[world.incomeBucketIdx] = 0;
  }

  const windowSec = Math.min(5, Math.max(1, world.incomeElapsedSecs + world.incomeBucketTicks * DT));
  let killSum = 0;
  let reclaimSum = 0;
  let spendSum = 0;
  for (let b = 0; b < 5; b++) {
    killSum += world.killIncomeBuckets[b];
    reclaimSum += world.reclaimIncomeBuckets[b];
    spendSum += world.spendBuckets[b];
  }

  const absorptionPerSec = absorbedTick / DT;
  const killsRecentPerSec = killSum / windowSec;
  const reclamationRecentPerSec = reclaimSum / windowSec;
  const spendRatePerSec = spendSum / windowSec;

  const inc = world.stats.income;
  inc.absorptionPerSec = absorptionPerSec;
  inc.orbitPerSec = orbitPerSec;
  inc.killsRecentPerSec = killsRecentPerSec;
  inc.reclamationRecentPerSec = reclamationRecentPerSec;
  inc.totalPerSec = absorptionPerSec + orbitPerSec + killsRecentPerSec + reclamationRecentPerSec;
  inc.spendRatePerSec = spendRatePerSec;
}
