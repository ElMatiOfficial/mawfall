import { getResistanceForDamage } from '../data/adaptations';
import {
  DEF_STRUCTURES,
  DEF_UNITS,
  GLASSLANCE_SAMPLE_ANGLES,
  MORTAR_WARNING_SEC,
} from '../data/defenders';
import {
  CORRODE_MIN_ARMOR,
  DAMAGE_MIN_RATIO,
  FRENZY_ATTACK_RATE_MULT,
  STRAINS,
} from '../data/strains';
import { ECONOMY_CONFIG, HIVE_STRUCTURES } from '../data/structures';
import { VOICE_LINES } from '../data/text';
import { getEnergyReflectFraction, recordDeathInsight } from './adaptation';
import { onDefenderStructureDestroyed } from './alarm';
import { burnBloomAt, paintBloomDisc, recomputeStructureFields, scorchArea } from './bloom';
import {
  BLOOM_THRESHOLD,
  DamageType,
  DefStructId,
  DefUnitId,
  DefUnitState,
  DT,
  FLOW_IMPASSABLE,
  HASH_CELL_SIZE,
  HASH_H,
  HASH_W,
  HiveStructId,
  HiveUnitState,
  MAP_H,
  MAP_W,
  ProjectileKind,
  StrainId,
  TILE_SIZE,
  VisualEventKind,
  type DamageKind,
  type DefStructType,
  type DefUnitType,
  type StrainType,
} from './constants';
import { awardKillBiomass, awardReclamation, recomputeWill } from './economy';
import { TargetKind } from './entities';
import type { SimWorld } from './world';

const INV_TILE = 1 / TILE_SIZE;
const INV_HASH = 1 / HASH_CELL_SIZE;
const COS_30_DEG = Math.cos(Math.PI / 6);
const TWO_PI = Math.PI * 2;
const BEAM_HALF_WIDTH = 14;

// Precomputed 16 unit vectors for Glasslance optimal line-of-fire search
const LANCE_COS = new Float32Array(GLASSLANCE_SAMPLE_ANGLES);
const LANCE_SIN = new Float32Array(GLASSLANCE_SAMPLE_ANGLES);
for (let k = 0; k < GLASSLANCE_SAMPLE_ANGLES; k++) {
  const ang = (k / GLASSLANCE_SAMPLE_ANGLES) * TWO_PI;
  LANCE_COS[k] = Math.cos(ang);
  LANCE_SIN[k] = Math.sin(ang);
}

/**
 * Canonical MAWFALL combat damage formula:
 * `max(hit - armor, hit * 0.15) * max(0, 1 - resistance)`
 */
export function computeHitDamage(hit: number, armor: number, resistance: number): number {
  if (hit <= 0) return 0;
  const afterArmor = Math.max(hit - armor, hit * DAMAGE_MIN_RATIO);
  const resMult = resistance <= 0 ? 1 : resistance >= 1 ? 0 : 1 - resistance;
  return afterArmor * resMult;
}

/**
 * Checks if any friendly Bulwark (other than self) is within 60 px of (wx, wy).
 */
function hasFriendlyBulwarkCover(world: SimWorld, hiveIdx: number, wx: number, wy: number): boolean {
  const hive = world.hive;
  const radius = STRAINS[StrainId.Bulwark].shellwallRadius ?? 60;
  const r2 = radius * radius;
  const hx = hive.x;
  const hy = hive.y;
  const hStrain = hive.strain;
  const hAlive = hive.alive;

  // Use spatial hash when synchronized with active hive pool, else scan activeList (for unit tests)
  if (world.hiveHash.entityCount === hive.activeCount && hive.activeCount > 0) {
    const minCx = Math.max(0, Math.floor((wx - radius) * INV_HASH));
    const maxCx = Math.min(HASH_W - 1, Math.floor((wx + radius) * INV_HASH));
    const minCy = Math.max(0, Math.floor((wy - radius) * INV_HASH));
    const maxCy = Math.min(HASH_H - 1, Math.floor((wy + radius) * INV_HASH));
    const cellStart = world.hiveHash.cellStart;
    const cellCount = world.hiveHash.cellCount;
    const sorted = world.hiveHash.sortedIds;

    for (let cy = minCy; cy <= maxCy; cy++) {
      const row = cy * HASH_W;
      for (let cx = minCx; cx <= maxCx; cx++) {
        const cell = row + cx;
        const cnt = cellCount[cell];
        if (cnt === 0) continue;
        const start = cellStart[cell];
        const end = start + cnt;
        for (let k = start; k < end; k++) {
          const oid = sorted[k];
          if (oid === hiveIdx || hAlive[oid] === 0 || hStrain[oid] !== StrainId.Bulwark) continue;
          const dx = hx[oid] - wx;
          const dy = hy[oid] - wy;
          if (dx * dx + dy * dy <= r2) return true;
        }
      }
    }
    return false;
  }

  const list = hive.activeList;
  for (let i = 0; i < hive.activeCount; i++) {
    const oid = list[i];
    if (oid === hiveIdx || hStrain[oid] !== StrainId.Bulwark) continue;
    const dx = hx[oid] - wx;
    const dy = hy[oid] - wy;
    if (dx * dx + dy * dy <= r2) return true;
  }
  return false;
}

/**
 * Triggers Skitterling Frenzy (+50% speed & attack rate for 3s) for all Skitterlings within 40 px.
 */
function triggerNearbySkitterlingFrenzy(world: SimWorld, wx: number, wy: number): void {
  const hive = world.hive;
  const radius = STRAINS[StrainId.Skitterling].frenzyRadius ?? 40;
  const dur = STRAINS[StrainId.Skitterling].frenzyDuration ?? 3;
  const r2 = radius * radius;
  const hx = hive.x;
  const hy = hive.y;
  const hStrain = hive.strain;
  const hAlive = hive.alive;
  const frenzy = hive.frenzyTimer;

  if (world.hiveHash.entityCount === hive.activeCount && hive.activeCount > 0) {
    const minCx = Math.max(0, Math.floor((wx - radius) * INV_HASH));
    const maxCx = Math.min(HASH_W - 1, Math.floor((wx + radius) * INV_HASH));
    const minCy = Math.max(0, Math.floor((wy - radius) * INV_HASH));
    const maxCy = Math.min(HASH_H - 1, Math.floor((wy + radius) * INV_HASH));
    const cellStart = world.hiveHash.cellStart;
    const cellCount = world.hiveHash.cellCount;
    const sorted = world.hiveHash.sortedIds;

    for (let cy = minCy; cy <= maxCy; cy++) {
      const row = cy * HASH_W;
      for (let cx = minCx; cx <= maxCx; cx++) {
        const cell = row + cx;
        const cnt = cellCount[cell];
        if (cnt === 0) continue;
        const start = cellStart[cell];
        const end = start + cnt;
        for (let k = start; k < end; k++) {
          const oid = sorted[k];
          if (hAlive[oid] === 0 || hStrain[oid] !== StrainId.Skitterling) continue;
          const dx = hx[oid] - wx;
          const dy = hy[oid] - wy;
          if (dx * dx + dy * dy <= r2) {
            frenzy[oid] = dur;
          }
        }
      }
    }
    return;
  }

  for (let i = 0; i < hive.activeCount; i++) {
    const oid = hive.activeList[i];
    if (hStrain[oid] !== StrainId.Skitterling) continue;
    const dx = hx[oid] - wx;
    const dy = hy[oid] - wy;
    if (dx * dx + dy * dy <= r2) {
      frenzy[oid] = dur;
    }
  }
}

/**
 * Applies damage to a Hive unit with armor, Bulwark Shellwall (−40% ranged/splash),
 * adaptation + Glass Gut resistance, Bloom reclamation, death insight, and visual splats.
 */
