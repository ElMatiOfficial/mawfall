import {
  FLOW_CACHE_SIZE,
  FLOW_IMPASSABLE,
  FLOW_WALL_COST,
  MAP_H,
  MAP_TILES,
  MAP_W,
  TILE_SIZE,
} from './constants';

const NUM_BUCKETS = 256;
const BUCKET_MASK = NUM_BUCKETS - 1;
const UNREACHABLE = 0xffff;
const INV_TILE_SIZE = 1 / TILE_SIZE;
const DIAG_FIXED = 90; // ~127 / sqrt(2)

export interface FlowFieldEntry {
  goalTx: number;
  goalTy: number;
  lastUsedTick: number;
  valid: boolean;
  readonly dirX: Int8Array;
  readonly dirY: Int8Array;
  readonly dist: Uint16Array;
}

/**
 * Bucketed Dial's algorithm Dijkstra flow field with 16-entry LRU cache.
 * Zero per-compute heap allocations via preallocated intrusive doubly-linked bucket lists.
 */
export class FlowFieldCache {
  readonly entries: FlowFieldEntry[];
  cacheHits = 0;
  cacheMisses = 0;

  // Preallocated scratch buffers for Dial's circular bucketed queue
  private readonly bucketHead = new Int32Array(NUM_BUCKETS);
  private readonly nodePrev = new Int32Array(MAP_TILES);
  private readonly nodeNext = new Int32Array(MAP_TILES);
  private readonly nodeInBucket = new Int16Array(MAP_TILES);

  constructor() {
    this.entries = new Array<FlowFieldEntry>(FLOW_CACHE_SIZE);
    for (let i = 0; i < FLOW_CACHE_SIZE; i++) {
      this.entries[i] = {
        goalTx: -1,
        goalTy: -1,
        lastUsedTick: -1,
        valid: false,
        dirX: new Int8Array(MAP_TILES),
        dirY: new Int8Array(MAP_TILES),
        dist: new Uint16Array(MAP_TILES),
      };
    }
  }

  /** Marks all cached entries invalid (call when Ramparts/Gates/structures change). */
  invalidateAll(): void {
    const entries = this.entries;
    for (let i = 0; i < FLOW_CACHE_SIZE; i++) {
      entries[i].valid = false;
    }
  }

  /** Invalidates all entries and resets hit/miss counters. */
  reset(): void {
    this.invalidateAll();
    this.cacheHits = 0;
    this.cacheMisses = 0;
  }

  /**
   * Returns a cached flow field for (goalTx, goalTy), or computes it via Dial's algorithm
   * into an invalid or LRU-evicted entry. Zero heap allocations.
   */
  getOrCompute(
    goalTx: number,
    goalTy: number,
    costGrid: Uint8Array,
    currentTick: number,
  ): FlowFieldEntry {
    const gtx = goalTx < 0 ? 0 : goalTx >= MAP_W ? MAP_W - 1 : goalTx | 0;
    const gty = goalTy < 0 ? 0 : goalTy >= MAP_H ? MAP_H - 1 : goalTy | 0;

    const entries = this.entries;
    let victimIdx = 0;
    let oldestTick = Infinity;

    for (let i = 0; i < FLOW_CACHE_SIZE; i++) {
      const e = entries[i];
      if (e.valid && e.goalTx === gtx && e.goalTy === gty) {
        e.lastUsedTick = currentTick;
        this.cacheHits++;
        return e;
      }
      if (!e.valid) {
        oldestTick = -Infinity;
        victimIdx = i;
      } else if (e.lastUsedTick < oldestTick) {
        oldestTick = e.lastUsedTick;
        victimIdx = i;
      }
    }

    this.cacheMisses++;
    const entry = entries[victimIdx];
    entry.goalTx = gtx;
    entry.goalTy = gty;
    entry.lastUsedTick = currentTick;
    entry.valid = true;

    this.computeField(entry, gtx, gty, costGrid);
    return entry;
  }

