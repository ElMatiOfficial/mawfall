import { DEF_STRUCTURES } from '../data/defenders';
import { ECONOMY_CONFIG } from '../data/structures';
import { COMMANDERS, PLANET_HUSH_COMMS, VOICE_LINES } from '../data/text';
import {
  BLOOM_THRESHOLD,
  DamageType,
  DefStructId,
  DefUnitId,
  DT,
  HASH_W,
  HiveStructId,
  MAP_H,
  MAP_W,
  ProjectileKind,
  TILE_SIZE,
} from './constants';
import { spawnDropshipToPad, triggerStrongholdSortie } from './defenderAI';
import type { SimWorld } from './world';

const INV_TILE = 1 / TILE_SIZE;
const SCORCH_TARGET_SCRATCH = new Float32Array(2);

/**
 * Checks whether an Uplink Array structure is covered by the Hive Hush mask.
 */
function isUplinkJammed(world: SimWorld, structId: number): boolean {
  const ds = world.defStructs;
  const hush = world.hushMask;
  const tx0 = ds.tileX[structId];
  const ty0 = ds.tileY[structId];
  const fp = ds.footprint[structId];

  // Check center tile and every footprint tile
  const cx = Math.max(0, Math.min(MAP_W - 1, (ds.x[structId] * INV_TILE) | 0));
  const cy = Math.max(0, Math.min(MAP_H - 1, (ds.y[structId] * INV_TILE) | 0));
  if (hush[cy * MAP_W + cx] > 0) return true;

  const xEnd = Math.min(MAP_W, tx0 + fp);
  const yEnd = Math.min(MAP_H, ty0 + fp);
  for (let ty = Math.max(0, ty0); ty < yEnd; ty++) {
    const row = ty * MAP_W;
    for (let tx = Math.max(0, tx0); tx < xEnd; tx++) {
      if (hush[row + tx] > 0) return true;
    }
  }
  return false;
}

/**
 * Checks whether any defender unit (excluding fauna) or defender structure is within
 * detection range (260 px) of any Hive unit or Hive structure.
 */
function detectFirstContact(world: SimWorld): boolean {
  const range = ECONOMY_CONFIG.alarmDetectRange;
  const rangeSq = range * range;
  const hive = world.hive;
  const hs = world.hiveStructs;
  const ds = world.defStructs;
  const du = world.defUnits;

  // 1. Check defender structures against Hive units (via spatial hash) and Hive structures
  for (let i = 0; i < ds.activeCount; i++) {
    const sid = ds.activeList[i];
    const sx = ds.x[sid];
    const sy = ds.y[sid];
    if (world.hiveHash.queryNearest(sx, sy, range, hive.x, hive.y) !== -1) {
      return true;
    }
    for (let j = 0; j < hs.activeCount; j++) {
      const hid = hs.activeList[j];
      const dx = hs.x[hid] - sx;
      const dy = hs.y[hid] - sy;
      if (dx * dx + dy * dy <= rangeSq) return true;
    }
  }

  // 2. Check non-fauna defender units against Hive units and Hive structures
  for (let i = 0; i < du.activeCount; i++) {
    const did = du.activeList[i];
    if (du.kind[did] === DefUnitId.Gracer) continue;
    const ux = du.x[did];
    const uy = du.y[did];
    if (world.hiveHash.queryNearest(ux, uy, range, hive.x, hive.y) !== -1) {
      return true;
    }
    for (let j = 0; j < hs.activeCount; j++) {
      const hid = hs.activeList[j];
      const dx = hs.x[hid] - ux;
      const dy = hs.y[hid] - uy;
      if (dx * dx + dy * dy <= rangeSq) return true;
    }
  }

  return false;
}

/**
 * Finds the densest Bloom + Swarm cluster within 900 px of a Scorch Silo
 * (or anywhere on the map if none lies within 900 px). Writes result to SCORCH_TARGET_SCRATCH.
 */
