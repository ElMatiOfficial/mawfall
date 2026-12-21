import { STRAINS } from '../data/strains';
import { ECONOMY_CONFIG, HIVE_STRUCTURES } from '../data/structures';
import { getBloomBurnMult } from './adaptation';
import {
  BLOOM_THRESHOLD,
  DefStructId,
  DT,
  FLOW_WALL_COST,
  HiveStructId,
  MAP_H,
  MAP_TILES,
  MAP_W,
  StrainId,
  TICK_RATE,
  TILE_SIZE,
  type TerrainType,
} from './constants';
import type { SimWorld } from './world';

const INV_TILE = 1 / TILE_SIZE;
const BLOOM_STEP_TICKS = Math.max(1, Math.round(ECONOMY_CONFIG.bloomSpreadIntervalSec * TICK_RATE));
const STRUCT_FLOW_COST = 30;

// Preallocated 16-entry terrain spread lookup table (avoids per-tick allocation)
const TERRAIN_SPREAD_LUT = new Float32Array(16);
for (let t = 0; t < 16; t++) {
  TERRAIN_SPREAD_LUT[t] = ECONOMY_CONFIG.terrainSpreadMult[t as TerrainType] ?? 0;
}
const STEP_PROB_SCRATCH = new Float32Array(16);

function nextVisitEpoch(world: SimWorld): number {
  let epoch = world.bloomVisitEpoch + 1;
  if (epoch >= 0xffff) {
    world.bloomVisit.fill(0);
    epoch = 1;
  }
  world.bloomVisitEpoch = epoch;
  return epoch;
}

/**
 * Bounded BFS from a Bloom source within its circular radius (tiles).
 * Traverses only tiles where Bloom can grow (terrainSpreadMult > 0) so Bloom
 * respects impassable water channels while producing smooth radial distances.
 */
function bfsBloomSource(
  world: SimWorld,
  cx: number,
  cy: number,
  seedTx0: number,
  seedTy0: number,
  seedFp: number,
  radiusTiles: number,
): void {
  const bloomDist = world.bloomSourceDist;
  const terrain = world.terrain;
  const queue = world.bloomQueue;
  const visit = world.bloomVisit;
  const epoch = nextVisitEpoch(world);
  const r2 = radiusTiles * radiusTiles;

  let head = 0;
  let tail = 0;

  const x0 = seedTx0 < 0 ? 0 : seedTx0;
  const y0 = seedTy0 < 0 ? 0 : seedTy0;
  const x1 = seedTx0 + seedFp > MAP_W ? MAP_W : seedTx0 + seedFp;
  const y1 = seedTy0 + seedFp > MAP_H ? MAP_H : seedTy0 + seedFp;

  for (let ty = y0; ty < y1; ty++) {
    const row = ty * MAP_W;
    for (let tx = x0; tx < x1; tx++) {
      const idx = row + tx;
      if (visit[idx] === epoch) continue;
      visit[idx] = epoch;
      bloomDist[idx] = 0;
      queue[tail++] = idx;
    }
  }

  while (head < tail) {
    const cur = queue[head++];
    const ty = (cur / MAP_W) | 0;
    const tx = cur - ty * MAP_W;

    // 4-connected neighbors
    for (let dir = 0; dir < 4; dir++) {
      const nx = dir === 0 ? tx - 1 : dir === 1 ? tx + 1 : tx;
      const ny = dir === 2 ? ty - 1 : dir === 3 ? ty + 1 : ty;
      if (nx < 0 || nx >= MAP_W || ny < 0 || ny >= MAP_H) continue;
      const nIdx = ny * MAP_W + nx;
      if (visit[nIdx] === epoch) continue;
      if (TERRAIN_SPREAD_LUT[terrain[nIdx]] <= 0) continue;

      const dx = nx + 0.5 - cx;
      const dy = ny + 0.5 - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 > r2) continue;

      visit[nIdx] = epoch;
      const dInt = Math.min(254, Math.max(1, Math.round(Math.sqrt(d2))));
      if (dInt < bloomDist[nIdx]) {
        bloomDist[nIdx] = dInt;
      }
      queue[tail++] = nIdx;
    }
  }
}

function paintHushDisc(world: SimWorld, cx: number, cy: number, radiusTiles: number): void {
  const hush = world.hushMask;
  const r2 = radiusTiles * radiusTiles;
  const minX = Math.max(0, Math.floor(cx - radiusTiles));
  const maxX = Math.min(MAP_W - 1, Math.ceil(cx + radiusTiles));
  const minY = Math.max(0, Math.floor(cy - radiusTiles));
  const maxY = Math.min(MAP_H - 1, Math.ceil(cy + radiusTiles));

  for (let ty = minY; ty <= maxY; ty++) {
    const dy = ty + 0.5 - cy;
    const dy2 = dy * dy;
    const row = ty * MAP_W;
    for (let tx = minX; tx <= maxX; tx++) {
      const dx = tx + 0.5 - cx;
      if (dx * dx + dy2 <= r2) {
        hush[row + tx] = 1;
      }
    }
  }
}

