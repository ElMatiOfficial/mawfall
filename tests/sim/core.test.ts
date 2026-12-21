import { describe, expect, it } from 'vitest';
import {
  FLOW_CACHE_SIZE,
  FLOW_IMPASSABLE,
  FLOW_WALL_COST,
  HASH_CELL_SIZE,
  HASH_CELLS,
  HASH_H,
  HASH_W,
  MAP_H,
  MAP_TILES,
  MAP_W,
  MAX_HIVE,
  StrainId,
  TILE_SIZE,
  WORLD_H,
  WORLD_W,
} from '../../src/sim/constants';
import { HivePool, VisualEventQueue, WaveTable } from '../../src/sim/entities';
import { FlowFieldCache } from '../../src/sim/flowField';
import { Mulberry32 } from '../../src/sim/rng';
import { SpatialHash } from '../../src/sim/spatialHash';
import { SimWorld } from '../../src/sim/world';

describe('Mulberry32 RNG', () => {
  it('produces identical deterministic sequences for the same seed and diverges for different seeds', () => {
    const a = new Mulberry32(987654);
    const b = new Mulberry32(987654);
    const c = new Mulberry32(987655);

    let diffCount = 0;
    for (let i = 0; i < 200; i++) {
      const va = a.next();
      const vb = b.next();
      const vc = c.next();
      expect(va).toBe(vb);
      expect(va).toBeGreaterThanOrEqual(0);
      expect(va).toBeLessThan(1);
      if (va !== vc) diffCount++;
    }
    expect(diffCount).toBeGreaterThan(190);
  });

  it('respects bounds for range, int, chance and supports getState/setState', () => {
    const rng = new Mulberry32(42);
    for (let i = 0; i < 500; i++) {
      const r = rng.range(-10, 25);
      expect(r).toBeGreaterThanOrEqual(-10);
      expect(r).toBeLessThan(25);

      const n = rng.int(3, 10);
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThanOrEqual(3);
      expect(n).toBeLessThan(10);
    }

    for (let i = 0; i < 50; i++) {
      expect(rng.chance(0)).toBe(false);
      expect(rng.chance(1)).toBe(true);
    }

    const saved = rng.getState();
    const seq1 = Array.from({ length: 20 }, () => rng.next());
    rng.setState(saved);
    const seq2 = Array.from({ length: 20 }, () => rng.next());
    expect(seq2).toEqual(seq1);
  });
});

describe('HivePool SoA integrity', () => {
  it('maintains activeList/slotInActive/freeList invariants under heavy churn', () => {
    const pool = new HivePool();
    const rng = new Mulberry32(2026);
    const spawned: number[] = [];

    // Spawn 5,000 units
    for (let i = 0; i < 5000; i++) {
      const id = pool.spawn(StrainId.Skitterling, i * 0.5, i * 0.25, 30, 0.5);
      expect(id).toBeGreaterThanOrEqual(0);
      spawned.push(id);
    }
    expect(pool.activeCount).toBe(5000);
    expect(pool.freeTop).toBe(MAX_HIVE - 5000);

    // Churn: kill ~half randomly and double-kill some
    let killed = 0;
    for (let i = 0; i < spawned.length; i++) {
      if (rng.chance(0.5)) {
        const id = spawned[i];
        pool.kill(id);
        pool.kill(id); // double-kill must be safe no-op
        killed++;
      }
    }
    expect(pool.activeCount).toBe(5000 - killed);
    expect(pool.activeCount + pool.freeTop).toBe(MAX_HIVE);

    // Respawn 1,500 more
    for (let i = 0; i < 1500; i++) {
      const id = pool.spawn(StrainId.Scythejaw, 100, 200, 60, 1.0);
      expect(id).toBeGreaterThanOrEqual(0);
    }
    expect(pool.activeCount).toBe(5000 - killed + 1500);
    expect(pool.activeCount + pool.freeTop).toBe(MAX_HIVE);

    // Verify full bijection between activeList, alive, and slotInActive
    const seen = new Uint8Array(MAX_HIVE);
    for (let slot = 0; slot < pool.activeCount; slot++) {
      const id = pool.activeList[slot];
      expect(id).toBeGreaterThanOrEqual(0);
      expect(id).toBeLessThan(MAX_HIVE);
      expect(seen[id]).toBe(0);
      seen[id] = 1;
      expect(pool.alive[id]).toBe(1);
      expect(pool.slotInActive[id]).toBe(slot);
    }
    for (let id = 0; id < MAX_HIVE; id++) {
      if (seen[id] === 0) {
        expect(pool.alive[id]).toBe(0);
        expect(pool.slotInActive[id]).toBe(-1);
      }
    }

    // Fill to exact capacity and confirm overflow returns -1
    while (pool.activeCount < MAX_HIVE) {
      const id = pool.spawn(StrainId.Skitterling, 0, 0, 10, 0);
      expect(id).toBeGreaterThanOrEqual(0);
    }
    expect(pool.spawn(StrainId.Skitterling, 0, 0, 10, 0)).toBe(-1);

    // Kill one and confirm immediate recycle
    const victim = pool.activeList[12345];
    pool.kill(victim);
    expect(pool.activeCount).toBe(MAX_HIVE - 1);
    expect(pool.spawn(StrainId.Bulwark, 10, 20, 150, 0)).toBe(victim);

    pool.reset();
    expect(pool.activeCount).toBe(0);
    expect(pool.freeTop).toBe(MAX_HIVE);
  });

  it('allocates waves and caps visual events cleanly', () => {
    const waves = new WaveTable();
    const w1 = waves.createWave(100, 200, 3);
    const w2 = waves.createWave(300, 400, 5);
    expect(w1).toBe(1);
    expect(w2).toBe(2);
    expect(waves.active[w1]).toBe(1);
    waves.releaseWave(w1);
    expect(waves.active[w1]).toBe(0);

    const queue = new VisualEventQueue();
    queue.push(1, 10, 20, 30, 40, 2, 0xffffffff);
    expect(queue.count).toBe(1);
    expect(queue.x0[0]).toBe(10);
    queue.clear();
    expect(queue.count).toBe(0);
  });
});

