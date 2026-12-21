import {
  HASH_CELL_SIZE,
  HASH_CELLS,
  HASH_H,
  HASH_W,
  WORLD_H,
  WORLD_W,
} from './constants';

const INV_CELL_SIZE = 1 / HASH_CELL_SIZE;

export interface DensestCellResult {
  cx: number;
  cy: number;
  x: number;
  y: number;
  count: number;
}

/**
 * Zero-allocation 32px counting-sort spatial hash.
 * Exposes cellStart, cellCount, and sortedIds directly for zero-allocation hot loops.
 */
export class SpatialHash {
  readonly capacity: number;
  readonly cellCount = new Int32Array(HASH_CELLS);
  readonly cellStart = new Int32Array(HASH_CELLS);
  readonly cellCursor = new Int32Array(HASH_CELLS);
  readonly sortedIds: Int32Array;

  private readonly slotCell: Int32Array;
  private count = 0;

  constructor(maxEntities: number) {
    this.capacity = maxEntities;
    this.sortedIds = new Int32Array(maxEntities);
    this.slotCell = new Int32Array(maxEntities);
  }

  get entityCount(): number {
    return this.count;
  }

  /**
   * Rebuilds the spatial hash in O(activeCount + HASH_CELLS) with zero heap allocations.
   */
  rebuild(
    activeList: Int32Array,
    activeCount: number,
    xArr: Float32Array,
    yArr: Float32Array,
  ): void {
    const cellCount = this.cellCount;
    const cellStart = this.cellStart;
    const cellCursor = this.cellCursor;
    const sortedIds = this.sortedIds;
    const slotCell = this.slotCell;

    const n = activeCount < this.capacity ? activeCount : this.capacity;
    this.count = n;
    cellCount.fill(0);

    // 1. Histogram pass
    for (let i = 0; i < n; i++) {
      const id = activeList[i];
      const x = xArr[id];
      const y = yArr[id];
      let cx = x <= 0 ? 0 : (x * INV_CELL_SIZE) | 0;
      if (cx >= HASH_W) cx = HASH_W - 1;
      let cy = y <= 0 ? 0 : (y * INV_CELL_SIZE) | 0;
      if (cy >= HASH_H) cy = HASH_H - 1;
      const cell = cy * HASH_W + cx;
      slotCell[i] = cell;
      cellCount[cell]++;
    }

    // 2. Prefix sum pass
    let sum = 0;
    for (let c = 0; c < HASH_CELLS; c++) {
      cellStart[c] = sum;
      cellCursor[c] = sum;
      sum += cellCount[c];
    }

    // 3. Scatter pass
    for (let i = 0; i < n; i++) {
      const cell = slotCell[i];
      sortedIds[cellCursor[cell]++] = activeList[i];
    }
  }

  /**
   * Convenience accessor returning [start, end) into sortedIds for cell (cx, cy).
   * Hot loops should read cellStart[c] and cellCount[c] directly to avoid tuple allocation.
   */
  getCellRange(cx: number, cy: number): [number, number] {
    if (cx < 0 || cx >= HASH_W || cy < 0 || cy >= HASH_H) return [0, 0];
    const cell = cy * HASH_W + cx;
    const start = this.cellStart[cell];
    return [start, start + this.cellCount[cell]];
  }