function findScorchTarget(world: SimWorld, siloX: number, siloY: number): boolean {
  const bloom = world.bloom;
  const cellCount = world.hiveHash.cellCount;
  const maxRange = DEF_STRUCTURES[DefStructId.ScorchSilo].range;
  const maxRangeSq = maxRange * maxRange;

  // Locate Broodheart so cross-map Scorch targets advancing Bloom/armies rather than sniping the home core
  let broodX = -10000;
  let broodY = -10000;
  const hs = world.hiveStructs;
  for (let i = 0; i < hs.activeCount; i++) {
    const id = hs.activeList[i];
    if (hs.kind[id] === HiveStructId.Broodheart) {
      broodX = hs.x[id];
      broodY = hs.y[id];
      break;
    }
  }
  const broodSafeSq = 240 * 240;

  const gridW = MAP_W >> 2; // 64 blocks of 4x4 tiles (64x64 px)
  const gridH = MAP_H >> 2; // 40 blocks

  let bestInScore = 0;
  let bestInX = 0;
  let bestInY = 0;

  let bestGlobalScore = 0;
  let bestGlobalX = 0;
  let bestGlobalY = 0;

  let bestFallbackScore = 0;
  let bestFallbackX = 0;
  let bestFallbackY = 0;

  for (let gy = 0; gy < gridH; gy++) {
    const baseTy = gy << 2;
    const baseHy = gy << 1;
    const wy = (baseTy + 2) * TILE_SIZE;
    const dy = wy - siloY;
    const dy2 = dy * dy;

    for (let gx = 0; gx < gridW; gx++) {
      const baseTx = gx << 2;
      const baseHx = gx << 1;

      // Count Hive units in the 2x2 spatial hash cells covering this 4x4 tile block
      const hRow0 = baseHy * HASH_W + baseHx;
      const hRow1 = (baseHy + 1) * HASH_W + baseHx;
      const units =
        cellCount[hRow0] + cellCount[hRow0 + 1] + cellCount[hRow1] + cellCount[hRow1 + 1];

      // Count Bloom tiles in this 4x4 block
      let bloomTiles = 0;
      for (let oy = 0; oy < 4; oy++) {
        const row = (baseTy + oy) * MAP_W + baseTx;
        if (bloom[row] >= BLOOM_THRESHOLD) bloomTiles++;
        if (bloom[row + 1] >= BLOOM_THRESHOLD) bloomTiles++;
        if (bloom[row + 2] >= BLOOM_THRESHOLD) bloomTiles++;
        if (bloom[row + 3] >= BLOOM_THRESHOLD) bloomTiles++;
      }

      const mass = bloomTiles * 2 + units * 6;
      if (mass <= 0) continue;

      const wx = (baseTx + 2) * TILE_SIZE;
      const dx = wx - siloX;
      const d2 = dx * dx + dy2;

      const bdx = wx - broodX;
      const bdy = wy - broodY;
      const nearBrood = bdx * bdx + bdy * bdy < broodSafeSq;

      if (d2 <= maxRangeSq) {
        const dist = Math.sqrt(d2);
        const weighted = mass * (1.15 - 0.15 * (dist / maxRange));
        if (weighted > bestInScore) {
          bestInScore = weighted;
          bestInX = wx;
          bestInY = wy;
        }
      }

      if (!nearBrood && mass > bestGlobalScore) {
        bestGlobalScore = mass;
        bestGlobalX = wx;
        bestGlobalY = wy;
      } else if (mass > bestFallbackScore) {
        bestFallbackScore = mass;
        bestFallbackX = wx;
        bestFallbackY = wy;
      }
    }
  }

  if (bestInScore > 0) {
    SCORCH_TARGET_SCRATCH[0] = bestInX;
    SCORCH_TARGET_SCRATCH[1] = bestInY;
    return true;
  }
  if (bestGlobalScore > 0) {
    SCORCH_TARGET_SCRATCH[0] = bestGlobalX;
    SCORCH_TARGET_SCRATCH[1] = bestGlobalY;
    return true;
  }
  if (bestFallbackScore > 0) {
    SCORCH_TARGET_SCRATCH[0] = bestFallbackX;
    SCORCH_TARGET_SCRATCH[1] = bestFallbackY;
    return true;
  }

  if (broodX >= 0) {
    SCORCH_TARGET_SCRATCH[0] = broodX;
    SCORCH_TARGET_SCRATCH[1] = broodY;
    return true;
  }
  return false;
}