describe('SpatialHash counting-sort rebuild & queries', () => {
  it('partitions entities into exact cells and matches brute-force queryNearest', () => {
    const pool = new HivePool();
    const rng = new Mulberry32(777);
    const count = 2000;

    for (let i = 0; i < count; i++) {
      pool.spawn(
        i & 3,
        rng.range(0, WORLD_W),
        rng.range(0, WORLD_H),
        20,
        0,
      );
    }

    const hash = new SpatialHash(MAX_HIVE);
    hash.rebuild(pool.activeList, pool.activeCount, pool.x, pool.y);

    // Total counts across all cells must equal activeCount
    let totalInCells = 0;
    for (let c = 0; c < HASH_CELLS; c++) {
      totalInCells += hash.cellCount[c];
    }
    expect(totalInCells).toBe(count);

    // Every sorted entity resides in its exact cell
    for (let c = 0; c < HASH_CELLS; c++) {
      const start = hash.cellStart[c];
      const end = start + hash.cellCount[c];
      const expectedCy = (c / HASH_W) | 0;
      const expectedCx = c - expectedCy * HASH_W;
      for (let k = start; k < end; k++) {
        const id = hash.sortedIds[k];
        const cx = Math.min(HASH_W - 1, Math.max(0, Math.floor(pool.x[id] / HASH_CELL_SIZE)));
        const cy = Math.min(HASH_H - 1, Math.max(0, Math.floor(pool.y[id] / HASH_CELL_SIZE)));
        expect(cx).toBe(expectedCx);
        expect(cy).toBe(expectedCy);
      }
    }

    // Compare queryNearest against brute-force over 80 random queries
    for (let q = 0; q < 80; q++) {
      const qx = rng.range(-20, WORLD_W + 20);
      const qy = rng.range(-20, WORLD_H + 20);
      const maxRange = rng.range(20, 260);
      const useFilter = q % 3 === 0;
      const filterFn = useFilter ? (id: number) => pool.strain[id] === 2 : undefined;

      const got = hash.queryNearest(qx, qy, maxRange, pool.x, pool.y, filterFn);

      let bruteId = -1;
      let bruteD2 = maxRange * maxRange;
      for (let i = 0; i < pool.activeCount; i++) {
        const id = pool.activeList[i];
        if (filterFn && !filterFn(id)) continue;
        const dx = pool.x[id] - qx;
        const dy = pool.y[id] - qy;
        const d2 = dx * dx + dy * dy;
        if (d2 < bruteD2 || (bruteId === -1 && d2 <= bruteD2)) {
          bruteD2 = d2;
          bruteId = id;
        }
      }

      if (bruteId === -1) {
        expect(got).toBe(-1);
      } else {
        expect(got).not.toBe(-1);
        const gotD2 = (pool.x[got] - qx) ** 2 + (pool.y[got] - qy) ** 2;
        expect(gotD2).toBeCloseTo(bruteD2, 4);
      }
    }
  });

  it('locates densest cell with findDensestCell', () => {
    const pool = new HivePool();
    // Place tight cluster of 25 entities at (1008, 624) -> cell (31, 19)
    for (let i = 0; i < 25; i++) {
      pool.spawn(0, 1000 + (i % 5) * 2, 616 + Math.floor(i / 5) * 2, 20, 0);
    }
    // Place smaller cluster of 5 entities elsewhere
    for (let i = 0; i < 5; i++) {
      pool.spawn(0, 200 + i, 200 + i, 20, 0);
    }

    const hash = new SpatialHash(MAX_HIVE);
    hash.rebuild(pool.activeList, pool.activeCount, pool.x, pool.y);

    const best = hash.findDensestCell(0, 0, WORLD_W, WORLD_H, 10);
    expect(best).not.toBeNull();
    expect(best!.count).toBe(25);
    expect(best!.cx).toBe(Math.floor(1000 / HASH_CELL_SIZE));
    expect(best!.cy).toBe(Math.floor(616 / HASH_CELL_SIZE));

    expect(hash.findDensestCell(0, 0, WORLD_W, WORLD_H, 30)).toBeNull();
  });
});