  /**
   * Samples normalized flow direction at world position (wx, wy) and writes
   * (dx, dy) into out[offset] and out[offset + 1]. Zero heap allocations.
   */
  sampleDir(
    field: FlowFieldEntry,
    wx: number,
    wy: number,
    out: Float32Array,
    offset: number,
  ): void {
    let tx = wx <= 0 ? 0 : (wx * INV_TILE_SIZE) | 0;
    if (tx >= MAP_W) tx = MAP_W - 1;
    let ty = wy <= 0 ? 0 : (wy * INV_TILE_SIZE) | 0;
    if (ty >= MAP_H) ty = MAP_H - 1;

    const idx = ty * MAP_W + tx;
    const dx = field.dirX[idx];
    const dy = field.dirY[idx];

    if (dx === 0 && dy === 0) {
      if (tx === field.goalTx && ty === field.goalTy) {
        const gx = (field.goalTx + 0.5) * TILE_SIZE - wx;
        const gy = (field.goalTy + 0.5) * TILE_SIZE - wy;
        const lenSq = gx * gx + gy * gy;
        if (lenSq > 1e-4) {
          const inv = 1 / Math.sqrt(lenSq);
          out[offset] = gx * inv;
          out[offset + 1] = gy * inv;
          return;
        }
      }
      out[offset] = 0;
      out[offset + 1] = 0;
      return;
    }

    const inv = 1 / Math.sqrt(dx * dx + dy * dy);
    out[offset] = dx * inv;
    out[offset + 1] = dy * inv;
  }

