import { FRENZY_SPEED_MULT, STRAINS } from '../data/strains';
import { ECONOMY_CONFIG } from '../data/structures';
import { getColdSlowFactor, hasScatterSidestep, recordColdInsight } from './adaptation';
import { eruptDelver } from './combat';
import {
  BLOOM_THRESHOLD,
  DefStructId,
  DT,
  FLOW_IMPASSABLE,
  FLOW_WALL_COST,
  HASH_CELL_SIZE,
  HASH_H,
  HASH_W,
  HiveUnitState,
  MAP_H,
  MAP_W,
  MAX_PROJECTILES,
  MAX_WAVES,
  ProjectileKind,
  STRAIN_COUNT,
  StrainId,
  TILE_SIZE,
  VisualEventKind,
  WORLD_H,
  WORLD_W,
  type StrainType,
  type TerrainType,
} from './constants';
import { TargetKind } from './entities';
import type { FlowFieldEntry } from './flowField';
import type { AutoReleaseThreshold, SimWorld } from './world';

const INV_TILE = 1 / TILE_SIZE;
const INV_HASH = 1 / HASH_CELL_SIZE;
const INV_127 = 1 / 127;

const SEP_RADIUS = 13;
const SEP_RADIUS_SQ = SEP_RADIUS * SEP_RADIUS;
const SEP_STRENGTH = 58;

const AUTO_RELEASE_CYCLE: readonly AutoReleaseThreshold[] = [0, 50, 250, 1000, 5000];

const STRAIN_SPEED = new Float32Array([
  STRAINS[StrainId.Skitterling].speed,
  STRAINS[StrainId.Scythejaw].speed,
  STRAINS[StrainId.Retcher].speed,
  STRAINS[StrainId.Bulwark].speed,
  STRAINS[StrainId.Murmur].speed,
  STRAINS[StrainId.Delver].speed,
  STRAINS[StrainId.Cantor].speed,
]);

const STRAIN_RANGE = new Float32Array([
  STRAINS[StrainId.Skitterling].range,
  STRAINS[StrainId.Scythejaw].range,
  STRAINS[StrainId.Retcher].range,
  STRAINS[StrainId.Bulwark].range,
  STRAINS[StrainId.Murmur].range,
  STRAINS[StrainId.Delver].range,
  STRAINS[StrainId.Cantor].range,
]);

const STRAIN_RADIUS = new Float32Array([
  STRAINS[StrainId.Skitterling].radius,
  STRAINS[StrainId.Scythejaw].radius,
  STRAINS[StrainId.Retcher].radius,
  STRAINS[StrainId.Bulwark].radius,
  STRAINS[StrainId.Murmur].radius,
  STRAINS[StrainId.Delver].radius,
  STRAINS[StrainId.Cantor].radius,
]);

const TERRAIN_CAN_BLOOM = new Uint8Array(16);
for (let t = 0; t < 16; t++) {
  TERRAIN_CAN_BLOOM[t] = (ECONOMY_CONFIG.terrainSpreadMult[t as TerrainType] ?? 0) > 0 ? 1 : 0;
}

// Preallocated zero-allocation hot-loop scratch arrays
const WAVE_SUM_X = new Float64Array(MAX_WAVES);
const WAVE_SUM_Y = new Float64Array(MAX_WAVES);
const WAVE_CNT = new Int32Array(MAX_WAVES);
const WAVE_MIN_SPD = new Float32Array(MAX_WAVES);
const WAVE_FIELDS: (FlowFieldEntry | null)[] = new Array<FlowFieldEntry | null>(MAX_WAVES).fill(null);

const MORTAR_X = new Float32Array(MAX_PROJECTILES);
const MORTAR_Y = new Float32Array(MAX_PROJECTILES);
const MORTAR_R = new Float32Array(MAX_PROJECTILES);

function findNearestPassableTile(world: SimWorld, wx: number, wy: number): [number, number] {
  const cx = Math.max(1, Math.min(MAP_W - 2, Math.floor(wx * INV_TILE)));
  const cy = Math.max(1, Math.min(MAP_H - 2, Math.floor(wy * INV_TILE)));
  if (world.terrainCost[cy * MAP_W + cx] !== FLOW_IMPASSABLE) {
    return [Math.max(16, Math.min(WORLD_W - 16, wx)), Math.max(16, Math.min(WORLD_H - 16, wy))];
  }

  for (let r = 1; r <= 8; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
        const tx = cx + dx;
        const ty = cy + dy;
        if (tx < 1 || tx >= MAP_W - 1 || ty < 1 || ty >= MAP_H - 1) continue;
        if (world.terrainCost[ty * MAP_W + tx] !== FLOW_IMPASSABLE) {
          return [(tx + 0.5) * TILE_SIZE, (ty + 0.5) * TILE_SIZE];
        }
      }
    }
  }
  return [Math.max(16, Math.min(WORLD_W - 16, wx)), Math.max(16, Math.min(WORLD_H - 16, wy))];
}

/**
 * Sets the Hive muster point and updates mustering/recalling units to gather there.
 */