  /**
   * Finds the nearest entity within maxRange (inclusive) using expanding Chebyshev rings.
   * Returns entity id or -1 if none found. Zero heap allocations.
   */
  queryNearest(
    x: number,
    y: number,
    maxRange: number,
    xArr: Float32Array,
    yArr: Float32Array,
    filterFn?: (id: number) => boolean,
  ): number {
    if (this.count === 0 || maxRange < 0) return -1;

    const minX = x - maxRange;
    const maxX = x + maxRange;
    const minY = y - maxRange;
    const maxY = y + maxRange;

    let minCx = minX <= 0 ? 0 : (minX * INV_CELL_SIZE) | 0;
    if (minCx >= HASH_W) return -1;
    let maxCx = maxX <= 0 ? 0 : (maxX * INV_CELL_SIZE) | 0;
    if (maxCx >= HASH_W) maxCx = HASH_W - 1;
    if (maxX < 0) return -1;

    let minCy = minY <= 0 ? 0 : (minY * INV_CELL_SIZE) | 0;
    if (minCy >= HASH_H) return -1;
    let maxCy = maxY <= 0 ? 0 : (maxY * INV_CELL_SIZE) | 0;
    if (maxCy >= HASH_H) maxCy = HASH_H - 1;
    if (maxY < 0) return -1;

    let cx0 = x <= 0 ? 0 : (x * INV_CELL_SIZE) | 0;
    if (cx0 >= HASH_W) cx0 = HASH_W - 1;
    let cy0 = y <= 0 ? 0 : (y * INV_CELL_SIZE) | 0;
    if (cy0 >= HASH_H) cy0 = HASH_H - 1;

    const inBounds = x >= 0 && x < WORLD_W && y >= 0 && y < WORLD_H;

    let maxRing = cx0 - minCx;
    let d = maxCx - cx0;
    if (d > maxRing) maxRing = d;
    d = cy0 - minCy;
    if (d > maxRing) maxRing = d;
    d = maxCy - cy0;
    if (d > maxRing) maxRing = d;

    const cellStart = this.cellStart;
    const cellCount = this.cellCount;
    const sortedIds = this.sortedIds;

    let bestId = -1;
    let bestDistSq = maxRange * maxRange;

    // Ring 0
    if (cx0 >= minCx && cx0 <= maxCx && cy0 >= minCy && cy0 <= maxCy) {
      const c0 = cy0 * HASH_W + cx0;
      const cnt = cellCount[c0];
      if (cnt > 0) {
        const start = cellStart[c0];
        const end = start + cnt;
        for (let k = start; k < end; k++) {
          const id = sortedIds[k];
          const dx = xArr[id] - x;
          const dy = yArr[id] - y;
          const d2 = dx * dx + dy * dy;
          if (d2 < bestDistSq || (bestId === -1 && d2 <= bestDistSq)) {
            if (filterFn === undefined || filterFn(id)) {
              bestDistSq = d2;
              bestId = id;
            }
          }
        }
      }
    }

    // Expanding rings r = 1..maxRing
    for (let r = 1; r <= maxRing; r++) {
      if (inBounds && r >= 2 && bestId !== -1) {
        const minPossible = (r - 1) * HASH_CELL_SIZE;
        if (minPossible * minPossible >= bestDistSq) break;
      }

      const xLo = cx0 - r > minCx ? cx0 - r : minCx;
      const xHi = cx0 + r < maxCx ? cx0 + r : maxCx;

      // Top row: cy = cy0 - r
      const topY = cy0 - r;
      if (topY >= minCy && topY <= maxCy) {
        const rowBase = topY * HASH_W;
        for (let cx = xLo; cx <= xHi; cx++) {
          const cell = rowBase + cx;
          const cnt = cellCount[cell];
          if (cnt === 0) continue;
          const start = cellStart[cell];
          const end = start + cnt;
          for (let k = start; k < end; k++) {
            const id = sortedIds[k];
            const dx = xArr[id] - x;
            const dy = yArr[id] - y;
            const d2 = dx * dx + dy * dy;
            if (d2 < bestDistSq || (bestId === -1 && d2 <= bestDistSq)) {
              if (filterFn === undefined || filterFn(id)) {
                bestDistSq = d2;
                bestId = id;
              }
            }
          }
        }
      }

      // Bottom row: cy = cy0 + r
      const botY = cy0 + r;
      if (botY >= minCy && botY <= maxCy) {
        const rowBase = botY * HASH_W;
        for (let cx = xLo; cx <= xHi; cx++) {
          const cell = rowBase + cx;
          const cnt = cellCount[cell];
          if (cnt === 0) continue;
          const start = cellStart[cell];
          const end = start + cnt;
          for (let k = start; k < end; k++) {
            const id = sortedIds[k];
            const dx = xArr[id] - x;
            const dy = yArr[id] - y;
            const d2 = dx * dx + dy * dy;
            if (d2 < bestDistSq || (bestId === -1 && d2 <= bestDistSq)) {
              if (filterFn === undefined || filterFn(id)) {
                bestDistSq = d2;
                bestId = id;
              }
            }
          }
        }
      }

      const yLo = cy0 - r + 1 > minCy ? cy0 - r + 1 : minCy;
      const yHi = cy0 + r - 1 < maxCy ? cy0 + r - 1 : maxCy;

      // Left column: cx = cx0 - r
      const leftX = cx0 - r;
      if (leftX >= minCx && leftX <= maxCx) {
        for (let cy = yLo; cy <= yHi; cy++) {
          const cell = cy * HASH_W + leftX;
          const cnt = cellCount[cell];
          if (cnt === 0) continue;
          const start = cellStart[cell];
          const end = start + cnt;
          for (let k = start; k < end; k++) {
            const id = sortedIds[k];
            const dx = xArr[id] - x;
            const dy = yArr[id] - y;
            const d2 = dx * dx + dy * dy;
            if (d2 < bestDistSq || (bestId === -1 && d2 <= bestDistSq)) {
              if (filterFn === undefined || filterFn(id)) {
                bestDistSq = d2;
                bestId = id;
              }
            }
          }
        }
      }

      // Right column: cx = cx0 + r
      const rightX = cx0 + r;
      if (rightX >= minCx && rightX <= maxCx) {
        for (let cy = yLo; cy <= yHi; cy++) {
          const cell = cy * HASH_W + rightX;
          const cnt = cellCount[cell];
          if (cnt === 0) continue;
          const start = cellStart[cell];
          const end = start + cnt;
          for (let k = start; k < end; k++) {
            const id = sortedIds[k];
            const dx = xArr[id] - x;
            const dy = yArr[id] - y;
            const d2 = dx * dx + dy * dy;
            if (d2 < bestDistSq || (bestId === -1 && d2 <= bestDistSq)) {
              if (filterFn === undefined || filterFn(id)) {
                bestDistSq = d2;
                bestId = id;
              }
            }
          }
        }
      }
    }

    return bestId;
  }