function paintGutPoolDisc(
  world: SimWorld,
  cx: number,
  cy: number,
  radiusTiles: number,
  isDeep: boolean,
): void {
  const gutBoost = world.gutBoost;
  const gutStacks = world.gutStacks;
  const gutMult = world.gutBonusMult;
  const maxStacks = ECONOMY_CONFIG.gutMaxStacks;
  const boostUnits = isDeep ? 2 : 1;
  const multAdd = isDeep ? ECONOMY_CONFIG.deepGutBonus : ECONOMY_CONFIG.gutPoolBonus;
  const r2 = radiusTiles * radiusTiles;

  const minX = Math.max(0, Math.floor(cx - radiusTiles));
  const maxX = Math.min(MAP_W - 1, Math.ceil(cx + radiusTiles));
  const minY = Math.max(0, Math.floor(cy - radiusTiles));
  const maxY = Math.min(MAP_H - 1, Math.ceil(cy + radiusTiles));

  for (let ty = minY; ty <= maxY; ty++) {
    const dy = ty + 0.5 - cy;
    const dy2 = dy * dy;
    const row = ty * MAP_W;
    for (let tx = minX; tx <= maxX; tx++) {
      const dx = tx + 0.5 - cx;
      if (dx * dx + dy2 <= r2) {
        const idx = row + tx;
        if (gutStacks[idx] < maxStacks) {
          gutStacks[idx]++;
          gutBoost[idx] += boostUnits;
          gutMult[idx] += multAdd;
        }
      }
    }
  }
}

/**
 * Stamps active Bloom (255) in a circular disc around (cx, cy) tile coordinates
 * on spreadable non-ash tiles. Used on Broodheart landing and Delver Breach eruptions.
 */
export function paintBloomDisc(
  world: SimWorld,
  cx: number,
  cy: number,
  radiusTiles: number,
): void {
  const bloom = world.bloom;
  const terrain = world.terrain;
  const ash = world.ashTimer;
  const r2 = radiusTiles * radiusTiles;
  const minX = Math.max(0, Math.floor(cx - radiusTiles));
  const maxX = Math.min(MAP_W - 1, Math.ceil(cx + radiusTiles));
  const minY = Math.max(0, Math.floor(cy - radiusTiles));
  const maxY = Math.min(MAP_H - 1, Math.ceil(cy + radiusTiles));

  for (let ty = minY; ty <= maxY; ty++) {
    const dy = ty + 0.5 - cy;
    const dy2 = dy * dy;
    const row = ty * MAP_W;
    for (let tx = minX; tx <= maxX; tx++) {
      const dx = tx + 0.5 - cx;
      if (dx * dx + dy2 <= r2) {
        const idx = row + tx;
        if (ash[idx] <= 0 && TERRAIN_SPREAD_LUT[terrain[idx]] > 0) {
          bloom[idx] = 255;
        }
      }
    }
  }
}

/**
 * Recomputes all structure-derived tile fields in zero heap allocations:
 * - bloomSourceDist (Broodheart r10, ChoirSpire r8 / Resonant r10, Breach r5, Cantors r4)
 * - gutBoost / gutStacks / gutBonusMult (r7 around GutPools: +50% regular, +100% Deep Gut, max 3 stacks)
 * - hushMask (ChoirSpire r12 / Resonant r18, Cantors r12)
 * - costGrid (terrainCost + wall cost for Ramparts & closed Gates + finite cost 30 for other defender structures)
 */