export function applyDamageToHive(
  world: SimWorld,
  hiveIdx: number,
  rawHit: number,
  damageType: DamageKind,
  isRangedOrSplash: boolean,
): number {
  const hive = world.hive;
  if (hiveIdx < 0 || hiveIdx >= hive.capacity || hive.alive[hiveIdx] === 0) return 0;

  const strain = hive.strain[hiveIdx] as StrainType;
  if (strain === StrainId.Delver && hive.state[hiveIdx] === HiveUnitState.Burrowed) {
    return 0;
  }

  const sDef = STRAINS[strain];
  const armor = sDef.armor + hive.armorMod[hiveIdx];
  const resistance = getResistanceForDamage(
    damageType,
    world.adaptationRank[damageType],
    world.bonuses.hasGlassGut,
  );

  let dmg = computeHitDamage(rawHit, armor, resistance);
  if (isRangedOrSplash && hasFriendlyBulwarkCover(world, hiveIdx, hive.x[hiveIdx], hive.y[hiveIdx])) {
    dmg *= 1 - (STRAINS[StrainId.Bulwark].shellwallReduction ?? 0.4);
  }

  hive.hp[hiveIdx] -= dmg;
  hive.hitFlash[hiveIdx] = 0.14;

  if (hive.hp[hiveIdx] <= 0) {
    const ux = hive.x[hiveIdx];
    const uy = hive.y[hiveIdx];
    hive.kill(hiveIdx);
    world.stats.totalLost++;
    world.willUsed = Math.max(0, world.willUsed - sDef.will);

    if (strain === StrainId.Cantor) {
      recomputeWill(world);
      world.bloomDirty = true;
    }

    awardReclamation(world, ux, uy, sDef.cost);
    recordDeathInsight(world, damageType, sDef.cost);

    if (world.events.count < 3500) {
      world.events.push(
        VisualEventKind.Splat,
        ux,
        uy,
        0,
        0,
        strain === StrainId.Retcher ? 2 : 1,
        0xff2e88ff,
      );
    }
  }

  return dmg;
}

/**
 * Applies damage to a Hive structure (Broodheart, Pit, GutPool, Spire, Breach).
 */
export function applyDamageToHiveStruct(
  world: SimWorld,
  structIdx: number,
  rawHit: number,
  damageType: DamageKind,
): number {
  const hs = world.hiveStructs;
  if (structIdx < 0 || structIdx >= hs.capacity || hs.alive[structIdx] === 0) return 0;

  const resistance = getResistanceForDamage(
    damageType,
    world.adaptationRank[damageType],
    world.bonuses.hasGlassGut,
  );
  const dmg = computeHitDamage(rawHit, hs.armor[structIdx], resistance);
  hs.hp[structIdx] -= dmg;
  hs.hitFlash[structIdx] = 0.14;

  if (hs.hp[structIdx] <= 0) {
    const sx = hs.x[structIdx];
    const sy = hs.y[structIdx];
    const fp = hs.footprint[structIdx];
    const kind = hs.kind[structIdx];
    hs.kill(structIdx);
    world.bloomDirty = true;
    world.flowDirty = true;
    recomputeWill(world);

    world.events.push(
      VisualEventKind.StructCollapse,
      sx,
      sy,
      0,
      0,
      fp * TILE_SIZE * 0.85,
      0xff2e88ff,
    );

    if (kind === HiveStructId.Broodheart && world.phase === 'play') {
      world.phase = 'defeat';
      world.pushFeed('hive', VOICE_LINES.defeat.hive);
    }
  }

  return dmg;
}

/**
 * Applies Hive damage to a Defender unit (supports Retcher Corrode & Murmur Dive ×3).
 */
export function applyDamageToDefUnit(
  world: SimWorld,
  defIdx: number,
  rawHit: number,
  corrode = false,
  isFirstMurmurHit = false,
): number {
  const du = world.defUnits;
  if (defIdx < 0 || defIdx >= du.capacity || du.alive[defIdx] === 0) return 0;

  const kind = du.kind[defIdx] as DefUnitType;
  const dDef = DEF_UNITS[kind];
  const effectiveHit = isFirstMurmurHit ? rawHit * (STRAINS[StrainId.Murmur].diveMult ?? 3) : rawHit;
  const effectiveArmor = dDef.armor + du.armorMod[defIdx];
  const dmg = computeHitDamage(effectiveHit, effectiveArmor, 0);

  if (corrode) {
    const shred = STRAINS[StrainId.Retcher].corrodeAmount ?? 1;
    const nextMod = du.armorMod[defIdx] - shred;
    du.armorMod[defIdx] = nextMod < CORRODE_MIN_ARMOR ? CORRODE_MIN_ARMOR : nextMod;
    du.armorModTimer[defIdx] = STRAINS[StrainId.Retcher].corrodeDuration ?? 6;
  }

  du.hp[defIdx] -= dmg;
  du.hitFlash[defIdx] = 0.12;

  if (du.hp[defIdx] <= 0) {
    const ux = du.x[defIdx];
    const uy = du.y[defIdx];
    const isFauna = !!dDef.isFauna;
    du.kill(defIdx);
    world.stats.defendersConsumed++;
    awardKillBiomass(world, ux, uy, dDef.biomass);
    triggerNearbySkitterlingFrenzy(world, ux, uy);

    if (!world.firstKillTriggered && !isFauna) {
      world.firstKillTriggered = true;
      world.pushFeed('hive', VOICE_LINES.firstKill.hive);
      if (VOICE_LINES.firstKill.comms) {
        world.pushFeed('comms', VOICE_LINES.firstKill.comms);
      }
    }

    if (world.events.count < 3500) {
      world.events.push(VisualEventKind.Splat, ux, uy, 0, 0, corrode ? 2 : 1, 0xd7ff3aff);
    }
  }

  return dmg;
}

/**
 * Applies Hive damage to a Defender structure (supports Scythejaw Rend ×2.5,
 * Shield Mast −75%, Retcher Corrode, and Murmur Dive ×3).
 */
export function applyDamageToDefStruct(
  world: SimWorld,
  structIdx: number,
  rawHit: number,
  isStructureBonus = false,
  corrode = false,
  isFirstMurmurHit = false,
): number {
  const ds = world.defStructs;
  if (structIdx < 0 || structIdx >= ds.capacity || ds.alive[structIdx] === 0) return 0;

  const kind = ds.kind[structIdx] as DefStructType;
  const dDef = DEF_STRUCTURES[kind];

  let hit = rawHit;
  if (isStructureBonus) {
    hit *= STRAINS[StrainId.Scythejaw].structureDamageMult ?? 2.5;
  }
  if (isFirstMurmurHit) {
    hit *= STRAINS[StrainId.Murmur].diveMult ?? 3;
  }

  const effectiveArmor = ds.armor[structIdx] + ds.armorMod[structIdx];
  let dmg = computeHitDamage(hit, effectiveArmor, 0);

  if (ds.shielded[structIdx] > 0) {
    dmg *= 1 - (DEF_STRUCTURES[DefStructId.ShieldMast].shieldReduction ?? 0.75);
    if ((world.tick & 3) === 0 && world.events.count < 3500) {
      world.events.push(VisualEventKind.ShieldHit, ds.x[structIdx], ds.y[structIdx], 0, 0, 1, 0x7fd4ffff);
    }
  }

  if (corrode) {
    const shred = STRAINS[StrainId.Retcher].corrodeAmount ?? 1;
    const nextMod = ds.armorMod[structIdx] - shred;
    ds.armorMod[structIdx] = nextMod < CORRODE_MIN_ARMOR ? CORRODE_MIN_ARMOR : nextMod;
    ds.armorModTimer[structIdx] = STRAINS[StrainId.Retcher].corrodeDuration ?? 6;
  }

  ds.hp[structIdx] -= dmg;
  ds.hitFlash[structIdx] = 0.12;

  if (ds.hp[structIdx] <= 0) {
    const sx = ds.x[structIdx];
    const sy = ds.y[structIdx];
    const fp = ds.footprint[structIdx];
    ds.kill(structIdx);
    world.stats.defendersConsumed++;
    awardKillBiomass(world, sx, sy, dDef.biomass);
    triggerNearbySkitterlingFrenzy(world, sx, sy);

    world.flowDirty = true;
    world.bloomDirty = true;
    onDefenderStructureDestroyed(world);

    world.events.push(
      VisualEventKind.StructCollapse,
      sx,
      sy,
      0,
      0,
      fp * TILE_SIZE * 0.85,
      0xffb020ff,
    );

    if (kind === DefStructId.Stronghold) {
      world.pushFeed('alert', 'STRONGHOLD CONSUMED');
    }
  }

  return dmg;
}