export function setMusterPoint(world: SimWorld, wx: number, wy: number): void {
  const [px, py] = findNearestPassableTile(world, wx, wy);
  world.musterX = px;
  world.musterY = py;

  const hive = world.hive;
  for (let i = 0; i < hive.activeCount; i++) {
    const id = hive.activeList[i];
    const st = hive.state[id];
    if (st === HiveUnitState.Muster || st === HiveUnitState.Recall) {
      hive.targetX[id] = px;
      hive.targetY[id] = py;
    }
  }
}

/**
 * Sets the global Wave Target (snapping to an alive defender structure if specified or clicked)
 * and redirects active waves toward the new target.
 */
export function setWaveTarget(
  world: SimWorld,
  wx: number,
  wy: number,
  structId = -1,
): void {
  const ds = world.defStructs;
  let tx = Math.max(16, Math.min(WORLD_W - 16, wx));
  let ty = Math.max(16, Math.min(WORLD_H - 16, wy));
  let resolvedStruct = -1;

  if (structId >= 0 && structId < ds.capacity && ds.alive[structId] === 1) {
    resolvedStruct = structId;
    tx = ds.x[structId];
    ty = ds.y[structId];
  } else {
    // Check if world point lands on an alive defender structure
    for (let i = 0; i < ds.activeCount; i++) {
      const sid = ds.activeList[i];
      const halfW = ds.footprint[sid] * TILE_SIZE * 0.5 + 6;
      if (Math.abs(ds.x[sid] - tx) <= halfW && Math.abs(ds.y[sid] - ty) <= halfW) {
        resolvedStruct = sid;
        tx = ds.x[sid];
        ty = ds.y[sid];
        break;
      }
    }
  }

  world.targetX = tx;
  world.targetY = ty;
  world.targetStructId = resolvedStruct;
  if (world.phase === 'play') {
    world.playerSetTargetTick = world.tick;
  }

  // Redirect active waves so player can steer live pushes dynamically
  const waves = world.waves;
  for (let w = 1; w < MAX_WAVES; w++) {
    if (waves.active[w] === 0) continue;
    waves.targetX[w] = tx;
    waves.targetY[w] = ty;
    waves.targetStructId[w] = resolvedStruct;
    const dist = Math.hypot(waves.centroidX[w] - tx, waves.centroidY[w] - ty);
    if (dist > ECONOMY_CONFIG.swarmChargeDistancePx) {
      waves.charging[w] = 0;
    }
  }
}

/**
 * Releases all mustered Hive units (or only `strainFilter`) as a new coordinated wave
 * toward the current Wave Target. Returns the number of released units.
 */
export function releaseWave(world: SimWorld, strainFilter?: StrainType): number {
  const hive = world.hive;
  const hList = hive.activeList;
  const hCount = hive.activeCount;

  // Count eligible mustered units first
  let eligible = 0;
  let minGroundSpd = Infinity;

  for (let i = 0; i < hCount; i++) {
    const id = hList[i];
    const st = hive.state[id];
    if (st !== HiveUnitState.Muster && st !== HiveUnitState.Recall) continue;
    const s = hive.strain[id] as StrainType;
    if (strainFilter !== undefined && s !== strainFilter) continue;
    eligible++;
    if (s !== StrainId.Murmur && s !== StrainId.Delver) {
      const spd = STRAIN_SPEED[s];
      if (spd < minGroundSpd) minGroundSpd = spd;
    }
  }

  if (eligible === 0) return 0;

  const waveId = world.waves.createWave(world.targetX, world.targetY, world.targetStructId);
  world.waves.slowestSpeed[waveId] = minGroundSpd < Infinity ? minGroundSpd : 95;
  world.waves.memberCount[waveId] = eligible;
  world.waves.centroidX[waveId] = world.musterX;
  world.waves.centroidY[waveId] = world.musterY;

  for (let i = 0; i < hCount; i++) {
    const id = hList[i];
    const st = hive.state[id];
    if (st !== HiveUnitState.Muster && st !== HiveUnitState.Recall) continue;
    const s = hive.strain[id] as StrainType;
    if (strainFilter !== undefined && s !== strainFilter) continue;

    hive.waveId[id] = waveId;
    hive.targetX[id] = world.targetX;
    hive.targetY[id] = world.targetY;
    hive.targetKind[id] = TargetKind.None;
    hive.targetIdx[id] = -1;

    if (s === StrainId.Delver) {
      hive.state[id] = HiveUnitState.Burrowed;
    } else {
      hive.state[id] = HiveUnitState.March;
    }
  }

  world.lastReleaseCount = eligible;
  world.lastReleaseTick = world.tick;
  world.events.push(
    VisualEventKind.ReleasePulse,
    world.musterX,
    world.musterY,
    world.targetX,
    world.targetY,
    eligible,
    0xff2e88ff,
  );

  return eligible;
}

/**
 * Recalls every active Hive wave back to the muster point.
 */