  /**
   * Finds the cell with the highest entity count within the given world-space AABB
   * that meets at least minCount. Returns null if no cell qualifies.
   */
  findDensestCell(
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    minCount = 1,
  ): DensestCellResult | null {
    if (this.count === 0 || maxX < 0 || maxY < 0 || minX >= WORLD_W || minY >= WORLD_H) {
      return null;
    }

    let cx0 = minX <= 0 ? 0 : (minX * INV_CELL_SIZE) | 0;
    if (cx0 >= HASH_W) cx0 = HASH_W - 1;
    let cx1 = maxX <= 0 ? 0 : (maxX * INV_CELL_SIZE) | 0;
    if (cx1 >= HASH_W) cx1 = HASH_W - 1;

    let cy0 = minY <= 0 ? 0 : (minY * INV_CELL_SIZE) | 0;
    if (cy0 >= HASH_H) cy0 = HASH_H - 1;
    let cy1 = maxY <= 0 ? 0 : (maxY * INV_CELL_SIZE) | 0;
    if (cy1 >= HASH_H) cy1 = HASH_H - 1;

    if (cx0 > cx1 || cy0 > cy1) return null;

    const cellCount = this.cellCount;
    let bestCount = minCount - 1;
    let bestCx = -1;
    let bestCy = -1;

    for (let cy = cy0; cy <= cy1; cy++) {
      const rowBase = cy * HASH_W;
      for (let cx = cx0; cx <= cx1; cx++) {
        const c = cellCount[rowBase + cx];
        if (c > bestCount) {
          bestCount = c;
          bestCx = cx;
          bestCy = cy;
        }
      }
    }

    if (bestCx === -1) return null;
    return {
      cx: bestCx,
      cy: bestCy,
      x: (bestCx + 0.5) * HASH_CELL_SIZE,
      y: (bestCy + 0.5) * HASH_CELL_SIZE,
      count: bestCount,
    };
  }
}