/**
 * Triggers a burrowed Delver's eruption at its current position:
 * 200 damage in 40 px radius to nearby defender units & structures,
 * spawns a free Breach radiating Bloom (r5), and surfaces the Delver.
 */
export function eruptDelver(world: SimWorld, delverId: number): void {
  const hive = world.hive;
  if (delverId < 0 || delverId >= hive.capacity || hive.alive[delverId] === 0) return;

  const ex = hive.x[delverId];
  const ey = hive.y[delverId];
  const delverDef = STRAINS[StrainId.Delver];
  const dmg = delverDef.eruptionDamage ?? 200;
  const rad = delverDef.eruptionRadius ?? 40;
  const r2 = rad * rad;

  // Damage defender units within 40 px (reverse iterate for safe kills)
  const du = world.defUnits;
  for (let i = du.activeCount - 1; i >= 0; i--) {
    const did = du.activeList[i];
    const dx = du.x[did] - ex;
    const dy = du.y[did] - ey;
    if (dx * dx + dy * dy <= r2) {
      applyDamageToDefUnit(world, did, dmg, false, false);
    }
  }

  // Damage defender structures touching the 40 px eruption radius
  const ds = world.defStructs;
  for (let i = ds.activeCount - 1; i >= 0; i--) {
    const sid = ds.activeList[i];
    const halfW = ds.footprint[sid] * TILE_SIZE * 0.5;
    const dx = ds.x[sid] - ex;
    const dy = ds.y[sid] - ey;
    const reach = rad + halfW;
    if (dx * dx + dy * dy <= reach * reach) {
      applyDamageToDefStruct(world, sid, dmg, false, false, false);
    }
  }

  // Spawn a free Breach (footprint 2, bloomRadius 5) at nearest passable tile
  const breachDef = HIVE_STRUCTURES[HiveStructId.Breach];
  const fp = breachDef.footprint;
  const baseTx = Math.max(1, Math.min(MAP_W - fp - 1, Math.round(ex * INV_TILE - fp * 0.5)));
  const baseTy = Math.max(1, Math.min(MAP_H - fp - 1, Math.round(ey * INV_TILE - fp * 0.5)));

  let placeTx = baseTx;
  let placeTy = baseTy;
  let foundSpot = false;

  searchSpot: for (let ring = 0; ring <= 3; ring++) {
    for (let oy = -ring; oy <= ring; oy++) {
      for (let ox = -ring; ox <= ring; ox++) {
        const tx = baseTx + ox;
        const ty = baseTy + oy;
        if (tx < 0 || ty < 0 || tx + fp > MAP_W || ty + fp > MAP_H) continue;
        let ok = true;
        for (let dy = 0; dy < fp && ok; dy++) {
          for (let dx = 0; dx < fp; dx++) {
            if (world.terrainCost[(ty + dy) * MAP_W + tx + dx] === FLOW_IMPASSABLE) {
              ok = false;
              break;
            }
          }
        }
        if (!ok) continue;
        // Avoid stacking directly on top of another hive structure
        const hs = world.hiveStructs;
        for (let k = 0; k < hs.activeCount; k++) {
          const hid = hs.activeList[k];
          const sx = hs.tileX[hid];
          const sy = hs.tileY[hid];
          const sfp = hs.footprint[hid];
          if (tx < sx + sfp && tx + fp > sx && ty < sy + sfp && ty + fp > sy) {
            ok = false;
            break;
          }
        }
        if (ok) {
          placeTx = tx;
          placeTy = ty;
          foundSpot = true;
          break searchSpot;
        }
      }
    }
  }

  if (foundSpot) {
    const bx = (placeTx + fp * 0.5) * TILE_SIZE;
    const by = (placeTy + fp * 0.5) * TILE_SIZE;
    world.hiveStructs.spawn(
      HiveStructId.Breach,
      placeTx,
      placeTy,
      bx,
      by,
      breachDef.hp,
      breachDef.armor,
      fp,
      world.tick,
      0,
    );
    paintBloomDisc(world, placeTx + fp * 0.5, placeTy + fp * 0.5, 2.5);
  } else {
    paintBloomDisc(world, ex * INV_TILE, ey * INV_TILE, 2.5);
  }

  world.bloomDirty = true;
  recomputeStructureFields(world);
  world.bloomDirty = false;

  hive.state[delverId] = HiveUnitState.Charge;
  world.events.push(VisualEventKind.Eruption, ex, ey, 0, 0, rad, 0x9fe6d4ff);
}

/**
 * Recomputes Shield Mast structure shielding (r140, −75%) and Cantor Dirge slow (r160, 0.6x fire rate).
 */
export function updateCombatAuras(world: SimWorld): void {
  const ds = world.defStructs;
  const du = world.defUnits;
  const hive = world.hive;

  // 1. Shield Mast aura
  ds.shielded.fill(0);
  const shieldRad = DEF_STRUCTURES[DefStructId.ShieldMast].shieldRadius ?? 140;
  const shieldR2 = shieldRad * shieldRad;

  for (let i = 0; i < ds.activeCount; i++) {
    const mid = ds.activeList[i];
    if (ds.kind[mid] !== DefStructId.ShieldMast) continue;
    const mx = ds.x[mid];
    const my = ds.y[mid];

    for (let j = 0; j < ds.activeCount; j++) {
      const sid = ds.activeList[j];
      if (sid === mid) continue;
      const dx = ds.x[sid] - mx;
      const dy = ds.y[sid] - my;
      if (dx * dx + dy * dy <= shieldR2) {
        ds.shielded[sid] = 1;
      }
    }
  }

  // 2. Cantor Dirge aura
  world.defStructDirge.fill(0);
  world.defUnitDirge.fill(0);
  const dirgeRad = STRAINS[StrainId.Cantor].dirgeRadius ?? 160;
  const dirgeR2 = dirgeRad * dirgeRad;
  const pulseNow = (world.tick % 45) === 0;

  for (let i = 0; i < hive.activeCount; i++) {
    const cid = hive.activeList[i];
    if (hive.strain[cid] !== StrainId.Cantor) continue;
    const cx = hive.x[cid];
    const cy = hive.y[cid];

    for (let j = 0; j < ds.activeCount; j++) {
      const sid = ds.activeList[j];
      const dx = ds.x[sid] - cx;
      const dy = ds.y[sid] - cy;
      if (dx * dx + dy * dy <= dirgeR2) {
        world.defStructDirge[sid] = 1;
      }
    }

    for (let j = 0; j < du.activeCount; j++) {
      const did = du.activeList[j];
      const dx = du.x[did] - cx;
      const dy = du.y[did] - cy;
      if (dx * dx + dy * dy <= dirgeR2) {
        world.defUnitDirge[did] = 1;
      }
    }

    if (pulseNow && world.events.count < 3500) {
      world.events.push(VisualEventKind.CantorPulse, cx, cy, 0, 0, dirgeRad, 0xff2e88ff);
    }
  }
}

function isMurmurPriorityStruct(kind: number): boolean {
  return (
    kind === DefStructId.Mortar ||
    kind === DefStructId.Flak ||
    kind === DefStructId.ShieldMast ||
    kind === DefStructId.Uplink
  );
}

/**
 * Acquires an appropriate combat target for a Hive unit respecting strain-specific priorities.
 */