describe('FlowFieldCache Dial Dijkstra routing', () => {
  function walkField(
    cache: FlowFieldCache,
    costGrid: Uint8Array,
    startTx: number,
    startTy: number,
    goalTx: number,
    goalTy: number,
    maxSteps = 400,
  ): { x: number; y: number; pathTiles: Array<[number, number]>; reachedGoal: boolean } {
    const field = cache.getOrCompute(goalTx, goalTy, costGrid, 1);
    const dir = new Float32Array(2);
    let wx = (startTx + 0.5) * TILE_SIZE;
    let wy = (startTy + 0.5) * TILE_SIZE;
    const goalWx = (goalTx + 0.5) * TILE_SIZE;
    const goalWy = (goalTy + 0.5) * TILE_SIZE;
    const pathTiles: Array<[number, number]> = [[startTx, startTy]];

    for (let step = 0; step < maxSteps; step++) {
      if (Math.hypot(wx - goalWx, wy - goalWy) <= TILE_SIZE * 1.2) {
        return { x: wx, y: wy, pathTiles, reachedGoal: true };
      }
      cache.sampleDir(field, wx, wy, dir, 0);
      if (dir[0] === 0 && dir[1] === 0) break;
      wx += dir[0] * 6;
      wy += dir[1] * 6;
      const tx = Math.max(0, Math.min(MAP_W - 1, Math.floor(wx / TILE_SIZE)));
      const ty = Math.max(0, Math.min(MAP_H - 1, Math.floor(wy / TILE_SIZE)));
      const last = pathTiles[pathTiles.length - 1];
      if (last[0] !== tx || last[1] !== ty) {
        pathTiles.push([tx, ty]);
      }
    }
    return {
      x: wx,
      y: wy,
      pathTiles,
      reachedGoal: Math.hypot(wx - goalWx, wy - goalWy) <= TILE_SIZE * 1.5,
    };
  }

  it('routes smoothly around impassable water/rock obstacles without entering them', () => {
    const costGrid = new Uint8Array(MAP_TILES).fill(1);
    // Vertical impassable barrier from y=50..110 at x=128..129
    for (let y = 50; y <= 110; y++) {
      costGrid[y * MAP_W + 128] = FLOW_IMPASSABLE;
      costGrid[y * MAP_W + 129] = FLOW_IMPASSABLE;
    }

    const cache = new FlowFieldCache();
    const res = walkField(cache, costGrid, 118, 80, 140, 80, 600);
    expect(res.reachedGoal).toBe(true);
    for (const [tx, ty] of res.pathTiles) {
      expect(costGrid[ty * MAP_W + tx]).not.toBe(FLOW_IMPASSABLE);
    }
  });

  it('routes around a Rampart wall through an open Gate instead of chewing through the wall', () => {
    const costGrid = new Uint8Array(MAP_TILES).fill(1);
    // Full-height Rampart wall at tx = 128 with a 3-tile open gate at y = 92..94
    for (let y = 0; y < MAP_H; y++) {
      costGrid[y * MAP_W + 128] = FLOW_WALL_COST;
    }
    costGrid[92 * MAP_W + 128] = 1;
    costGrid[93 * MAP_W + 128] = 1;
    costGrid[94 * MAP_W + 128] = 1;

    const cache = new FlowFieldCache();
    const res = walkField(cache, costGrid, 120, 80, 138, 80, 500);
    expect(res.reachedGoal).toBe(true);

    // Confirm walker crossed x=128 via the open gate (cost 1), never stepping on a Rampart tile
    let crossedWallColumn = false;
    for (const [tx, ty] of res.pathTiles) {
      expect(costGrid[ty * MAP_W + tx]).toBeLessThan(FLOW_WALL_COST);
      if (tx === 128) {
        crossedWallColumn = true;
        expect(ty).toBeGreaterThanOrEqual(92);
        expect(ty).toBeLessThanOrEqual(94);
      }
    }
    expect(crossedWallColumn).toBe(true);
  });

  it('marches straight into a sealed Rampart wall when no gate exists', () => {
    const costGrid = new Uint8Array(MAP_TILES).fill(1);
    // Completely sealed full-height Rampart wall at tx = 128
    for (let y = 0; y < MAP_H; y++) {
      costGrid[y * MAP_W + 128] = FLOW_WALL_COST;
    }

    const cache = new FlowFieldCache();
    const field = cache.getOrCompute(140, 80, costGrid, 1);
    const dir = new Float32Array(2);

    // Tile directly in front of the sealed Rampart must steer straight east into the wall
    cache.sampleDir(field, 127.5 * TILE_SIZE, 80.5 * TILE_SIZE, dir, 0);
    expect(dir[0]).toBeGreaterThan(0.9);
    expect(Math.abs(dir[1])).toBeLessThan(0.2);

    // Full path crosses straight through the sealed Rampart to reach goal
    const res = walkField(cache, costGrid, 122, 80, 140, 80, 300);
    expect(res.reachedGoal).toBe(true);
    const steppedOnRampart = res.pathTiles.some(([tx, ty]) => costGrid[ty * MAP_W + tx] === FLOW_WALL_COST);
    expect(steppedOnRampart).toBe(true);
  });

  it('tracks LRU cache hits, misses, eviction, and invalidateAll', () => {
    const costGrid = new Uint8Array(MAP_TILES).fill(1);
    const cache = new FlowFieldCache();

    // Fill all 16 slots
    for (let i = 0; i < FLOW_CACHE_SIZE; i++) {
      cache.getOrCompute(20 + i * 4, 80, costGrid, i + 1);
    }
    expect(cache.cacheMisses).toBe(FLOW_CACHE_SIZE);
    expect(cache.cacheHits).toBe(0);

    // Hit first entry (refreshing its LRU tick)
    cache.getOrCompute(20, 80, costGrid, 100);
    expect(cache.cacheHits).toBe(1);

    // Insert 17th entry -> should evict slot 1 (goalTx=24, oldest tick=2), keeping slot 0 (goalTx=20)
    cache.getOrCompute(200, 80, costGrid, 101);
    expect(cache.cacheMisses).toBe(FLOW_CACHE_SIZE + 1);

    // goalTx=20 should still be a cache hit
    cache.getOrCompute(20, 80, costGrid, 102);
    expect(cache.cacheHits).toBe(2);

    // invalidateAll forces recompute
    cache.invalidateAll();
    cache.getOrCompute(20, 80, costGrid, 103);
    expect(cache.cacheMisses).toBe(FLOW_CACHE_SIZE + 2);
  });
});