export function recallAllWaves(world: SimWorld): void {
  const hive = world.hive;
  for (let i = 0; i < hive.activeCount; i++) {
    const id = hive.activeList[i];
    if (hive.state[id] !== HiveUnitState.Muster) {
      hive.state[id] = HiveUnitState.Recall;
      hive.waveId[id] = 0;
      hive.targetKind[id] = TargetKind.None;
      hive.targetIdx[id] = -1;
      hive.targetX[id] = world.musterX;
      hive.targetY[id] = world.musterY;
    }
  }
  world.waves.reset();
}

/**
 * Cycles Auto-Release threshold: Off -> 50 -> 250 -> 1000 -> 5000 -> Off.
 */
export function cycleAutoRelease(world: SimWorld): AutoReleaseThreshold {
  const idx = AUTO_RELEASE_CYCLE.indexOf(world.autoReleaseThreshold);
  const next = AUTO_RELEASE_CYCLE[(idx + 1) % AUTO_RELEASE_CYCLE.length];
  world.autoReleaseThreshold = next;
  return next;
}

/**
 * Directly sets the Auto-Release threshold.
 */
export function setAutoRelease(world: SimWorld, threshold: AutoReleaseThreshold): void {
  world.autoReleaseThreshold = threshold;
}

/**
 * Counts currently mustered (Muster + Recall) Hive units.
 * - 1-arg form: returns `{ total, byStrain }`
 * - 2-arg form (zero-allocation): fills `outByStrain[0..STRAIN_COUNT-1]` and returns `total`.
 */
export function getMusterCounts(world: SimWorld): { total: number; byStrain: Int32Array };
export function getMusterCounts(world: SimWorld, outByStrain: Int32Array): number;
export function getMusterCounts(
  world: SimWorld,
  outByStrain?: Int32Array,
): number | { total: number; byStrain: Int32Array } {
  const counts = outByStrain ?? new Int32Array(STRAIN_COUNT);
  counts.fill(0);
  const hive = world.hive;
  let total = 0;
  for (let i = 0; i < hive.activeCount; i++) {
    const id = hive.activeList[i];
    const st = hive.state[id];
    if (st === HiveUnitState.Muster || st === HiveUnitState.Recall) {
      const s = hive.strain[id];
      if (s < counts.length) counts[s]++;
      total++;
    }
  }
  return outByStrain ? total : { total, byStrain: counts };
}

/**
 * Finds the next retarget defender structure: nearest within 500 px of (refX, refY),
 * else nearest Stronghold anywhere, else nearest defender structure anywhere.
 */
function findNextWaveTargetStruct(world: SimWorld, refX: number, refY: number): number {
  const ds = world.defStructs;
  const maxLocalSq = ECONOMY_CONFIG.retargetStructRangePx * ECONOMY_CONFIG.retargetStructRangePx;

  let bestLocal = -1;
  let bestLocalD2 = maxLocalSq;
  let bestStronghold = -1;
  let bestShD2 = Infinity;
  let bestAny = -1;
  let bestAnyD2 = Infinity;

  for (let i = 0; i < ds.activeCount; i++) {
    const sid = ds.activeList[i];
    const dx = ds.x[sid] - refX;
    const dy = ds.y[sid] - refY;
    const d2 = dx * dx + dy * dy;

    if (d2 <= bestLocalD2) {
      bestLocalD2 = d2;
      bestLocal = sid;
    }
    if (ds.kind[sid] === DefStructId.Stronghold && d2 < bestShD2) {
      bestShD2 = d2;
      bestStronghold = sid;
    }
    if (d2 < bestAnyD2) {
      bestAnyD2 = d2;
      bestAny = sid;
    }
  }

  if (bestLocal !== -1) return bestLocal;
  if (bestStronghold !== -1) return bestStronghold;
  return bestAny;
}

/**
 * Runs one fixed-step Swarm Control & Movement tick:
 * - Auto-release threshold check
 * - Wave centroid, slowest-member speed pacing, Charge transition (250 px), & retargeting
 * - Flow-field steering + 6-neighbor separation + Scatter Reflex Rank II+ shell sidestepping
 * - Bloom +20% speed, Cold off-Bloom slow & Cold insight accumulation, Frenzy +50% speed
 * - Flying Murmur boids, burrowed Delver tunneling & eruption, Cantor mobile Bloom trail
 */