function acquireHiveTarget(world: SimWorld, id: number): void {
  const hive = world.hive;
  const ds = world.defStructs;
  const du = world.defUnits;

  const strain = hive.strain[id] as StrainType;
  if (strain === StrainId.Cantor) {
    hive.targetKind[id] = TargetKind.None;
    hive.targetIdx[id] = -1;
    return;
  }

  const ux = hive.x[id];
  const uy = hive.y[id];
  const st = hive.state[id];
  const engageRange = ECONOMY_CONFIG.engageRangePx; // 120

  // Muster units only engage enemies inside the Home Guard zone (150 px around muster)
  if (st === HiveUnitState.Muster) {
    const mx = world.musterX;
    const my = world.musterY;
    const guardRange = ECONOMY_CONFIG.homeGuardRangePx;
    const threat = world.defHash.queryNearest(
      mx,
      my,
      guardRange,
      du.x,
      du.y,
      (did) => du.kind[did] !== DefUnitId.Gracer,
    );
    if (threat !== -1) {
      hive.targetKind[id] = TargetKind.DefUnit;
      hive.targetIdx[id] = threat;
    } else {
      hive.targetKind[id] = TargetKind.None;
      hive.targetIdx[id] = -1;
    }
    return;
  }

  if (st === HiveUnitState.Recall || st === HiveUnitState.Burrowed) {
    hive.targetKind[id] = TargetKind.None;
    hive.targetIdx[id] = -1;
    return;
  }

  // Murmur: priority artillery/shields/uplinks within 300px of wave target, else nearest
  if (strain === StrainId.Murmur) {
    const wId = hive.waveId[id];
    const refX = wId > 0 && world.waves.active[wId] ? world.waves.targetX[wId] : world.targetX;
    const refY = wId > 0 && world.waves.active[wId] ? world.waves.targetY[wId] : world.targetY;
    const prioR2 = ECONOMY_CONFIG.murmurPriorityRangePx * ECONOMY_CONFIG.murmurPriorityRangePx;

    let bestPrio = -1;
    let bestPrioD2 = Infinity;
    let bestNear = -1;
    let bestNearD2 = 200 * 200;

    for (let i = 0; i < ds.activeCount; i++) {
      const sid = ds.activeList[i];
      const sx = ds.x[sid];
      const sy = ds.y[sid];
      const udx = sx - ux;
      const udy = sy - uy;
      const ud2 = udx * udx + udy * udy;

      if (isMurmurPriorityStruct(ds.kind[sid])) {
        const rdx = sx - refX;
        const rdy = sy - refY;
        if (rdx * rdx + rdy * rdy <= prioR2 && ud2 < bestPrioD2) {
          bestPrioD2 = ud2;
          bestPrio = sid;
        }
      }
      if (ud2 < bestNearD2) {
        bestNearD2 = ud2;
        bestNear = sid;
      }
    }

    if (bestPrio !== -1) {
      hive.targetKind[id] = TargetKind.DefStruct;
      hive.targetIdx[id] = bestPrio;
      return;
    }
    if (bestNear !== -1) {
      hive.targetKind[id] = TargetKind.DefStruct;
      hive.targetIdx[id] = bestNear;
      return;
    }

    const nearUnit = world.defHash.queryNearest(ux, uy, 160, du.x, du.y);
    if (nearUnit !== -1) {
      hive.targetKind[id] = TargetKind.DefUnit;
      hive.targetIdx[id] = nearUnit;
    } else {
      hive.targetKind[id] = TargetKind.None;
      hive.targetIdx[id] = -1;
    }
    return;
  }

  // Retcher: highest effective armor target (structure or unit) within 110 px (fallback 140 px)
  if (strain === StrainId.Retcher) {
    const scanR = STRAINS[StrainId.Retcher].range; // 110
    let bestKind: number = TargetKind.None;
    let bestIdx = -1;
    let bestArmor = -999;
    let bestD2 = Infinity;

    for (let i = 0; i < ds.activeCount; i++) {
      const sid = ds.activeList[i];
      const reach = scanR + ds.footprint[sid] * TILE_SIZE * 0.5;
      const dx = ds.x[sid] - ux;
      const dy = ds.y[sid] - uy;
      const d2 = dx * dx + dy * dy;
      if (d2 <= reach * reach) {
        const effArmor = ds.armor[sid] + ds.armorMod[sid];
        if (effArmor > bestArmor || (effArmor === bestArmor && d2 < bestD2)) {
          bestArmor = effArmor;
          bestD2 = d2;
          bestKind = TargetKind.DefStruct;
          bestIdx = sid;
        }
      }
    }

    const minCx = Math.max(0, Math.floor((ux - scanR) * INV_HASH));
    const maxCx = Math.min(HASH_W - 1, Math.floor((ux + scanR) * INV_HASH));
    const minCy = Math.max(0, Math.floor((uy - scanR) * INV_HASH));
    const maxCy = Math.min(HASH_H - 1, Math.floor((uy + scanR) * INV_HASH));
    const cStart = world.defHash.cellStart;
    const cCount = world.defHash.cellCount;
    const sorted = world.defHash.sortedIds;
    const r2 = scanR * scanR;

    for (let cy = minCy; cy <= maxCy; cy++) {
      const row = cy * HASH_W;
      for (let cx = minCx; cx <= maxCx; cx++) {
        const cell = row + cx;
        const cnt = cCount[cell];
        if (cnt === 0) continue;
        const start = cStart[cell];
        const end = start + cnt;
        for (let k = start; k < end; k++) {
          const did = sorted[k];
          if (du.alive[did] === 0) continue;
          const dx = du.x[did] - ux;
          const dy = du.y[did] - uy;
          const d2 = dx * dx + dy * dy;
          if (d2 <= r2) {
            const effArmor = DEF_UNITS[du.kind[did] as DefUnitType].armor + du.armorMod[did];
            if (effArmor > bestArmor || (effArmor === bestArmor && d2 < bestD2)) {
              bestArmor = effArmor;
              bestD2 = d2;
              bestKind = TargetKind.DefUnit;
              bestIdx = did;
            }
          }
        }
      }
    }

    hive.targetKind[id] = bestKind;
    hive.targetIdx[id] = bestIdx;
    return;
  }

  // Scythejaw / Bulwark: structures first within 140px, then defender units within 120px
  if (strain === StrainId.Scythejaw || strain === StrainId.Bulwark) {
    let bestStruct = -1;
    let bestS2 = 140 * 140;
    for (let i = 0; i < ds.activeCount; i++) {
      const sid = ds.activeList[i];
      const dx = ds.x[sid] - ux;
      const dy = ds.y[sid] - uy;
      const d2 = dx * dx + dy * dy;
      const reach = 140 + ds.footprint[sid] * TILE_SIZE * 0.5;
      if (d2 <= reach * reach && d2 < bestS2) {
        bestS2 = d2;
        bestStruct = sid;
      }
    }
    if (bestStruct !== -1) {
      hive.targetKind[id] = TargetKind.DefStruct;
      hive.targetIdx[id] = bestStruct;
      return;
    }

    const nearUnit = world.defHash.queryNearest(ux, uy, engageRange, du.x, du.y);
    if (nearUnit !== -1) {
      hive.targetKind[id] = TargetKind.DefUnit;
      hive.targetIdx[id] = nearUnit;
    } else {
      hive.targetKind[id] = TargetKind.None;
      hive.targetIdx[id] = -1;
    }
    return;
  }

  // Skitterling / surfaced Delver: defender units first within 120px, then structures within 120px
  const nearUnit = world.defHash.queryNearest(ux, uy, engageRange, du.x, du.y);
  if (nearUnit !== -1) {
    hive.targetKind[id] = TargetKind.DefUnit;
    hive.targetIdx[id] = nearUnit;
    return;
  }

  let bestStruct = -1;
  let bestS2 = Infinity;
  for (let i = 0; i < ds.activeCount; i++) {
    const sid = ds.activeList[i];
    const dx = ds.x[sid] - ux;
    const dy = ds.y[sid] - uy;
    const d2 = dx * dx + dy * dy;
    const reach = engageRange + ds.footprint[sid] * TILE_SIZE * 0.5;
    if (d2 <= reach * reach && d2 < bestS2) {
      bestS2 = d2;
      bestStruct = sid;
    }
  }
  if (bestStruct !== -1) {
    hive.targetKind[id] = TargetKind.DefStruct;
    hive.targetIdx[id] = bestStruct;
  } else {
    hive.targetKind[id] = TargetKind.None;
    hive.targetIdx[id] = -1;
  }
}

/**
 * Finds the densest ground Hive spatial hash cell within Mortar annulus [minRange, maxRange].
 */
const MORTAR_TARGET_SCRATCH = new Float32Array(2);