export function recomputeStructureFields(world: SimWorld): void {
  world.bloomSourceDist.fill(255);
  world.gutBoost.fill(0);
  world.gutStacks.fill(0);
  world.gutBonusMult.fill(1);
  world.hushMask.fill(0);
  world.costGrid.set(world.terrainCost);

  const hs = world.hiveStructs;
  const hList = hs.activeList;
  const hCount = hs.activeCount;

  // 1. Bloom sources & Hush from Hive structures
  for (let i = 0; i < hCount; i++) {
    const id = hList[i];
    const kind = hs.kind[id];
    const cx = hs.x[id] * INV_TILE;
    const cy = hs.y[id] * INV_TILE;
    const tx = hs.tileX[id];
    const ty = hs.tileY[id];
    const fp = hs.footprint[id];

    if (kind === HiveStructId.Broodheart) {
      bfsBloomSource(world, cx, cy, tx, ty, fp, HIVE_STRUCTURES[HiveStructId.Broodheart].bloomRadius);
    } else if (kind === HiveStructId.ChoirSpire) {
      const upgraded = hs.upgraded[id] > 0;
      const bloomR = upgraded
        ? ECONOMY_CONFIG.resonantSpireBloomRadius
        : HIVE_STRUCTURES[HiveStructId.ChoirSpire].bloomRadius;
      const hushR = upgraded
        ? ECONOMY_CONFIG.resonantSpireHushRadius
        : HIVE_STRUCTURES[HiveStructId.ChoirSpire].hushRadius;
      bfsBloomSource(world, cx, cy, tx, ty, fp, bloomR);
      paintHushDisc(world, cx, cy, hushR);
    } else if (kind === HiveStructId.Breach) {
      bfsBloomSource(world, cx, cy, tx, ty, fp, HIVE_STRUCTURES[HiveStructId.Breach].bloomRadius);
    }
  }

  // 2. Gut Pool absorption bonuses — process Deep Gut (+100%) before regular (+50%) so top 3 always stack
  const gutR = HIVE_STRUCTURES[HiveStructId.GutPool].gutRadius;
  for (let pass = 0; pass < 2; pass++) {
    const wantDeep = pass === 0;
    for (let i = 0; i < hCount; i++) {
      const id = hList[i];
      if (hs.kind[id] !== HiveStructId.GutPool) continue;
      const isDeep = hs.upgraded[id] > 0;
      if (isDeep !== wantDeep) continue;
      paintGutPoolDisc(world, hs.x[id] * INV_TILE, hs.y[id] * INV_TILE, gutR, isDeep);
    }
  }

  // 3. Active Cantors emit mobile Bloom (r4) and mobile Hush (r12)
  const hive = world.hive;
  const uList = hive.activeList;
  const uCount = hive.activeCount;
  const cantorBloomR = STRAINS[StrainId.Cantor].bloomTrailTiles ?? 4;
  const cantorHushR = STRAINS[StrainId.Cantor].hushRadiusTiles ?? 12;

  for (let i = 0; i < uCount; i++) {
    const id = uList[i];
    if (hive.strain[id] !== StrainId.Cantor) continue;
    const cx = hive.x[id] * INV_TILE;
    const cy = hive.y[id] * INV_TILE;
    const tx = Math.max(0, Math.min(MAP_W - 1, cx | 0));
    const ty = Math.max(0, Math.min(MAP_H - 1, cy | 0));
    bfsBloomSource(world, cx, cy, tx, ty, 1, cantorBloomR);
    paintHushDisc(world, cx, cy, cantorHushR);
  }

  // 4. Flow-field costGrid overlay for Defender structures
  const ds = world.defStructs;
  const dList = ds.activeList;
  const dCount = ds.activeCount;
  const costGrid = world.costGrid;
  const terrainCost = world.terrainCost;

  for (let i = 0; i < dCount; i++) {
    const sid = dList[i];
    const kind = ds.kind[sid];
    const tx0 = ds.tileX[sid];
    const ty0 = ds.tileY[sid];
    const fp = ds.footprint[sid];

    if (kind === DefStructId.Gate && ds.gateOpen[sid] > 0) {
      // Open gate stays at base passable terrain cost
      continue;
    }

    const isWall = kind === DefStructId.Rampart || kind === DefStructId.Gate;
    const xEnd = tx0 + fp > MAP_W ? MAP_W : tx0 + fp;
    const yEnd = ty0 + fp > MAP_H ? MAP_H : ty0 + fp;
    const xStart = tx0 < 0 ? 0 : tx0;
    const yStart = ty0 < 0 ? 0 : ty0;

    for (let ty = yStart; ty < yEnd; ty++) {
      const row = ty * MAP_W;
      for (let tx = xStart; tx < xEnd; tx++) {
        const idx = row + tx;
        if (isWall) {
          // Ensure wall tiles exceed FLOW_WALL_COST while keeping Dial's bucket step < 256
          const wallCost = terrainCost[idx] + FLOW_WALL_COST * 2;
          costGrid[idx] = wallCost > 120 ? 120 : wallCost < FLOW_WALL_COST ? FLOW_WALL_COST : wallCost;
        } else {
          // High finite cost (< FLOW_WALL_COST) so flow fields converge onto Strongholds & turrets
          if (costGrid[idx] < STRUCT_FLOW_COST) {
            costGrid[idx] = STRUCT_FLOW_COST;
          }
        }
      }
    }
  }
}