  private computeField(
    entry: FlowFieldEntry,
    gtx: number,
    gty: number,
    costGrid: Uint8Array,
  ): void {
    const dist = entry.dist;
    const dirX = entry.dirX;
    const dirY = entry.dirY;
    const bucketHead = this.bucketHead;
    const nodePrev = this.nodePrev;
    const nodeNext = this.nodeNext;
    const nodeInBucket = this.nodeInBucket;

    dist.fill(UNREACHABLE);
    bucketHead.fill(-1);
    nodeInBucket.fill(-1);

    let queuedCount = 0;

    // Seed goal tile
    const goalIdx = gty * MAP_W + gtx;
    dist[goalIdx] = 0;
    nodePrev[goalIdx] = -1;
    nodeNext[goalIdx] = -1;
    bucketHead[0] = goalIdx;
    nodeInBucket[goalIdx] = 0;
    queuedCount = 1;

    // If goal lies strictly inside an impassable region with no passable cardinal neighbors,
    // seed the nearest passable ring so units navigate to the closest shoreline/edge.
    if (costGrid[goalIdx] === FLOW_IMPASSABLE) {
      let hasPassableAdj = false;
      if (gtx > 0 && costGrid[goalIdx - 1] !== FLOW_IMPASSABLE) hasPassableAdj = true;
      else if (gtx < MAP_W - 1 && costGrid[goalIdx + 1] !== FLOW_IMPASSABLE) hasPassableAdj = true;
      else if (gty > 0 && costGrid[goalIdx - MAP_W] !== FLOW_IMPASSABLE) hasPassableAdj = true;
      else if (gty < MAP_H - 1 && costGrid[goalIdx + MAP_W] !== FLOW_IMPASSABLE) {
        hasPassableAdj = true;
      }

      if (!hasPassableAdj) {
        for (let r = 1; r <= 6; r++) {
          let found = false;
          const xLo = gtx - r > 0 ? gtx - r : 0;
          const xHi = gtx + r < MAP_W - 1 ? gtx + r : MAP_W - 1;
          const yLo = gty - r > 0 ? gty - r : 0;
          const yHi = gty + r < MAP_H - 1 ? gty + r : MAP_H - 1;
          for (let y = yLo; y <= yHi; y++) {
            const row = y * MAP_W;
            for (let x = xLo; x <= xHi; x++) {
              if (x !== gtx - r && x !== gtx + r && y !== gty - r && y !== gty + r) continue;
              const idx = row + x;
              if (costGrid[idx] !== FLOW_IMPASSABLE && dist[idx] === UNREACHABLE) {
                dist[idx] = 0;
                const oldHead = bucketHead[0];
                nodePrev[idx] = -1;
                nodeNext[idx] = oldHead;
                if (oldHead !== -1) nodePrev[oldHead] = idx;
                bucketHead[0] = idx;
                nodeInBucket[idx] = 0;
                queuedCount++;
                found = true;
              }
            }
          }
          if (found) break;
        }
      }
    }

    // Dial's algorithm main loop
    let curBucket = 0;
    while (queuedCount > 0) {
      while (bucketHead[curBucket] === -1) {
        curBucket = (curBucket + 1) & BUCKET_MASK;
      }

      const tile = bucketHead[curBucket];
      const nextHead = nodeNext[tile];
      bucketHead[curBucket] = nextHead;
      if (nextHead !== -1) nodePrev[nextHead] = -1;
      nodeInBucket[tile] = -1;
      queuedCount--;

      const d = dist[tile];
      const ty = (tile / MAP_W) | 0;
      const tx = tile - ty * MAP_W;

      const hasL = tx > 0;
      const hasR = tx < MAP_W - 1;
      const hasU = ty > 0;
      const hasD = ty < MAP_H - 1;

      // Cardinal neighbor costs (reused for diagonal corner checks)
      const cL = hasL ? costGrid[tile - 1] : FLOW_IMPASSABLE;
      const cR = hasR ? costGrid[tile + 1] : FLOW_IMPASSABLE;
      const cU = hasU ? costGrid[tile - MAP_W] : FLOW_IMPASSABLE;
      const cD = hasD ? costGrid[tile + MAP_W] : FLOW_IMPASSABLE;

      // Left
      if (cL !== FLOW_IMPASSABLE) {
        const n = tile - 1;
        const step = cL <= 0 ? 2 : cL > 127 ? 255 : cL << 1;
        const nd = d + step;
        if (nd < dist[n] && nd < UNREACHABLE) {
          const oldB = nodeInBucket[n];
          if (oldB !== -1) {
            const p = nodePrev[n];
            const nx = nodeNext[n];
            if (p !== -1) nodeNext[p] = nx;
            else bucketHead[oldB] = nx;
            if (nx !== -1) nodePrev[nx] = p;
          } else {
            queuedCount++;
          }
          dist[n] = nd;
          const b = nd & BUCKET_MASK;
          const h = bucketHead[b];
          nodePrev[n] = -1;
          nodeNext[n] = h;
          if (h !== -1) nodePrev[h] = n;
          bucketHead[b] = n;
          nodeInBucket[n] = b;
        }
      }

      // Right
      if (cR !== FLOW_IMPASSABLE) {
        const n = tile + 1;
        const step = cR <= 0 ? 2 : cR > 127 ? 255 : cR << 1;
        const nd = d + step;
        if (nd < dist[n] && nd < UNREACHABLE) {
          const oldB = nodeInBucket[n];
          if (oldB !== -1) {
            const p = nodePrev[n];
            const nx = nodeNext[n];
            if (p !== -1) nodeNext[p] = nx;
            else bucketHead[oldB] = nx;
            if (nx !== -1) nodePrev[nx] = p;
          } else {
            queuedCount++;
          }
          dist[n] = nd;
          const b = nd & BUCKET_MASK;
          const h = bucketHead[b];
          nodePrev[n] = -1;
          nodeNext[n] = h;
          if (h !== -1) nodePrev[h] = n;
          bucketHead[b] = n;
          nodeInBucket[n] = b;
        }
      }

      // Up
      if (cU !== FLOW_IMPASSABLE) {
        const n = tile - MAP_W;
        const step = cU <= 0 ? 2 : cU > 127 ? 255 : cU << 1;
        const nd = d + step;
        if (nd < dist[n] && nd < UNREACHABLE) {
          const oldB = nodeInBucket[n];
          if (oldB !== -1) {
            const p = nodePrev[n];
            const nx = nodeNext[n];
            if (p !== -1) nodeNext[p] = nx;
            else bucketHead[oldB] = nx;
            if (nx !== -1) nodePrev[nx] = p;
          } else {
            queuedCount++;
          }
          dist[n] = nd;
          const b = nd & BUCKET_MASK;
          const h = bucketHead[b];
          nodePrev[n] = -1;
          nodeNext[n] = h;
          if (h !== -1) nodePrev[h] = n;
          bucketHead[b] = n;
          nodeInBucket[n] = b;
        }
      }

      // Down
      if (cD !== FLOW_IMPASSABLE) {
        const n = tile + MAP_W;
        const step = cD <= 0 ? 2 : cD > 127 ? 255 : cD << 1;
        const nd = d + step;
        if (nd < dist[n] && nd < UNREACHABLE) {
          const oldB = nodeInBucket[n];
          if (oldB !== -1) {
            const p = nodePrev[n];
            const nx = nodeNext[n];
            if (p !== -1) nodeNext[p] = nx;
            else bucketHead[oldB] = nx;
            if (nx !== -1) nodePrev[nx] = p;
          } else {
            queuedCount++;
          }
          dist[n] = nd;
          const b = nd & BUCKET_MASK;
          const h = bucketHead[b];
          nodePrev[n] = -1;
          nodeNext[n] = h;
          if (h !== -1) nodePrev[h] = n;
          bucketHead[b] = n;
          nodeInBucket[n] = b;
        }
      }

      // Diagonals (prevent corner cutting across impassables or Ramparts)
      const openL = cL < FLOW_WALL_COST;
      const openR = cR < FLOW_WALL_COST;
      const openU = cU < FLOW_WALL_COST;
      const openD = cD < FLOW_WALL_COST;

      // Up-Left
      if (openU && openL) {
        const n = tile - MAP_W - 1;
        const c = costGrid[n];
        if (c !== FLOW_IMPASSABLE) {
          const step = c <= 0 ? 3 : c > 85 ? 255 : c * 3;
          const nd = d + step;
          if (nd < dist[n] && nd < UNREACHABLE) {
            const oldB = nodeInBucket[n];
            if (oldB !== -1) {
              const p = nodePrev[n];
              const nx = nodeNext[n];
              if (p !== -1) nodeNext[p] = nx;
              else bucketHead[oldB] = nx;
              if (nx !== -1) nodePrev[nx] = p;
            } else {
              queuedCount++;
            }
            dist[n] = nd;
            const b = nd & BUCKET_MASK;
            const h = bucketHead[b];
            nodePrev[n] = -1;
            nodeNext[n] = h;
            if (h !== -1) nodePrev[h] = n;
            bucketHead[b] = n;
            nodeInBucket[n] = b;
          }
        }
      }

      // Up-Right
      if (openU && openR) {
        const n = tile - MAP_W + 1;
        const c = costGrid[n];
        if (c !== FLOW_IMPASSABLE) {
          const step = c <= 0 ? 3 : c > 85 ? 255 : c * 3;
          const nd = d + step;
          if (nd < dist[n] && nd < UNREACHABLE) {
            const oldB = nodeInBucket[n];
            if (oldB !== -1) {
              const p = nodePrev[n];
              const nx = nodeNext[n];
              if (p !== -1) nodeNext[p] = nx;
              else bucketHead[oldB] = nx;
              if (nx !== -1) nodePrev[nx] = p;
            } else {
              queuedCount++;
            }
            dist[n] = nd;
            const b = nd & BUCKET_MASK;
            const h = bucketHead[b];
            nodePrev[n] = -1;
            nodeNext[n] = h;
            if (h !== -1) nodePrev[h] = n;
            bucketHead[b] = n;
            nodeInBucket[n] = b;
          }
        }
      }

      // Down-Left
      if (openD && openL) {
        const n = tile + MAP_W - 1;
        const c = costGrid[n];
        if (c !== FLOW_IMPASSABLE) {
          const step = c <= 0 ? 3 : c > 85 ? 255 : c * 3;
          const nd = d + step;
          if (nd < dist[n] && nd < UNREACHABLE) {
            const oldB = nodeInBucket[n];
            if (oldB !== -1) {
              const p = nodePrev[n];
              const nx = nodeNext[n];
              if (p !== -1) nodeNext[p] = nx;
              else bucketHead[oldB] = nx;
              if (nx !== -1) nodePrev[nx] = p;
            } else {
              queuedCount++;
            }
            dist[n] = nd;
            const b = nd & BUCKET_MASK;
            const h = bucketHead[b];
            nodePrev[n] = -1;
            nodeNext[n] = h;
            if (h !== -1) nodePrev[h] = n;
            bucketHead[b] = n;
            nodeInBucket[n] = b;
          }
        }
      }

      // Down-Right
      if (openD && openR) {
        const n = tile + MAP_W + 1;
        const c = costGrid[n];
        if (c !== FLOW_IMPASSABLE) {
          const step = c <= 0 ? 3 : c > 85 ? 255 : c * 3;
          const nd = d + step;
          if (nd < dist[n] && nd < UNREACHABLE) {
            const oldB = nodeInBucket[n];
            if (oldB !== -1) {
              const p = nodePrev[n];
              const nx = nodeNext[n];
              if (p !== -1) nodeNext[p] = nx;
              else bucketHead[oldB] = nx;
              if (nx !== -1) nodePrev[nx] = p;
            } else {
              queuedCount++;
            }
            dist[n] = nd;
            const b = nd & BUCKET_MASK;
            const h = bucketHead[b];
            nodePrev[n] = -1;
            nodeNext[n] = h;
            if (h !== -1) nodePrev[h] = n;
            bucketHead[b] = n;
            nodeInBucket[n] = b;
          }
        }
      }
    }

    // Build direction vectors (dirX, dirY in fixed-point -127..127)
    for (let y = 0; y < MAP_H; y++) {
      const row = y * MAP_W;
      const hasU = y > 0;
      const hasD = y < MAP_H - 1;
      for (let x = 0; x < MAP_W; x++) {
        const t = row + x;
        const d0 = dist[t];
        if (d0 === UNREACHABLE || d0 === 0) {
          dirX[t] = 0;
          dirY[t] = 0;
          continue;
        }

        const hasL = x > 0;
        const hasR = x < MAP_W - 1;

        let bestDist = d0;
        let bestOx = 0;
        let bestOy = 0;

        // Cardinal neighbors
        const dL = hasL ? dist[t - 1] : UNREACHABLE;
        const dR = hasR ? dist[t + 1] : UNREACHABLE;
        const dU = hasU ? dist[t - MAP_W] : UNREACHABLE;
        const dD = hasD ? dist[t + MAP_W] : UNREACHABLE;

        if (dL < bestDist) {
          bestDist = dL;
          bestOx = -1;
          bestOy = 0;
        }
        if (dR < bestDist) {
          bestDist = dR;
          bestOx = 1;
          bestOy = 0;
        }
        if (dU < bestDist) {
          bestDist = dU;
          bestOx = 0;
          bestOy = -1;
        }
        if (dD < bestDist) {
          bestDist = dD;
          bestOx = 0;
          bestOy = 1;
        }

        const cL = hasL ? costGrid[t - 1] : FLOW_IMPASSABLE;
        const cR = hasR ? costGrid[t + 1] : FLOW_IMPASSABLE;
        const cU = hasU ? costGrid[t - MAP_W] : FLOW_IMPASSABLE;
        const cD = hasD ? costGrid[t + MAP_W] : FLOW_IMPASSABLE;

        const openL = cL < FLOW_WALL_COST;
        const openR = cR < FLOW_WALL_COST;
        const openU = cU < FLOW_WALL_COST;
        const openD = cD < FLOW_WALL_COST;

        let dUL = UNREACHABLE;
        let dUR = UNREACHABLE;
        let dDL = UNREACHABLE;
        let dDR = UNREACHABLE;

        if (openU && openL) {
          dUL = dist[t - MAP_W - 1];
          if (dUL < bestDist) {
            bestDist = dUL;
            bestOx = -1;
            bestOy = -1;
          }
        }
        if (openU && openR) {
          dUR = dist[t - MAP_W + 1];
          if (dUR < bestDist) {
            bestDist = dUR;
            bestOx = 1;
            bestOy = -1;
          }
        }
        if (openD && openL) {
          dDL = dist[t + MAP_W - 1];
          if (dDL < bestDist) {
            bestDist = dDL;
            bestOx = -1;
            bestOy = 1;
          }
        }
        if (openD && openR) {
          dDR = dist[t + MAP_W + 1];
          if (dDR < bestDist) {
            bestDist = dDR;
            bestOx = 1;
            bestOy = 1;
          }
        }

        // Smooth central gradient in completely open space (away from walls/impassables)
        if (
          openL &&
          openR &&
          openU &&
          openD &&
          costGrid[t] < FLOW_WALL_COST &&
          dL < UNREACHABLE &&
          dR < UNREACHABLE &&
          dU < UNREACHABLE &&
          dD < UNREACHABLE &&
          dUL < UNREACHABLE &&
          dUR < UNREACHABLE &&
          dDL < UNREACHABLE &&
          dDR < UNREACHABLE &&
          costGrid[t - MAP_W - 1] < FLOW_WALL_COST &&
          costGrid[t - MAP_W + 1] < FLOW_WALL_COST &&
          costGrid[t + MAP_W - 1] < FLOW_WALL_COST &&
          costGrid[t + MAP_W + 1] < FLOW_WALL_COST
        ) {
          const gx = dL - dR;
          const gy = dU - dD;
          if ((gx !== 0 || gy !== 0) && gx * bestOx + gy * bestOy > 0) {
            const inv = 127 / Math.sqrt(gx * gx + gy * gy);
            dirX[t] = Math.round(gx * inv);
            dirY[t] = Math.round(gy * inv);
            continue;
          }
        }

        // Obstacle-safe exact best-neighbor steering
        if (bestOx !== 0 && bestOy !== 0) {
          dirX[t] = bestOx * DIAG_FIXED;
          dirY[t] = bestOy * DIAG_FIXED;
        } else {
          dirX[t] = bestOx * 127;
          dirY[t] = bestOy * 127;
        }
      }
    }
  }
}