function findMortarTarget(
  world: SimWorld,
  sx: number,
  sy: number,
  minRange: number,
  maxRange: number,
): boolean {
  const hive = world.hive;
  const hash = world.hiveHash;
  const minR2 = minRange * minRange;
  const maxR2 = maxRange * maxRange;

  const minCx = Math.max(0, Math.floor((sx - maxRange) * INV_HASH));
  const maxCx = Math.min(HASH_W - 1, Math.floor((sx + maxRange) * INV_HASH));
  const minCy = Math.max(0, Math.floor((sy - maxRange) * INV_HASH));
  const maxCy = Math.min(HASH_H - 1, Math.floor((sy + maxRange) * INV_HASH));

  const cellStart = hash.cellStart;
  const cellCount = hash.cellCount;
  const sorted = hash.sortedIds;

  let bestScore = 0;
  let bestX = 0;
  let bestY = 0;

  for (let cy = minCy; cy <= maxCy; cy++) {
    const wy = (cy + 0.5) * HASH_CELL_SIZE;
    const dy = wy - sy;
    const dy2 = dy * dy;
    const row = cy * HASH_W;

    for (let cx = minCx; cx <= maxCx; cx++) {
      const cell = row + cx;
      const rawCnt = cellCount[cell];
      if (rawCnt === 0) continue;

      const wx = (cx + 0.5) * HASH_CELL_SIZE;
      const dx = wx - sx;
      const d2 = dx * dx + dy2;
      if (d2 < minR2 || d2 > maxR2) continue;

      // Count targetable ground non-burrowed Hive units
      let groundCnt = 0;
      const start = cellStart[cell];
      const end = start + rawCnt;
      for (let k = start; k < end; k++) {
        const hid = sorted[k];
        if (hive.alive[hid] === 0) continue;
        const s = hive.strain[hid];
        if (s === StrainId.Murmur) continue;
        if (s === StrainId.Delver && hive.state[hid] === HiveUnitState.Burrowed) continue;
        groundCnt++;
      }

      if (groundCnt > bestScore) {
        bestScore = groundCnt;
        bestX = wx;
        bestY = wy;
      }
    }
  }

  if (bestScore > 0) {
    MORTAR_TARGET_SCRATCH[0] = bestX;
    MORTAR_TARGET_SCRATCH[1] = bestY;
    return true;
  }

  // Fallback: target any Hive structure inside [minRange, maxRange]
  const hs = world.hiveStructs;
  for (let i = 0; i < hs.activeCount; i++) {
    const id = hs.activeList[i];
    const dx = hs.x[id] - sx;
    const dy = hs.y[id] - sy;
    const d2 = dx * dx + dy * dy;
    if (d2 >= minR2 && d2 <= maxR2) {
      MORTAR_TARGET_SCRATCH[0] = hs.x[id];
      MORTAR_TARGET_SCRATCH[1] = hs.y[id];
      return true;
    }
  }
  return false;
}

/**
 * Finds nearest alive Hive structure within maxRange of (wx, wy).
 */
function findNearestHiveStructInRange(
  world: SimWorld,
  wx: number,
  wy: number,
  maxRange: number,
): number {
  const hs = world.hiveStructs;
  let bestId = -1;
  let bestD2 = Infinity;
  for (let i = 0; i < hs.activeCount; i++) {
    const id = hs.activeList[i];
    const reach = maxRange + hs.footprint[id] * TILE_SIZE * 0.5;
    const dx = hs.x[id] - wx;
    const dy = hs.y[id] - wy;
    const d2 = dx * dx + dy * dy;
    if (d2 <= reach * reach && d2 < bestD2) {
      bestD2 = d2;
      bestId = id;
    }
  }
  return bestId;
}

/**
 * Runs one full fixed-step combat tick:
 * - Shield Mast & Cantor Dirge auras
 * - Cooldown / frenzy / corrode / hitFlash decay + Bloom regen
 * - Hive unit target scans & strain-specific attacks
 * - Defender structure attacks (Redoubt, Mortar, Flak, Glasslance w/ Mirror Scales reflection)
 * - Defender unit attacks (Militia, Torch Trooper 60° cone + Bloom burn)
 * - Ballistic projectile advancement & detonation (MortarShell, ScorchMissile)
 */