/**
 * Advances Scorch ash countdowns every tick and runs Bloom frontier expansion / recession every 0.5s.
 */
export function stepBloom(world: SimWorld): void {
  // 1. Decrement Scorch ash timers smoothly at 30 Hz
  if (world.hasActiveAsh) {
    const ash = world.ashTimer;
    let anyAsh = false;
    for (let i = 0; i < MAP_TILES; i++) {
      const a = ash[i];
      if (a > 0) {
        const next = a - DT;
        if (next > 0) {
          ash[i] = next;
          anyAsh = true;
        } else {
          ash[i] = 0;
        }
      }
    }
    world.hasActiveAsh = anyAsh;
  }

  // 2. Refresh structure fields if dirty
  if (world.bloomDirty) {
    recomputeStructureFields(world);
    world.bloomDirty = false;
  }

  // 3. Frontier spread / recession every 0.5s (15 ticks)
  world.bloomTickAccum++;
  if (world.bloomTickAccum < BLOOM_STEP_TICKS) return;
  world.bloomTickAccum = 0;

  const bloom = world.bloom;
  const scratch = world.bloomScratch;
  scratch.set(bloom);

  const sourceDist = world.bloomSourceDist;
  const ash = world.ashTimer;
  const terrain = world.terrain;
  const rng = world.rng;

  // Build effective per-terrain spread probability for this planet & bonus set.
  // Note: ECONOMY_CONFIG.terrainSpreadMult already encodes Snow/Ice = 0.75 and Glass/Dune = 0.5.
  const baseProb = ECONOMY_CONFIG.bloomSpreadBaseProb * world.bonuses.bloomSpreadMult;
  for (let t = 0; t < 16; t++) {
    const p = baseProb * TERRAIN_SPREAD_LUT[t];
    STEP_PROB_SCRATCH[t] = p > 1 ? 1 : p;
  }
  const recedeProb = ECONOMY_CONFIG.bloomRecedeProb;

  for (let y = 0; y < MAP_H; y++) {
    const row = y * MAP_W;
    const hasU = y > 0;
    const hasD = y < MAP_H - 1;

    for (let x = 0; x < MAP_W; x++) {
      const idx = row + x;
      const cur = scratch[idx];

      if (cur < BLOOM_THRESHOLD) {
        const dist = sourceDist[idx];
        if (dist >= 255 || ash[idx] > 0) continue;

        const prob = STEP_PROB_SCRATCH[terrain[idx]];
        if (prob <= 0) continue;

        const isFrontier =
          dist === 0 ||
          (x > 0 && scratch[idx - 1] >= BLOOM_THRESHOLD) ||
          (x < MAP_W - 1 && scratch[idx + 1] >= BLOOM_THRESHOLD) ||
          (hasU && scratch[idx - MAP_W] >= BLOOM_THRESHOLD) ||
          (hasD && scratch[idx + MAP_W] >= BLOOM_THRESHOLD);

        if (isFrontier && rng.next() < prob) {
          bloom[idx] = 255;
        }
      } else {
        // Active Bloom outside every source radius recedes along its edges
        if (sourceDist[idx] < 255) continue;

        const isEdge =
          x === 0 ||
          x === MAP_W - 1 ||
          y === 0 ||
          y === MAP_H - 1 ||
          scratch[idx - 1] < BLOOM_THRESHOLD ||
          scratch[idx + 1] < BLOOM_THRESHOLD ||
          scratch[idx - MAP_W] < BLOOM_THRESHOLD ||
          scratch[idx + MAP_W] < BLOOM_THRESHOLD;

        if (isEdge && rng.next() < recedeProb) {
          bloom[idx] = 0;
        }
      }
    }
  }
}

/**
 * Burns Bloom tiles within radiusPx of (wx, wy). Used by Torch Troopers.
 * Ash-Hide Rank II+ cuts the burn rate by 50%.
 */
export function burnBloomAt(
  world: SimWorld,
  wx: number,
  wy: number,
  radiusPx: number,
  intensity: number,
): void {
  if (radiusPx <= 0 || intensity <= 0) return;

  const effective = intensity * getBloomBurnMult(world);
  const delta = Math.max(1, Math.round(effective));
  const bloom = world.bloom;
  const r2 = radiusPx * radiusPx;

  const minTx = Math.max(0, Math.floor((wx - radiusPx) * INV_TILE));
  const maxTx = Math.min(MAP_W - 1, Math.floor((wx + radiusPx) * INV_TILE));
  const minTy = Math.max(0, Math.floor((wy - radiusPx) * INV_TILE));
  const maxTy = Math.min(MAP_H - 1, Math.floor((wy + radiusPx) * INV_TILE));

  for (let ty = minTy; ty <= maxTy; ty++) {
    const cy = (ty + 0.5) * TILE_SIZE;
    const dy = cy - wy;
    const dy2 = dy * dy;
    const row = ty * MAP_W;
    for (let tx = minTx; tx <= maxTx; tx++) {
      const cx = (tx + 0.5) * TILE_SIZE;
      const dx = cx - wx;
      if (dx * dx + dy2 <= r2) {
        const idx = row + tx;
        const cur = bloom[idx];
        if (cur > 0) {
          bloom[idx] = cur > delta ? cur - delta : 0;
        }
      }
    }
  }
}