describe('SimWorld 120-tick stress simulation determinism', () => {
  it('produces identical state hashes across two runs with the same seed and diverges on a different seed', () => {
    const w1 = new SimWorld();
    const w2 = new SimWorld();
    const w3 = new SimWorld();

    w1.initStressScene(1337, 2500, 150);
    w2.initStressScene(1337, 2500, 150);
    w3.initStressScene(4242, 2500, 150);

    expect(w1.computeStateHash()).toBe(w2.computeStateHash());
    expect(w1.computeStateHash()).not.toBe(w3.computeStateHash());

    for (let t = 0; t < 120; t++) {
      w1.step();
      w2.step();
      w3.step();
    }

    const h1 = w1.computeStateHash();
    const h2 = w2.computeStateHash();
    const h3 = w3.computeStateHash();

    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);

    const t1 = w1.getTelemetry();
    const t2 = w2.getTelemetry();
    expect(t1.tick).toBe(120);
    expect(t1.hiveCount).toBe(t2.hiveCount);
    expect(t1.defUnitCount).toBe(t2.defUnitCount);
    expect(t1.biomass).toBe(t2.biomass);
    expect(t1.flowCacheHits).toBe(t2.flowCacheHits);
    expect(t1.flowCacheMisses).toBe(t2.flowCacheMisses);
    expect(t1.flowCacheHits).toBeGreaterThan(200);
    expect(t1.flowCacheMisses).toBe(2);
  });
});