export function stepSwarmControl(world: SimWorld): void {
  const hive = world.hive;
  const waves = world.waves;
  const ds = world.defStructs;
  const du = world.defUnits;
  const costGrid = world.costGrid;
  const bloom = world.bloom;
  const tick = world.tick;

  // 1. Auto-release check
  if (world.autoReleaseThreshold > 0 && world.phase === 'play') {
    let mustered = 0;
    for (let i = 0; i < hive.activeCount; i++) {
      if (hive.state[hive.activeList[i]] === HiveUnitState.Muster) {
        mustered++;
      }
    }
    if (mustered >= world.autoReleaseThreshold) {
      releaseWave(world);
    }
  }

  // Keep global targetStructId fresh if its target was destroyed
  if (world.targetStructId >= 0 && ds.alive[world.targetStructId] === 0) {
    const nextGlobal = findNextWaveTargetStruct(world, world.targetX, world.targetY);
    if (nextGlobal !== -1) {
      world.targetStructId = nextGlobal;
      world.targetX = ds.x[nextGlobal];
      world.targetY = ds.y[nextGlobal];
    } else {
      world.targetStructId = -1;
    }
  }

  // 2. Accumulate per-wave centroids & slowest ground speed
  WAVE_SUM_X.fill(0);
  WAVE_SUM_Y.fill(0);
  WAVE_CNT.fill(0);
  WAVE_MIN_SPD.fill(Infinity);
  WAVE_FIELDS.fill(null);

  const hList = hive.activeList;
  const hCount = hive.activeCount;
  const hx = hive.x;
  const hy = hive.y;
  const hStrain = hive.strain;
  const hState = hive.state;
  const hWave = hive.waveId;

  let anyRecallOrFarMuster = false;
  let musterTotal = 0;

  for (let i = 0; i < hCount; i++) {
    const id = hList[i];
    const st = hState[id];
    if (st === HiveUnitState.Muster) {
      musterTotal++;
      const dx = world.musterX - hx[id];
      const dy = world.musterY - hy[id];
      if (dx * dx + dy * dy > 160 * 160) anyRecallOrFarMuster = true;
      continue;
    }
    if (st === HiveUnitState.Recall) {
      anyRecallOrFarMuster = true;
      continue;
    }
    const w = hWave[id];
    if (w > 0 && w < MAX_WAVES && waves.active[w] === 1) {
      WAVE_SUM_X[w] += hx[id];
      WAVE_SUM_Y[w] += hy[id];
      WAVE_CNT[w]++;
      const s = hStrain[id];
      if (s !== StrainId.Murmur && st !== HiveUnitState.Burrowed) {
        const spd = STRAIN_SPEED[s];
        if (spd < WAVE_MIN_SPD[w]) WAVE_MIN_SPD[w] = spd;
      }
    }
  }

  // Update active waves & fetch cached flow fields
  const chargeDistSq = ECONOMY_CONFIG.swarmChargeDistancePx * ECONOMY_CONFIG.swarmChargeDistancePx;
  for (let w = 1; w < MAX_WAVES; w++) {
    if (waves.active[w] === 0) continue;
    const cnt = WAVE_CNT[w];
    if (cnt === 0) {
      waves.releaseWave(w);
      continue;
    }
    const cx = WAVE_SUM_X[w] / cnt;
    const cy = WAVE_SUM_Y[w] / cnt;
    waves.memberCount[w] = cnt;
    waves.centroidX[w] = cx;
    waves.centroidY[w] = cy;
    waves.slowestSpeed[w] = WAVE_MIN_SPD[w] < Infinity ? WAVE_MIN_SPD[w] : 95;

    // Retarget if wave's target structure was destroyed
    const tSid = waves.targetStructId[w];
    if (tSid >= 0 && ds.alive[tSid] === 0) {
      const nextSid = findNextWaveTargetStruct(world, waves.targetX[w], waves.targetY[w]);
      if (nextSid !== -1) {
        waves.targetStructId[w] = nextSid;
        waves.targetX[w] = ds.x[nextSid];
        waves.targetY[w] = ds.y[nextSid];
        const ndx = cx - ds.x[nextSid];
        const ndy = cy - ds.y[nextSid];
        if (ndx * ndx + ndy * ndy > chargeDistSq) {
          waves.charging[w] = 0;
        }
      } else {
        waves.targetStructId[w] = -1;
      }
    }

    const wdx = cx - waves.targetX[w];
    const wdy = cy - waves.targetY[w];
    if (wdx * wdx + wdy * wdy <= chargeDistSq) {
      waves.charging[w] = 1;
    }

    WAVE_FIELDS[w] = world.flowCache.getOrCompute(
      (waves.targetX[w] * INV_TILE) | 0,
      (waves.targetY[w] * INV_TILE) | 0,
      costGrid,
      tick,
    );
  }

  const musterField = anyRecallOrFarMuster
    ? world.flowCache.getOrCompute(
        (world.musterX * INV_TILE) | 0,
        (world.musterY * INV_TILE) | 0,
        costGrid,
        tick,
      )
    : null;

  // 3. Collect telegraphed MortarShell landing zones for Scatter Reflex Rank II+
  let mortarCount = 0;
  if (hasScatterSidestep(world)) {
    const proj = world.projectiles;
    for (let i = 0; i < proj.activeCount; i++) {
      const pid = proj.activeList[i];
      if (proj.kind[pid] === ProjectileKind.MortarShell) {
        MORTAR_X[mortarCount] = proj.targetX[pid];
        MORTAR_Y[mortarCount] = proj.targetY[pid];
        MORTAR_R[mortarCount] = proj.radius[pid] > 0 ? proj.radius[pid] : 40;
        mortarCount++;
      }
    }
  }

  // 4. Per-unit steering & movement integration
  const coldPlanet = world.coldPlanet;
  const coldFactor = coldPlanet ? getColdSlowFactor(world) : 1.0;
  const bloomSpeedMult = 1 + ECONOMY_CONFIG.bloomSpeedBonus;
  const musterSwirlR = 34 + Math.sqrt(musterTotal) * 2.2;

  const hPrevX = hive.prevX;
  const hPrevY = hive.prevY;
  const hVx = hive.vx;
  const hVy = hive.vy;
  const hRot = hive.rot;
  const hAnim = hive.animPhase;
  const hFrenzy = hive.frenzyTimer;
  const hTargetKind = hive.targetKind;
  const hTargetIdx = hive.targetIdx;

  const hCellStart = world.hiveHash.cellStart;
  const hCellCount = world.hiveHash.cellCount;
  const hSorted = world.hiveHash.sortedIds;

  let coldUnitSecThisTick = 0;
  let cantorMoved = false;

  for (let i = 0; i < hCount; i++) {
    const id = hList[i];
    const ux = hx[id];
    const uy = hy[id];
    hPrevX[id] = ux;
    hPrevY[id] = uy;
    hAnim[id] += DT * 8;

    const strain = hStrain[id];
    const st = hState[id];
    const wId = hWave[id];

    let txCur = ux <= 0 ? 0 : (ux * INV_TILE) | 0;
    if (txCur >= MAP_W) txCur = MAP_W - 1;
    let tyCur = uy <= 0 ? 0 : (uy * INV_TILE) | 0;
    if (tyCur >= MAP_H) tyCur = MAP_H - 1;

    const onBloom = bloom[tyCur * MAP_W + txCur] >= BLOOM_THRESHOLD;
    if (coldPlanet && !onBloom) {
      coldUnitSecThisTick += DT;
    }

    let speedMult = onBloom ? bloomSpeedMult : coldFactor;
    if (hFrenzy[id] > 0) speedMult *= FRENZY_SPEED_MULT;

    // --- Special Case A: Burrowed Delver tunnels straight to wave target, ignoring walls ---
    if (strain === StrainId.Delver && st === HiveUnitState.Burrowed) {
      const destX = wId > 0 && waves.active[wId] ? waves.targetX[wId] : world.targetX;
      const destY = wId > 0 && waves.active[wId] ? waves.targetY[wId] : world.targetY;
      const dx = destX - ux;
      const dy = destY - uy;
      const dist = Math.hypot(dx, dy);

      let eruptDist = 28;
      const tSid = wId > 0 && waves.active[wId] ? waves.targetStructId[wId] : world.targetStructId;
      if (tSid >= 0 && ds.alive[tSid] === 1) {
        eruptDist = Math.max(28, ds.footprint[tSid] * TILE_SIZE * 0.5 + 14);
      }

      if (dist <= eruptDist) {
        eruptDelver(world, id);
      } else {
        const bSpd = (STRAINS[StrainId.Delver].burrowedSpeed ?? 55) * speedMult;
        const vx = (dx / dist) * bSpd;
        const vy = (dy / dist) * bSpd;
        hVx[id] = vx;
        hVy[id] = vy;
        hx[id] = Math.max(8, Math.min(WORLD_W - 8, ux + vx * DT));
        hy[id] = Math.max(8, Math.min(WORLD_H - 8, uy + vy * DT));
        hRot[id] = Math.atan2(vy, vx);
        hive.burrowDist[id] += bSpd * DT;
      }
      continue;
    }

    // --- Special Case B: Flying Murmur high-cohesion boids ignoring terrain & walls ---
    if (strain === StrainId.Murmur) {
      const speed = STRAIN_SPEED[StrainId.Murmur] * speedMult;
      let steerX = 0;
      let steerY = 0;
      const tk = hTargetKind[id];
      const ti = hTargetIdx[id];

      if (st === HiveUnitState.Muster) {
        if (tk === TargetKind.DefUnit && ti >= 0 && du.alive[ti] === 1) {
          const dx = du.x[ti] - ux;
          const dy = du.y[ti] - uy;
          const d = Math.hypot(dx, dy);
          if (d > STRAIN_RANGE[StrainId.Murmur]) {
            steerX = dx / d;
            steerY = dy / d;
          }
        } else {
          const mdx = world.musterX - ux;
          const mdy = world.musterY - uy;
          const md = Math.hypot(mdx, mdy);
          const swirlAng = tick * 0.04 + id * 0.7;
          if (md > 42) {
            steerX = (mdx / md) * 0.85 + Math.cos(swirlAng) * 0.25;
            steerY = (mdy / md) * 0.85 + Math.sin(swirlAng) * 0.25;
          } else {
            steerX = -mdy * 0.02 + Math.cos(swirlAng) * 0.45;
            steerY = mdx * 0.02 + Math.sin(swirlAng) * 0.45;
          }
        }
      } else if (st === HiveUnitState.Recall) {
        const mdx = world.musterX - ux;
        const mdy = world.musterY - uy;
        const md = Math.hypot(mdx, mdy);
        if (md <= 50) {
          hState[id] = HiveUnitState.Muster;
        } else {
          steerX = mdx / md;
          steerY = mdy / md;
        }
      } else {
        // Released flyer: dive straight for priority target or wave target
        let destX = wId > 0 && waves.active[wId] ? waves.targetX[wId] : world.targetX;
        let destY = wId > 0 && waves.active[wId] ? waves.targetY[wId] : world.targetY;
        let stopDist = 14;

        if (tk === TargetKind.DefStruct && ti >= 0 && ds.alive[ti] === 1) {
          destX = ds.x[ti];
          destY = ds.y[ti];
          stopDist = ds.footprint[ti] * TILE_SIZE * 0.5 + 10;
        } else if (tk === TargetKind.DefUnit && ti >= 0 && du.alive[ti] === 1) {
          destX = du.x[ti];
          destY = du.y[ti];
          stopDist = 12;
        }

        const dx = destX - ux;
        const dy = destY - uy;
        const d = Math.hypot(dx, dy);
        if (d > stopDist) {
          steerX = dx / d;
          steerY = dy / d;
        } else {
          // Orbit tightly while attacking
          steerX = -dy * 0.03;
          steerY = dx * 0.03;
        }

        // Boids cohesion & light separation with nearby Murmurs in same cell
        let cx = ux <= 0 ? 0 : (ux * INV_HASH) | 0;
        if (cx >= HASH_W) cx = HASH_W - 1;
        let cy = uy <= 0 ? 0 : (uy * INV_HASH) | 0;
        if (cy >= HASH_H) cy = HASH_H - 1;
        const cell = cy * HASH_W + cx;
        const cnt = hCellCount[cell];
        if (cnt > 1) {
          const start = hCellStart[cell];
          const lim = cnt < 6 ? cnt : 6;
          let avgX = 0;
          let avgY = 0;
          let nFlock = 0;
          for (let k = 0; k < lim; k++) {
            const oid = hSorted[start + k];
            if (oid === id || hStrain[oid] !== StrainId.Murmur) continue;
            const ddx = ux - hx[oid];
            const ddy = uy - hy[oid];
            const d2 = ddx * ddx + ddy * ddy;
            avgX += hx[oid];
            avgY += hy[oid];
            nFlock++;
            if (d2 > 0.01 && d2 < 100) {
              const inv = 1 / Math.sqrt(d2);
              steerX += ddx * inv * 0.35;
              steerY += ddy * inv * 0.35;
            }
          }
          if (nFlock > 0) {
            const cdx = avgX / nFlock - ux;
            const cdy = avgY / nFlock - uy;
            steerX += cdx * 0.02;
            steerY += cdy * 0.02;
          }
        }
      }

      const len = Math.hypot(steerX, steerY);
      const vx = len > 0.01 ? (steerX / len) * speed : 0;
      const vy = len > 0.01 ? (steerY / len) * speed : 0;
      hVx[id] = vx;
      hVy[id] = vy;
      hx[id] = Math.max(8, Math.min(WORLD_W - 8, ux + vx * DT));
      hy[id] = Math.max(8, Math.min(WORLD_H - 8, uy + vy * DT));
      if (len > 0.01) hRot[id] = Math.atan2(vy, vx);
      continue;
    }

    // --- Ground Hive Units ---
    let baseSpeed = STRAIN_SPEED[strain];
    let steerX = 0;
    let steerY = 0;
    const tk = hTargetKind[id];
    const ti = hTargetIdx[id];

    if (st === HiveUnitState.Muster) {
      if (tk === TargetKind.DefUnit && ti >= 0 && du.alive[ti] === 1) {
        // Home Guard engagement
        const dx = du.x[ti] - ux;
        const dy = du.y[ti] - uy;
        const d = Math.hypot(dx, dy);
        if (d > STRAIN_RANGE[strain] + 2) {
          steerX = dx / d;
          steerY = dy / d;
        }
      } else {
        const mdx = world.musterX - ux;
        const mdy = world.musterY - uy;
        const md = Math.hypot(mdx, mdy);
        if (md > musterSwirlR + 28 && musterField !== null) {
          const tIdx = tyCur * MAP_W + txCur;
          steerX = musterField.dirX[tIdx] * INV_127;
          steerY = musterField.dirY[tIdx] * INV_127;
          if (steerX === 0 && steerY === 0 && md > 1) {
            steerX = mdx / md;
            steerY = mdy / md;
          }
        } else if (md > musterSwirlR) {
          steerX = mdx / md;
          steerY = mdy / md;
        } else {
          // Organic slow churn inside muster disc
          const tangX = md > 1 ? -mdy / md : Math.cos(id);
          const tangY = md > 1 ? mdx / md : Math.sin(id);
          steerX = tangX * 0.28 + (md > 12 ? (mdx / md) * 0.12 : 0);
          steerY = tangY * 0.28 + (md > 12 ? (mdy / md) * 0.12 : 0);
          baseSpeed *= 0.45;
        }
      }
    } else if (st === HiveUnitState.Recall) {
      const mdx = world.musterX - ux;
      const mdy = world.musterY - uy;
      const md = Math.hypot(mdx, mdy);
      if (md <= 55) {
        hState[id] = HiveUnitState.Muster;
      } else if (musterField !== null) {
        const tIdx = tyCur * MAP_W + txCur;
        steerX = musterField.dirX[tIdx] * INV_127;
        steerY = musterField.dirY[tIdx] * INV_127;
        if (steerX === 0 && steerY === 0) {
          steerX = mdx / md;
          steerY = mdy / md;
        }
      } else {
        steerX = mdx / md;
        steerY = mdy / md;
      }
    } else {
      // March / Charge / Engage
      const hasWave = wId > 0 && wId < MAX_WAVES && waves.active[wId] === 1;
      const wtx = hasWave ? waves.targetX[wId] : world.targetX;
      const wty = hasWave ? waves.targetY[wId] : world.targetY;
      const wdx = wtx - ux;
      const wdy = wty - uy;
      const wd2 = wdx * wdx + wdy * wdy;

      // Transition from paced March to 100%-speed Charge at 250px or on enemy contact
      if (st === HiveUnitState.March) {
        if (
          (hasWave && waves.charging[wId] === 1) ||
          wd2 <= chargeDistSq ||
          tk !== TargetKind.None
        ) {
          hState[id] = HiveUnitState.Charge;
        } else if (hasWave) {
          const wSpd = waves.slowestSpeed[wId];
          if (wSpd > 0 && wSpd < baseSpeed) baseSpeed = wSpd;
        }
      }

      if (tk === TargetKind.DefUnit && ti >= 0 && du.alive[ti] === 1) {
        const tdx = du.x[ti] - ux;
        const tdy = du.y[ti] - uy;
        const d2 = tdx * tdx + tdy * tdy;
        const rng = STRAIN_RANGE[strain] + STRAIN_RADIUS[strain] + 3;
        if (d2 > rng * rng && d2 > 0.01) {
          const inv = 1 / Math.sqrt(d2);
          steerX = tdx * inv;
          steerY = tdy * inv;
        }
      } else if (tk === TargetKind.DefStruct && ti >= 0 && ds.alive[ti] === 1) {
        const tdx = ds.x[ti] - ux;
        const tdy = ds.y[ti] - uy;
        const d2 = tdx * tdx + tdy * tdy;
        const rng = STRAIN_RANGE[strain] + STRAIN_RADIUS[strain] + ds.footprint[ti] * TILE_SIZE * 0.5 + 2;
        if (d2 > rng * rng && d2 > 0.01) {
          const inv = 1 / Math.sqrt(d2);
          steerX = tdx * inv;
          steerY = tdy * inv;
        }
      } else {
        const field = hasWave ? WAVE_FIELDS[wId] : null;
        if (field !== null) {
          const tIdx = tyCur * MAP_W + txCur;
          steerX = field.dirX[tIdx] * INV_127;
          steerY = field.dirY[tIdx] * INV_127;
        }
        if (steerX === 0 && steerY === 0 && wd2 > 256) {
          const inv = 1 / Math.sqrt(wd2);
          steerX = wdx * inv;
          steerY = wdy * inv;
        }
      }
    }

    // Scatter Reflex Rank II+: actively sidestep incoming telegraphed Mortar shells
    if (mortarCount > 0) {
      let evadeX = 0;
      let evadeY = 0;
      for (let m = 0; m < mortarCount; m++) {
        const dx = ux - MORTAR_X[m];
        const dy = uy - MORTAR_Y[m];
        const evadeR = MORTAR_R[m] + 28;
        const d2 = dx * dx + dy * dy;
        if (d2 < evadeR * evadeR) {
          if (d2 > 0.01) {
            const inv = 1 / Math.sqrt(d2);
            evadeX += dx * inv;
            evadeY += dy * inv;
          } else {
            const ang = (id * 2.399963) % 6.283185;
            evadeX += Math.cos(ang);
            evadeY += Math.sin(ang);
          }
        }
      }
      if (evadeX !== 0 || evadeY !== 0) {
        const inv = 1 / Math.hypot(evadeX, evadeY);
        steerX = evadeX * inv * 1.45;
        steerY = evadeY * inv * 1.45;
        // Sidestepping overrides slow March pacing so units actually clear the blast ring
        if (baseSpeed < STRAIN_SPEED[strain]) baseSpeed = STRAIN_SPEED[strain];
      }
    }

    // 6-neighbor capped spatial separation (zero allocations)
    let sepX = 0;
    let sepY = 0;
    let cx = ux <= 0 ? 0 : (ux * INV_HASH) | 0;
    if (cx >= HASH_W) cx = HASH_W - 1;
    let cy = uy <= 0 ? 0 : (uy * INV_HASH) | 0;
    if (cy >= HASH_H) cy = HASH_H - 1;

    let pushed = 0;
    let checked = 0;
    const centerCell = cy * HASH_W + cx;
    const centerCnt = hCellCount[centerCell];
    if (centerCnt > 1) {
      const start = hCellStart[centerCell];
      const offset = centerCnt <= 6 ? 0 : (id + tick) % centerCnt;
      const limit = centerCnt < 9 ? centerCnt : 9;
      for (let k = 0; k < limit; k++) {
        let pos = offset + k;
        if (pos >= centerCnt) pos -= centerCnt;
        const oid = hSorted[start + pos];
        if (oid === id || hStrain[oid] === StrainId.Murmur) continue;
        checked++;
        const ddx = ux - hx[oid];
        const ddy = uy - hy[oid];
        const d2 = ddx * ddx + ddy * ddy;
        if (d2 > 0.001 && d2 < SEP_RADIUS_SQ) {
          const dist = Math.sqrt(d2);
          const w = (SEP_RADIUS - dist) / (dist * SEP_RADIUS);
          sepX += ddx * w;
          sepY += ddy * w;
          if (++pushed >= 6) break;
        }
        if (checked >= 8) break;
      }
    }

    if (pushed < 6 && checked < 8) {
      const yMin = cy > 0 ? cy - 1 : 0;
      const yMax = cy < HASH_H - 1 ? cy + 1 : HASH_H - 1;
      const xMin = cx > 0 ? cx - 1 : 0;
      const xMax = cx < HASH_W - 1 ? cx + 1 : HASH_W - 1;

      neighborLoop: for (let ny = yMin; ny <= yMax; ny++) {
        const rowBase = ny * HASH_W;
        for (let nx = xMin; nx <= xMax; nx++) {
          if (nx === cx && ny === cy) continue;
          const nCell = rowBase + nx;
          const nCnt = hCellCount[nCell];
          if (nCnt === 0) continue;
          const nStart = hCellStart[nCell];
          const nLimit = nCnt < 4 ? nCnt : 4;
          for (let k = 0; k < nLimit; k++) {
            const oid = hSorted[nStart + k];
            if (hStrain[oid] === StrainId.Murmur) continue;
            checked++;
            const ddx = ux - hx[oid];
            const ddy = uy - hy[oid];
            const d2 = ddx * ddx + ddy * ddy;
            if (d2 > 0.001 && d2 < SEP_RADIUS_SQ) {
              const dist = Math.sqrt(d2);
              const w = (SEP_RADIUS - dist) / (dist * SEP_RADIUS);
              sepX += ddx * w;
              sepY += ddy * w;
              if (++pushed >= 6) break neighborLoop;
            }
            if (checked >= 8) break neighborLoop;
          }
        }
      }
    }

    const moveSpeed = baseSpeed * speedMult;
    let vx = steerX * moveSpeed + sepX * SEP_STRENGTH;
    let vy = steerY * moveSpeed + sepY * SEP_STRENGTH;
    const v2 = vx * vx + vy * vy;
    const maxSpd = moveSpeed * 1.25;
    if (v2 > maxSpd * maxSpd) {
      const inv = maxSpd / Math.sqrt(v2);
      vx *= inv;
      vy *= inv;
    }

    let nxPos = ux + vx * DT;
    let nyPos = uy + vy * DT;
    if (nxPos < 8) nxPos = 8;
    else if (nxPos > WORLD_W - 8) nxPos = WORLD_W - 8;
    if (nyPos < 8) nyPos = 8;
    else if (nyPos > WORLD_H - 8) nyPos = WORLD_H - 8;

    const ntx = (nxPos * INV_TILE) | 0;
    const nty = (nyPos * INV_TILE) | 0;
    const nCost = costGrid[nty * MAP_W + ntx];
    if (nCost >= FLOW_WALL_COST) {
      if (costGrid[tyCur * MAP_W + ntx] < FLOW_WALL_COST) {
        nyPos = uy;
      } else if (costGrid[nty * MAP_W + txCur] < FLOW_WALL_COST) {
        nxPos = ux;
      } else {
        nxPos = ux;
        nyPos = uy;
      }
    }

    hx[id] = nxPos;
    hy[id] = nyPos;
    hVx[id] = (nxPos - ux) / DT;
    hVy[id] = (nyPos - uy) / DT;
    if (v2 > 4 && ((id + tick) & 1) === 0) {
      hRot[id] = Math.atan2(vy, vx);
    }

    // Cantor mobile Bloom trail & periodic Hush/Bloom field refresh
    if (strain === StrainId.Cantor) {
      const cTx = (nxPos * INV_TILE) | 0;
      const cTy = (nyPos * INV_TILE) | 0;
      const ash = world.ashTimer;
      const terrain = world.terrain;
      for (let oy = -1; oy <= 1; oy++) {
        const ty = cTy + oy;
        if (ty < 0 || ty >= MAP_H) continue;
        const row = ty * MAP_W;
        for (let ox = -1; ox <= 1; ox++) {
          const tx = cTx + ox;
          if (tx < 0 || tx >= MAP_W) continue;
          const idx = row + tx;
          if (ash[idx] <= 0 && TERRAIN_CAN_BLOOM[terrain[idx]] === 1) {
            bloom[idx] = 255;
          }
        }
      }
      if (cTx !== txCur || cTy !== tyCur) {
        cantorMoved = true;
      }
    }
  }

  if (cantorMoved && tick - world.cantorFieldTick >= 6) {
    world.cantorFieldTick = tick;
    world.bloomDirty = true;
  }

  if (coldUnitSecThisTick > 0) {
    recordColdInsight(world, coldUnitSecThisTick);
  }
}