/**
 * Scorch Protocol detonation: clears Bloom, applies 90s ash timer, and permanently
 * destroys remaining flora in the blast radius (tracked in world.scorchedFloraLost).
 */
export function scorchArea(world: SimWorld, wx: number, wy: number, radiusPx: number): void {
  if (radiusPx <= 0) return;

  const bloom = world.bloom;
  const ash = world.ashTimer;
  const flora = world.flora;
  const ashDur = ECONOMY_CONFIG.scorchAshDurationSec;
  const r2 = radiusPx * radiusPx;

  const minTx = Math.max(0, Math.floor((wx - radiusPx) * INV_TILE));
  const maxTx = Math.min(MAP_W - 1, Math.floor((wx + radiusPx) * INV_TILE));
  const minTy = Math.max(0, Math.floor((wy - radiusPx) * INV_TILE));
  const maxTy = Math.min(MAP_H - 1, Math.floor((wy + radiusPx) * INV_TILE));

  let lostFlora = 0;
  for (let ty = minTy; ty <= maxTy; ty++) {
    const cy = (ty + 0.5) * TILE_SIZE;
    const dy = cy - wy;
    const dy2 = dy * dy;
    const row = ty * MAP_W;
    for (let tx = minTx; tx <= maxTx; tx++) {
      const cx = (tx + 0.5) * TILE_SIZE;
      const dx = cx - wx;
      if (dx * dx + dy2 <= r2) {
        const idx = row + tx;
        bloom[idx] = 0;
        ash[idx] = ashDur;
        const fl = flora[idx];
        if (fl > 0) {
          lostFlora += fl;
          flora[idx] = 0;
        }
      }
    }
  }

  world.scorchedFloraLost += lostFlora;
  world.hasActiveAsh = true;
}

/**
 * Dramatic rapid Bloom flood across the entire planet during the 20s Silence sequence.
 */
export function stepSilenceBloomFlood(world: SimWorld): void {
  if ((world.tick % 3) !== 0) return;

  const bloom = world.bloom;
  const scratch = world.bloomScratch;
  scratch.set(bloom);

  const terrain = world.terrain;
  const ash = world.ashTimer;
  const flora = world.flora;
  const rng = world.rng;

  // Seed a few fresh Bloom pockets across non-water ground so isolated banks flood smoothly
  for (let s = 0; s < 14; s++) {
    const idx = rng.int(0, MAP_TILES);
    if (TERRAIN_SPREAD_LUT[terrain[idx]] > 0) {
      bloom[idx] = 255;
      ash[idx] = 0;
    }
  }

  let harvested = 0;
  for (let y = 0; y < MAP_H; y++) {
    const row = y * MAP_W;
    const hasU = y > 0;
    const hasD = y < MAP_H - 1;

    for (let x = 0; x < MAP_W; x++) {
      const idx = row + x;
      if (scratch[idx] >= BLOOM_THRESHOLD) {
        // Rapidly drink flora during the Silence
        const fl = flora[idx];
        if (fl > 0) {
          const take = fl > 1.8 ? 1.8 : fl;
          flora[idx] = fl - take;
          harvested += take;
        }
        continue;
      }

      if (TERRAIN_SPREAD_LUT[terrain[idx]] <= 0) continue;

      const touchesBloom =
        (x > 0 && scratch[idx - 1] >= BLOOM_THRESHOLD) ||
        (x < MAP_W - 1 && scratch[idx + 1] >= BLOOM_THRESHOLD) ||
        (hasU && scratch[idx - MAP_W] >= BLOOM_THRESHOLD) ||
        (hasD && scratch[idx + MAP_W] >= BLOOM_THRESHOLD);

      if (touchesBloom && rng.next() < 0.78) {
        bloom[idx] = 255;
        ash[idx] = 0;
      }
    }
  }

  if (harvested > 0) {
    world.biomass += harvested;
    world.totalBiomassHarvested += harvested;
  }
}