/**
 * Called whenever a Defender structure is destroyed: triggers first contact if inactive
 * and adds +2% Alarm (clamped to 100).
 */
export function onDefenderStructureDestroyed(world: SimWorld): void {
  if (world.firstContactTick < 0) {
    world.firstContactTick = world.tick;
  }
  world.alarm = Math.min(100, world.alarm + ECONOMY_CONFIG.alarmPerStructDestroyed);
}

/**
 * Runs one fixed-step Alarm & Escalation tick:
 * - Uplink Hush jamming detection & alerts
 * - First-contact trigger (260 px)
 * - Alarm gain (+0.35%/s per un-jammed Uplink) or decay (−0.15%/s when all jammed/destroyed)
 * - 25% High Alert + Sortie 0
 * - 50% Reinforcements (Dropship every 45s per LandingPad while unJammedUplinks > 0) + Sortie 1
 * - 75% Scorch Silos armed + Sortie 2
 * - 100% Scorch Protocol (Silos launch Scorch Missiles every 25s)
 */
export function stepAlarm(world: SimWorld): void {
  const ds = world.defStructs;
  const dsList = ds.activeList;
  const dsCount = ds.activeCount;

  // 1. Evaluate Uplink Hush jamming
  let totalUplinks = 0;
  let unJammedUplinks = 0;

  for (let i = 0; i < dsCount; i++) {
    const sid = dsList[i];
    if (ds.kind[sid] !== DefStructId.Uplink) continue;
    totalUplinks++;

    const nowJammed = isUplinkJammed(world, sid);
    if (nowJammed) {
      if (ds.jammed[sid] === 0) {
        ds.jammed[sid] = 1;
        world.pushFeed('alert', 'UPLINK JAMMED — Hush has silenced the relay.');
        world.pushFeed('hive', VOICE_LINES.hush.hive);
        world.pushFeed('comms', PLANET_HUSH_COMMS[world.planetId], COMMANDERS.relay, true);
      }
    } else {
      ds.jammed[sid] = 0;
      unJammedUplinks++;
    }
  }

  world.totalUplinks = totalUplinks;
  world.unJammedUplinks = unJammedUplinks;

  // 2. First contact detection (staggered slightly? Fast enough to check every tick or every 3 ticks;
  //    checking every tick keeps deterministic tests immediate on tick 1!)
  if (world.firstContactTick < 0) {
    if (world.alarm > 0 || detectFirstContact(world)) {
      world.firstContactTick = world.tick;
    }
  }

  // 3. Alarm gain / decay once alerted
  if (world.firstContactTick >= 0) {
    if (unJammedUplinks > 0) {
      world.alarm = Math.min(
        100,
        world.alarm + ECONOMY_CONFIG.alarmPerUplinkPerSec * unJammedUplinks * DT,
      );
    } else {
      world.alarm = Math.max(0, world.alarm - ECONOMY_CONFIG.alarmDecayPerSec * DT);
    }
  }

  const alarm = world.alarm;

  // 4. Thresholds: 25%, 50%, 75%, 100%
  if (alarm >= ECONOMY_CONFIG.highAlertThreshold) {
    if (!world.highAlertTriggered) {
      world.highAlertTriggered = true;
      world.pushFeed('alert', 'ALARM 25% — HIGH ALERT (+20% defender fire rate)');
    }
    if (!world.sortieTriggered[0]) {
      world.sortieTriggered[0] = true;
      triggerStrongholdSortie(world);
    }
  }

  if (alarm >= ECONOMY_CONFIG.reinforcementsThreshold) {
    if (!world.reinforcementsTriggered) {
      world.reinforcementsTriggered = true;
      world.pushFeed('alert', 'ALARM 50% — ORBITAL REINFORCEMENTS INBOUND');
    }
    if (!world.sortieTriggered[1]) {
      world.sortieTriggered[1] = true;
      triggerStrongholdSortie(world);
    }

    // Dropships spawn every 45s per active LandingPad while at least one Uplink transmits
    if (unJammedUplinks > 0) {
      for (let i = 0; i < dsCount; i++) {
        const sid = dsList[i];
        if (ds.kind[sid] !== DefStructId.LandingPad) continue;
        const nextT = world.landingPadTimers[sid] - DT;
        if (nextT <= 0) {
          world.landingPadTimers[sid] = ECONOMY_CONFIG.dropshipIntervalSec;
          const shipId = spawnDropshipToPad(world, ds.x[sid], ds.y[sid]);
          if (shipId !== -1) {
            world.pushFeed('hive', VOICE_LINES.dropship.hive);
            if (VOICE_LINES.dropship.comms) {
              world.pushFeed('comms', VOICE_LINES.dropship.comms);
            }
          }
        } else {
          world.landingPadTimers[sid] = nextT;
        }
      }
    }
  }

  if (alarm >= ECONOMY_CONFIG.silosArmThreshold) {
    if (!world.silosArmedTriggered) {
      world.silosArmedTriggered = true;
      world.pushFeed('alert', 'ALARM 75% — SCORCH SILOS ARMED');
    }
    if (!world.sortieTriggered[2]) {
      world.sortieTriggered[2] = true;
      triggerStrongholdSortie(world);
    }
  }

  if (alarm >= ECONOMY_CONFIG.scorchThreshold) {
    if (!world.scorchAlertTriggered) {
      world.scorchAlertTriggered = true;
      world.pushFeed('alert', 'ALARM 100% — SCORCH PROTOCOL AUTHORIZED');
      world.pushFeed('hive', VOICE_LINES.scorch.hive);
      if (VOICE_LINES.scorch.comms) {
        world.pushFeed('comms', VOICE_LINES.scorch.comms, COMMANDERS.relay);
      }
    }
  }

  // 5. Scorch Silo countdown & firing
  let minSiloCountdown = Infinity;
  let hasSilos = false;

  for (let i = 0; i < dsCount; i++) {
    const sid = dsList[i];
    if (ds.kind[sid] !== DefStructId.ScorchSilo) continue;
    hasSilos = true;

    if (alarm >= ECONOMY_CONFIG.scorchThreshold) {
      const nextT = ds.siloTimer[sid] - DT;
      if (nextT <= 0) {
        ds.siloTimer[sid] = ECONOMY_CONFIG.siloFireIntervalSec;
        if (findScorchTarget(world, ds.x[sid], ds.y[sid])) {
          world.projectiles.spawn(
            ProjectileKind.ScorchMissile,
            ds.x[sid],
            ds.y[sid],
            SCORCH_TARGET_SCRATCH[0],
            SCORCH_TARGET_SCRATCH[1],
            2.0,
            ECONOMY_CONFIG.siloBlastRadius,
            ECONOMY_CONFIG.siloBlastDamage,
            DamageType.Thermal,
            sid,
          );
          world.pushFeed('alert', 'SCORCH MISSILE LAUNCHED — IMPACT IMMINENT');
        }
      } else {
        ds.siloTimer[sid] = nextT;
      }
      if (ds.siloTimer[sid] < minSiloCountdown) {
        minSiloCountdown = ds.siloTimer[sid];
      }
    } else if (alarm >= ECONOMY_CONFIG.silosArmThreshold) {
      const estTo100 =
        unJammedUplinks > 0
          ? (100 - alarm) / (ECONOMY_CONFIG.alarmPerUplinkPerSec * unJammedUplinks)
          : 999;
      if (estTo100 < minSiloCountdown) {
        minSiloCountdown = estTo100;
      }
    }
  }

  world.siloCountdownSec =
    hasSilos && alarm >= ECONOMY_CONFIG.silosArmThreshold && minSiloCountdown < Infinity
      ? minSiloCountdown
      : -1;
}