export function stepCombat(world: SimWorld): void {
  const hive = world.hive;
  const du = world.defUnits;
  const ds = world.defStructs;
  const hs = world.hiveStructs;
  const bloom = world.bloom;
  const tick = world.tick;

  // 1. Update Shield Mast and Cantor Dirge auras
  updateCombatAuras(world);

  // 2. Decay timers & Bloom regeneration for Hive units
  const regenRate = ECONOMY_CONFIG.bloomRegenPerSec * DT;
  for (let i = 0; i < hive.activeCount; i++) {
    const id = hive.activeList[i];
    if (hive.attackCd[id] > 0) {
      const next = hive.attackCd[id] - DT;
      hive.attackCd[id] = next > 0 ? next : 0;
    }
    if (hive.frenzyTimer[id] > 0) {
      const next = hive.frenzyTimer[id] - DT;
      hive.frenzyTimer[id] = next > 0 ? next : 0;
    }
    if (hive.armorModTimer[id] > 0) {
      const next = hive.armorModTimer[id] - DT;
      if (next <= 0) {
        hive.armorModTimer[id] = 0;
        hive.armorMod[id] = 0;
      } else {
        hive.armorModTimer[id] = next;
      }
    }
    if (hive.hitFlash[id] > 0) {
      const next = hive.hitFlash[id] - DT;
      hive.hitFlash[id] = next > 0 ? next : 0;
    }

    // Bloom regeneration (+2% maxHp/s on Bloom)
    const hp = hive.hp[id];
    const maxHp = hive.maxHp[id];
    if (hp < maxHp) {
      const tx = Math.max(0, Math.min(MAP_W - 1, (hive.x[id] * INV_TILE) | 0));
      const ty = Math.max(0, Math.min(MAP_H - 1, (hive.y[id] * INV_TILE) | 0));
      if (bloom[ty * MAP_W + tx] >= BLOOM_THRESHOLD) {
        const healed = hp + maxHp * regenRate;
        hive.hp[id] = healed > maxHp ? maxHp : healed;
      }
    }
  }

  // Decay timers for Defender units
  for (let i = 0; i < du.activeCount; i++) {
    const id = du.activeList[i];
    if (du.attackCd[id] > 0) {
      const next = du.attackCd[id] - DT;
      du.attackCd[id] = next > 0 ? next : 0;
    }
    if (du.armorModTimer[id] > 0) {
      const next = du.armorModTimer[id] - DT;
      if (next <= 0) {
        du.armorModTimer[id] = 0;
        du.armorMod[id] = 0;
      } else {
        du.armorModTimer[id] = next;
      }
    }
    if (du.hitFlash[id] > 0) {
      const next = du.hitFlash[id] - DT;
      du.hitFlash[id] = next > 0 ? next : 0;
    }
  }

  // Decay timers for Defender structures
  for (let i = 0; i < ds.activeCount; i++) {
    const sid = ds.activeList[i];
    if (ds.attackCd[sid] > 0) {
      const next = ds.attackCd[sid] - DT;
      ds.attackCd[sid] = next > 0 ? next : 0;
    }
    if (ds.armorModTimer[sid] > 0) {
      const next = ds.armorModTimer[sid] - DT;
      if (next <= 0) {
        ds.armorModTimer[sid] = 0;
        ds.armorMod[sid] = 0;
      } else {
        ds.armorModTimer[sid] = next;
      }
    }
    if (ds.hitFlash[sid] > 0) {
      const next = ds.hitFlash[sid] - DT;
      ds.hitFlash[sid] = next > 0 ? next : 0;
    }
  }

  // 3. Hive Unit Target Acquisition (staggered 1-in-4) & Attacks
  for (let i = 0; i < hive.activeCount; i++) {
    const id = hive.activeList[i];
    const strain = hive.strain[id] as StrainType;
    if (strain === StrainId.Cantor) continue;
    if (strain === StrainId.Delver && hive.state[id] === HiveUnitState.Burrowed) continue;

    // Validate existing target or refresh on staggered 4-tick cadence
    const curTk = hive.targetKind[id];
    const curTi = hive.targetIdx[id];
    const targetDead =
      curTk === TargetKind.None ||
      curTi < 0 ||
      (curTk === TargetKind.DefUnit && du.alive[curTi] === 0) ||
      (curTk === TargetKind.DefStruct && ds.alive[curTi] === 0);

    if (targetDead || ((id + tick) & 3) === 0) {
      acquireHiveTarget(world, id);
    }

    if (hive.attackCd[id] > 0) continue;

    const tk = hive.targetKind[id];
    const ti = hive.targetIdx[id];
    if (tk === TargetKind.None || ti < 0) continue;

    const sDef = STRAINS[strain];
    const ux = hive.x[id];
    const uy = hive.y[id];
    const isRetcher = strain === StrainId.Retcher;
    const isScythejaw = strain === StrainId.Scythejaw;
    const isMurmur = strain === StrainId.Murmur;
    const cd =
      hive.frenzyTimer[id] > 0 ? sDef.cooldown / FRENZY_ATTACK_RATE_MULT : sDef.cooldown;

    if (tk === TargetKind.DefUnit && du.alive[ti] === 1) {
      const tx = du.x[ti];
      const ty = du.y[ti];
      const reach = sDef.range + sDef.radius + DEF_UNITS[du.kind[ti] as DefUnitType].radius;
      const dx = tx - ux;
      const dy = ty - uy;
      if (dx * dx + dy * dy <= reach * reach) {
        hive.attackCd[id] = cd;
        hive.rot[id] = Math.atan2(dy, dx);

        let firstDive = false;
        if (isMurmur) {
          const tKey = (TargetKind.DefUnit << 16) | ti;
          if (hive.lastTargetIdx[id] !== tKey) {
            hive.lastTargetIdx[id] = tKey;
            hive.hasDived[id] = 1;
            firstDive = true;
          }
        }

        applyDamageToDefUnit(world, ti, sDef.damage, isRetcher, firstDive);

        if (world.events.count < 1500) {
          world.events.push(
            isRetcher ? VisualEventKind.AcidSpit : VisualEventKind.HiveBite,
            ux,
            uy,
            tx,
            ty,
            1,
            isRetcher ? 0xd7ff3aff : 0xffc2ddff,
          );
        }
      }
    } else if (tk === TargetKind.DefStruct && ds.alive[ti] === 1) {
      const tx = ds.x[ti];
      const ty = ds.y[ti];
      const structRad = ds.footprint[ti] * TILE_SIZE * 0.5;
      const reach = sDef.range + sDef.radius + structRad + 6;
      const dx = tx - ux;
      const dy = ty - uy;
      if (dx * dx + dy * dy <= reach * reach) {
        hive.attackCd[id] = cd;
        hive.rot[id] = Math.atan2(dy, dx);

        let firstDive = false;
        if (isMurmur) {
          const tKey = (TargetKind.DefStruct << 16) | ti;
          if (hive.lastTargetIdx[id] !== tKey) {
            hive.lastTargetIdx[id] = tKey;
            hive.hasDived[id] = 1;
            firstDive = true;
          }
        }

        applyDamageToDefStruct(world, ti, sDef.damage, isScythejaw, isRetcher, firstDive);

        if (world.events.count < 1500) {
          world.events.push(
            isRetcher ? VisualEventKind.AcidSpit : VisualEventKind.HiveBite,
            ux,
            uy,
            tx,
            ty,
            1,
            isRetcher ? 0xd7ff3aff : 0xffc2ddff,
          );
        }
      }
    }
  }

  // 4. Defender Structure Attacks (reverse iterate so Glasslance reflection self-kill is safe)
  const highAlertMult =
    world.alarm >= ECONOMY_CONFIG.highAlertThreshold ? ECONOMY_CONFIG.highAlertFireRateMult : 1.0;
  const dirgeMult = 1 - (STRAINS[StrainId.Cantor].dirgeSlow ?? 0.4); // 0.6x

  for (let i = ds.activeCount - 1; i >= 0; i--) {
    const sid = ds.activeList[i];
    if (ds.attackCd[sid] > 0) continue;

    const kind = ds.kind[sid] as DefStructType;
    const dDef = DEF_STRUCTURES[kind];
    if (dDef.damage <= 0 || dDef.cooldown <= 0) continue;

    const sx = ds.x[sid];
    const sy = ds.y[sid];
    const fireRateMult = highAlertMult * (world.defStructDirge[sid] > 0 ? dirgeMult : 1.0);
    const cd = dDef.cooldown / fireRateMult;

    if (kind === DefStructId.Redoubt) {
      const targetId = world.hiveHash.queryNearest(
        sx,
        sy,
        dDef.range,
        hive.x,
        hive.y,
        (hid) => hive.alive[hid] === 1 && !(hive.strain[hid] === StrainId.Delver && hive.state[hid] === HiveUnitState.Burrowed),
      );
      if (targetId !== -1) {
        const tx = hive.x[targetId];
        const ty = hive.y[targetId];
        ds.aimAngle[sid] = Math.atan2(ty - sy, tx - sx);
        ds.attackCd[sid] = cd;
        applyDamageToHive(world, targetId, dDef.damage, DamageType.Kinetic, true);
        if (world.events.count < 2500) {
          world.events.push(VisualEventKind.Tracer, sx, sy, tx, ty, 1, 0xfff6d5ff);
        }
      } else {
        const hsId = findNearestHiveStructInRange(world, sx, sy, dDef.range);
        if (hsId !== -1) {
          const tx = hs.x[hsId];
          const ty = hs.y[hsId];
          ds.aimAngle[sid] = Math.atan2(ty - sy, tx - sx);
          ds.attackCd[sid] = cd;
          applyDamageToHiveStruct(world, hsId, dDef.damage, DamageType.Kinetic);
          if (world.events.count < 2500) {
            world.events.push(VisualEventKind.Tracer, sx, sy, tx, ty, 1, 0xfff6d5ff);
          }
        }
      }
    } else if (kind === DefStructId.Mortar) {
      const minR = dDef.minRange ?? 80;
      if (findMortarTarget(world, sx, sy, minR, dDef.range)) {
        const tx = MORTAR_TARGET_SCRATCH[0];
        const ty = MORTAR_TARGET_SCRATCH[1];
        ds.aimAngle[sid] = Math.atan2(ty - sy, tx - sx);
        ds.attackCd[sid] = cd;
        world.projectiles.spawn(
          ProjectileKind.MortarShell,
          sx,
          sy,
          tx,
          ty,
          MORTAR_WARNING_SEC,
          dDef.splashRadius ?? 40,
          dDef.damage,
          DamageType.Explosive,
          sid,
        );
        if (world.events.count < 2500) {
          world.events.push(VisualEventKind.MuzzleFlash, sx, sy, tx, ty, 1.5, 0xffb020ff);
        }
      }
    } else if (kind === DefStructId.Flak) {
      // Air-only explosive burst (r30 splash on Murmurs only)
      const targetId = world.hiveHash.queryNearest(
        sx,
        sy,
        dDef.range,
        hive.x,
        hive.y,
        (hid) => hive.alive[hid] === 1 && hive.strain[hid] === StrainId.Murmur,
      );
      if (targetId !== -1) {
        const tx = hive.x[targetId];
        const ty = hive.y[targetId];
        ds.aimAngle[sid] = Math.atan2(ty - sy, tx - sx);
        ds.attackCd[sid] = cd;

        const splash = dDef.splashRadius ?? 30;
        const splash2 = splash * splash;
        const minCx = Math.max(0, Math.floor((tx - splash) * INV_HASH));
        const maxCx = Math.min(HASH_W - 1, Math.floor((tx + splash) * INV_HASH));
        const minCy = Math.max(0, Math.floor((ty - splash) * INV_HASH));
        const maxCy = Math.min(HASH_H - 1, Math.floor((ty + splash) * INV_HASH));
        const cStart = world.hiveHash.cellStart;
        const cCount = world.hiveHash.cellCount;
        const sorted = world.hiveHash.sortedIds;

        for (let cy = minCy; cy <= maxCy; cy++) {
          const row = cy * HASH_W;
          for (let cx = minCx; cx <= maxCx; cx++) {
            const cell = row + cx;
            const cnt = cCount[cell];
            if (cnt === 0) continue;
            const start = cStart[cell];
            const end = start + cnt;
            for (let k = start; k < end; k++) {
              const hid = sorted[k];
              if (hive.alive[hid] === 0 || hive.strain[hid] !== StrainId.Murmur) continue;
              const dx = hive.x[hid] - tx;
              const dy = hive.y[hid] - ty;
              if (dx * dx + dy * dy <= splash2) {
                applyDamageToHive(world, hid, dDef.damage, DamageType.Explosive, true);
              }
            }
          }
        }

        if (world.events.count < 2500) {
          world.events.push(VisualEventKind.FlakBurst, tx, ty, sx, sy, splash, 0xffd15cff);
        }
      }
    } else if (kind === DefStructId.Glasslance) {
      const beamLen = dDef.beamLength ?? dDef.range; // 320
      const nearestHive = world.hiveHash.queryNearest(
        sx,
        sy,
        beamLen,
        hive.x,
        hive.y,
        (hid) => hive.alive[hid] === 1 && !(hive.strain[hid] === StrainId.Delver && hive.state[hid] === HiveUnitState.Burrowed),
      );
      const nearestStruct = nearestHive === -1 ? findNearestHiveStructInRange(world, sx, sy, beamLen) : -1;
      if (nearestHive === -1 && nearestStruct === -1) continue;

      // Evaluate 16 evenly spaced angles to find the densest piercing beam line
      const minCx = Math.max(0, Math.floor((sx - beamLen) * INV_HASH));
      const maxCx = Math.min(HASH_W - 1, Math.floor((sx + beamLen) * INV_HASH));
      const minCy = Math.max(0, Math.floor((sy - beamLen) * INV_HASH));
      const maxCy = Math.min(HASH_H - 1, Math.floor((sy + beamLen) * INV_HASH));
      const cStart = world.hiveHash.cellStart;
      const cCount = world.hiveHash.cellCount;
      const sorted = world.hiveHash.sortedIds;

      let bestCos = 1;
      let bestSin = 0;
      let bestCount = 0;

      for (let a = 0; a < GLASSLANCE_SAMPLE_ANGLES; a++) {
        const ca = LANCE_COS[a];
        const sa = LANCE_SIN[a];
        let hits = 0;

        for (let cy = minCy; cy <= maxCy; cy++) {
          const row = cy * HASH_W;
          for (let cx = minCx; cx <= maxCx; cx++) {
            const cell = row + cx;
            const cnt = cCount[cell];
            if (cnt === 0) continue;
            const start = cStart[cell];
            const end = start + cnt;
            for (let k = start; k < end; k++) {
              const hid = sorted[k];
              if (hive.alive[hid] === 0) continue;
              if (hive.strain[hid] === StrainId.Delver && hive.state[hid] === HiveUnitState.Burrowed) {
                continue;
              }
              const rx = hive.x[hid] - sx;
              const ry = hive.y[hid] - sy;
              const proj = rx * ca + ry * sa;
              if (proj < 0 || proj > beamLen) continue;
              const perp = Math.abs(rx * -sa + ry * ca);
              if (perp <= BEAM_HALF_WIDTH) hits++;
            }
          }
        }

        if (hits > bestCount) {
          bestCount = hits;
          bestCos = ca;
          bestSin = sa;
        }
      }

      // If no fixed 16-angle ray intersected an isolated target, aim directly at nearest target
      if (bestCount === 0) {
        const tx = nearestHive !== -1 ? hive.x[nearestHive] : hs.x[nearestStruct];
        const ty = nearestHive !== -1 ? hive.y[nearestHive] : hs.y[nearestStruct];
        const dist = Math.hypot(tx - sx, ty - sy);
        if (dist > 0.1) {
          bestCos = (tx - sx) / dist;
          bestSin = (ty - sy) / dist;
        }
      }

      ds.aimAngle[sid] = Math.atan2(bestSin, bestCos);
      ds.attackCd[sid] = cd;

      // Apply piercing energy beam damage to every Hive unit & structure along the 320px line
      let hitUnits = 0;
      for (let cy = minCy; cy <= maxCy; cy++) {
        const row = cy * HASH_W;
        for (let cx = minCx; cx <= maxCx; cx++) {
          const cell = row + cx;
          const cnt = cCount[cell];
          if (cnt === 0) continue;
          const start = cStart[cell];
          const end = start + cnt;
          for (let k = start; k < end; k++) {
            const hid = sorted[k];
            if (hive.alive[hid] === 0) continue;
            if (hive.strain[hid] === StrainId.Delver && hive.state[hid] === HiveUnitState.Burrowed) {
              continue;
            }
            const rx = hive.x[hid] - sx;
            const ry = hive.y[hid] - sy;
            const proj = rx * bestCos + ry * bestSin;
            if (proj < 0 || proj > beamLen) continue;
            const perp = Math.abs(rx * -bestSin + ry * bestCos);
            if (perp <= BEAM_HALF_WIDTH) {
              applyDamageToHive(world, hid, dDef.damage, DamageType.Energy, true);
              hitUnits++;
            }
          }
        }
      }

      for (let h = hs.activeCount - 1; h >= 0; h--) {
        const hsid = hs.activeList[h];
        const rx = hs.x[hsid] - sx;
        const ry = hs.y[hsid] - sy;
        const proj = rx * bestCos + ry * bestSin;
        const pad = hs.footprint[hsid] * TILE_SIZE * 0.5;
        if (proj < -pad || proj > beamLen + pad) continue;
        const perp = Math.abs(rx * -bestSin + ry * bestCos);
        if (perp <= BEAM_HALF_WIDTH + pad) {
          applyDamageToHiveStruct(world, hsid, dDef.damage, DamageType.Energy);
        }
      }

      const endX = sx + bestCos * beamLen;
      const endY = sy + bestSin * beamLen;
      if (world.events.count < 2500) {
        world.events.push(VisualEventKind.GlassBeam, sx, sy, endX, endY, 1, 0x7fd4ffff);
      }

      // Mirror Scales Rank III: reflects 10% of beam damage back onto the Glasslance
      const reflectFrac = getEnergyReflectFraction(world);
      if (reflectFrac > 0 && hitUnits > 0) {
        const reflected = Math.min(160, dDef.damage * reflectFrac * hitUnits);
        applyDamageToDefStruct(world, sid, reflected, false, false, false);
      }
    }
  }

  // 5. Defender Unit Attacks (Militia kinetic, Torch Trooper 60° thermal cone + Bloom burn)
  for (let i = 0; i < du.activeCount; i++) {
    const did = du.activeList[i];
    if (du.attackCd[did] > 0) continue;

    const kind = du.kind[did] as DefUnitType;
    if (kind === DefUnitId.Gracer) continue;

    const uDef = DEF_UNITS[kind];
    const ux = du.x[did];
    const uy = du.y[did];
    const fireRateMult = highAlertMult * (world.defUnitDirge[did] > 0 ? dirgeMult : 1.0);
    const cd = uDef.cooldown / fireRateMult;

    if (kind === DefUnitId.Militia) {
      const targetId = world.hiveHash.queryNearest(
        ux,
        uy,
        uDef.range,
        hive.x,
        hive.y,
        (hid) => hive.alive[hid] === 1 && !(hive.strain[hid] === StrainId.Delver && hive.state[hid] === HiveUnitState.Burrowed),
      );
      if (targetId !== -1) {
        const tx = hive.x[targetId];
        const ty = hive.y[targetId];
        du.rot[did] = Math.atan2(ty - uy, tx - ux);
        du.attackCd[did] = cd;
        applyDamageToHive(world, targetId, uDef.damage, DamageType.Kinetic, true);
        if (world.events.count < 2500) {
          world.events.push(VisualEventKind.Tracer, ux, uy, tx, ty, 1, 0xfff6d5ff);
        }
      } else {
        const hsId = findNearestHiveStructInRange(world, ux, uy, uDef.range);
        if (hsId !== -1) {
          const tx = hs.x[hsId];
          const ty = hs.y[hsId];
          du.rot[did] = Math.atan2(ty - uy, tx - ux);
          du.attackCd[did] = cd;
          applyDamageToHiveStruct(world, hsId, uDef.damage, DamageType.Kinetic);
          if (world.events.count < 2500) {
            world.events.push(VisualEventKind.Tracer, ux, uy, tx, ty, 1, 0xfff6d5ff);
          }
        }
      }
    } else if (kind === DefUnitId.TorchTrooper) {
      const range = uDef.range; // 70
      const targetId = world.hiveHash.queryNearest(
        ux,
        uy,
        range,
        hive.x,
        hive.y,
        (hid) => hive.alive[hid] === 1 && !(hive.strain[hid] === StrainId.Delver && hive.state[hid] === HiveUnitState.Burrowed),
      );
      const hsId = targetId === -1 ? findNearestHiveStructInRange(world, ux, uy, range) : -1;

      let aimX = 0;
      let aimY = 0;
      let firing = false;

      if (targetId !== -1) {
        aimX = hive.x[targetId];
        aimY = hive.y[targetId];
        firing = true;
      } else if (hsId !== -1) {
        aimX = hs.x[hsId];
        aimY = hs.y[hsId];
        firing = true;
      } else if (du.state[did] === DefUnitState.BurnBloom) {
        const btx = du.targetX[did];
        const bty = du.targetY[did];
        const dx = btx - ux;
        const dy = bty - uy;
        if (dx * dx + dy * dy <= (range + 16) * (range + 16)) {
          const tx = Math.max(0, Math.min(MAP_W - 1, (btx * INV_TILE) | 0));
          const ty = Math.max(0, Math.min(MAP_H - 1, (bty * INV_TILE) | 0));
          if (bloom[ty * MAP_W + tx] >= BLOOM_THRESHOLD) {
            aimX = btx;
            aimY = bty;
            firing = true;
          }
        }
      }

      if (firing) {
        const adx = aimX - ux;
        const ady = aimY - uy;
        const dist = Math.hypot(adx, ady);
        const fx = dist > 0.1 ? adx / dist : Math.cos(du.rot[did]);
        const fy = dist > 0.1 ? ady / dist : Math.sin(du.rot[did]);
        du.rot[did] = Math.atan2(fy, fx);
        du.attackCd[did] = cd;

        // Damage ALL non-burrowed Hive units inside the 60-degree cone
        const rangeSq = range * range;
        const minCx = Math.max(0, Math.floor((ux - range) * INV_HASH));
        const maxCx = Math.min(HASH_W - 1, Math.floor((ux + range) * INV_HASH));
        const minCy = Math.max(0, Math.floor((uy - range) * INV_HASH));
        const maxCy = Math.min(HASH_H - 1, Math.floor((uy + range) * INV_HASH));
        const cStart = world.hiveHash.cellStart;
        const cCount = world.hiveHash.cellCount;
        const sorted = world.hiveHash.sortedIds;

        for (let cy = minCy; cy <= maxCy; cy++) {
          const row = cy * HASH_W;
          for (let cx = minCx; cx <= maxCx; cx++) {
            const cell = row + cx;
            const cnt = cCount[cell];
            if (cnt === 0) continue;
            const start = cStart[cell];
            const end = start + cnt;
            for (let k = start; k < end; k++) {
              const hid = sorted[k];
              if (hive.alive[hid] === 0) continue;
              if (hive.strain[hid] === StrainId.Delver && hive.state[hid] === HiveUnitState.Burrowed) {
                continue;
              }
              const rx = hive.x[hid] - ux;
              const ry = hive.y[hid] - uy;
              const d2 = rx * rx + ry * ry;
              if (d2 > rangeSq) continue;
              if (d2 <= 16 || rx * fx + ry * fy >= Math.sqrt(d2) * COS_30_DEG) {
                applyDamageToHive(world, hid, uDef.damage, DamageType.Thermal, true);
              }
            }
          }
        }

        // Also damage Hive structures caught in flame cone
        if (hsId !== -1) {
          applyDamageToHiveStruct(world, hsId, uDef.damage, DamageType.Thermal);
        }

        // Burn Bloom along the flame cone
        burnBloomAt(world, ux + fx * 38, uy + fy * 38, 34, 48);

        if (world.events.count < 2500) {
          world.events.push(
            VisualEventKind.FlameCone,
            ux,
            uy,
            ux + fx * range,
            uy + fy * range,
            1,
            0xff7a1aff,
          );
        }
      }
    }
  }

  // 6. Ballistic Projectiles Update & Impact (MortarShell & ScorchMissile)
  const proj = world.projectiles;
  for (let i = proj.activeCount - 1; i >= 0; i--) {
    const pid = proj.activeList[i];
    const kind = proj.kind[pid];
    if (kind === ProjectileKind.SeedCyst) continue;

    const nextP = proj.progress[pid] + DT / proj.duration[pid];
    proj.progress[pid] = nextP;
    const clampedP = nextP > 1 ? 1 : nextP;
    proj.x[pid] = proj.startX[pid] + (proj.targetX[pid] - proj.startX[pid]) * clampedP;
    proj.y[pid] = proj.startY[pid] + (proj.targetY[pid] - proj.startY[pid]) * clampedP;

    if (nextP >= 1) {
      const tx = proj.targetX[pid];
      const ty = proj.targetY[pid];
      const rad = proj.radius[pid];
      const dmg = proj.damage[pid];
      const radSq = rad * rad;

      const minCx = Math.max(0, Math.floor((tx - rad) * INV_HASH));
      const maxCx = Math.min(HASH_W - 1, Math.floor((tx + rad) * INV_HASH));
      const minCy = Math.max(0, Math.floor((ty - rad) * INV_HASH));
      const maxCy = Math.min(HASH_H - 1, Math.floor((ty + rad) * INV_HASH));
      const cStart = world.hiveHash.cellStart;
      const cCount = world.hiveHash.cellCount;
      const sorted = world.hiveHash.sortedIds;

      if (kind === ProjectileKind.MortarShell) {
        for (let cy = minCy; cy <= maxCy; cy++) {
          const row = cy * HASH_W;
          for (let cx = minCx; cx <= maxCx; cx++) {
            const cell = row + cx;
            const cnt = cCount[cell];
            if (cnt === 0) continue;
            const start = cStart[cell];
            const end = start + cnt;
            for (let k = start; k < end; k++) {
              const hid = sorted[k];
              if (hive.alive[hid] === 0) continue;
              if (hive.strain[hid] === StrainId.Murmur) continue;
              if (hive.strain[hid] === StrainId.Delver && hive.state[hid] === HiveUnitState.Burrowed) {
                continue;
              }
              const dx = hive.x[hid] - tx;
              const dy = hive.y[hid] - ty;
              if (dx * dx + dy * dy <= radSq) {
                applyDamageToHive(world, hid, dmg, DamageType.Explosive, true);
              }
            }
          }
        }

        for (let h = hs.activeCount - 1; h >= 0; h--) {
          const hsid = hs.activeList[h];
          const reach = rad + hs.footprint[hsid] * TILE_SIZE * 0.5;
          const dx = hs.x[hsid] - tx;
          const dy = hs.y[hsid] - ty;
          if (dx * dx + dy * dy <= reach * reach) {
            applyDamageToHiveStruct(world, hsid, dmg, DamageType.Explosive);
          }
        }

        world.events.push(VisualEventKind.MortarExplosion, tx, ty, 0, 0, rad, 0xffb020ff);
      } else if (kind === ProjectileKind.ScorchMissile) {
        for (let cy = minCy; cy <= maxCy; cy++) {
          const row = cy * HASH_W;
          for (let cx = minCx; cx <= maxCx; cx++) {
            const cell = row + cx;
            const cnt = cCount[cell];
            if (cnt === 0) continue;
            const start = cStart[cell];
            const end = start + cnt;
            for (let k = start; k < end; k++) {
              const hid = sorted[k];
              if (hive.alive[hid] === 0) continue;
              if (hive.strain[hid] === StrainId.Delver && hive.state[hid] === HiveUnitState.Burrowed) {
                continue;
              }
              const dx = hive.x[hid] - tx;
              const dy = hive.y[hid] - ty;
              if (dx * dx + dy * dy <= radSq) {
                applyDamageToHive(world, hid, dmg, DamageType.Thermal, true);
              }
            }
          }
        }

        for (let h = hs.activeCount - 1; h >= 0; h--) {
          const hsid = hs.activeList[h];
          const reach = rad + hs.footprint[hsid] * TILE_SIZE * 0.5;
          const dx = hs.x[hsid] - tx;
          const dy = hs.y[hsid] - ty;
          if (dx * dx + dy * dy <= reach * reach) {
            const structDmg = hs.kind[hsid] === HiveStructId.Broodheart ? dmg * 0.25 : dmg;
            applyDamageToHiveStruct(world, hsid, structDmg, DamageType.Thermal);
          }
        }

        scorchArea(world, tx, ty, rad);
        world.events.push(VisualEventKind.ScorchBlast, tx, ty, 0, 0, rad, 0xff7a1aff);
      }

      proj.kill(pid);
    }
  }
}
