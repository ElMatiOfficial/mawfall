import { ADAPTATION_COSTS } from '../data/adaptations';
import { DEF_STRUCTURES } from '../data/defenders';
import { STRAINS } from '../data/strains';
import { ECONOMY_CONFIG, HIVE_STRUCTURES } from '../data/structures';
import {
  BLOOM_THRESHOLD,
  DAMAGE_TYPE_COUNT,
  DefStructId,
  DefUnitId,
  FLOW_WALL_COST,
  HiveStructId,
  MAP_H,
  MAP_W,
  MAX_HIVE_STRUCTS,
  STRAIN_COUNT,
  StrainId,
  TerrainId,
  TICK_RATE,
  TILE_SIZE,
  WORLD_H,
  WORLD_W,
  type DamageKind,
  type StrainType,
} from '../sim/constants';
import {
  birthCantor,
  canEvolveAdaptation,
  canPlaceStructure,
  evolveAdaptation,
  getMusterCounts,
  placeStructure,
  releaseWave,
  selectLandingZone,
  setAutoRelease,
  setMusterPoint,
  setWaveTarget,
  upgradeStructure,
} from '../sim/simulation';
import type { PlanetId } from '../sim/types';
import type { SimWorld } from '../sim/world';

const INV_TILE = 1 / TILE_SIZE;
const DECISION_INTERVAL_TICKS = 15; // 0.5 sim-seconds
const MAX_PITS = 56;
const MAX_GUTS = 16;
const MAX_SPIRES = 22;

interface Point2 {
  x: number;
  y: number;
}

interface TileScore {
  tx: number;
  ty: number;
  score: number;
}

const PLANET_STRAIN_WEIGHTS: Record<PlanetId, Readonly<Record<StrainType, number>>> = {
  tutorial: {
    [StrainId.Skitterling]: 0.55,
    [StrainId.Scythejaw]: 0.25,
    [StrainId.Retcher]: 0.20,
    [StrainId.Bulwark]: 0,
    [StrainId.Murmur]: 0,
    [StrainId.Delver]: 0,
    [StrainId.Cantor]: 0,
  },
  oriel: {
    [StrainId.Skitterling]: 0.55,
    [StrainId.Scythejaw]: 0.25,
    [StrainId.Retcher]: 0.20,
    [StrainId.Bulwark]: 0,
    [StrainId.Murmur]: 0,
    [StrainId.Delver]: 0,
    [StrainId.Cantor]: 0,
  },
  rimeholt: {
    [StrainId.Skitterling]: 0.35,
    [StrainId.Scythejaw]: 0.25,
    [StrainId.Retcher]: 0.15,
    [StrainId.Bulwark]: 0.10,
    [StrainId.Murmur]: 0.10,
    [StrainId.Delver]: 0.05,
    [StrainId.Cantor]: 0,
  },
  vitrine: {
    [StrainId.Skitterling]: 0.30,
    [StrainId.Scythejaw]: 0.20,
    [StrainId.Retcher]: 0.15,
    [StrainId.Bulwark]: 0.15,
    [StrainId.Murmur]: 0.15,
    [StrainId.Delver]: 0.05,
    [StrainId.Cantor]: 0,
  },
};

const PIT_STRAINS: readonly StrainType[] = [
  StrainId.Skitterling,
  StrainId.Scythejaw,
  StrainId.Retcher,
  StrainId.Bulwark,
  StrainId.Murmur,
  StrainId.Delver,
];

function clampTileX(tx: number): number {
  return tx < 1 ? 1 : tx >= MAP_W - 2 ? MAP_W - 2 : tx;
}

function clampTileY(ty: number): number {
  return ty < 1 ? 1 : ty >= MAP_H - 2 ? MAP_H - 2 : ty;
}

function distSq(x0: number, y0: number, x1: number, y1: number): number {
  const dx = x1 - x0;
  const dy = y1 - y0;
  return dx * dx + dy * dy;
}

/**
 * Deterministic planet-aware macro & wave-control Autoplayer.
 * Works identically in headless Node balance runs and live browser ?autoplay=1 sessions.
 */
export class Autoplayer {
  private planetId: PlanetId;
  private landed = false;
  private initializedPlay = false;
  private lastDecisionTick = -100;
  private lastReleaseTick = 0;
  private earlySweepReleased = false;
  private spireExpandToggle = 0;

  // Preallocated scratch buffers (zero per-tick heap allocations)
  private readonly musterCounts = new Int32Array(STRAIN_COUNT);
  private readonly pitStrainCounts = new Int32Array(STRAIN_COUNT);
  private readonly anchorIds = new Int32Array(MAX_HIVE_STRUCTS);
  private readonly anchorTx = new Int16Array(MAX_HIVE_STRUCTS);
  private readonly anchorTy = new Int16Array(MAX_HIVE_STRUCTS);
  private readonly threatPoint: Point2 = { x: 0, y: 0 };
  private readonly targetPoint: Point2 = { x: 0, y: 0 };
  private readonly goalPoint: Point2 = { x: 0, y: 0 };
  private readonly tmpTile: TileScore = { tx: -1, ty: -1, score: -Infinity };

  constructor(planetId: PlanetId = 'oriel') {
    this.planetId = planetId;
  }

  reset(planetId: PlanetId): void {
    this.planetId = planetId;
    this.landed = false;
    this.initializedPlay = false;
    this.lastDecisionTick = -100;
    this.lastReleaseTick = 0;
    this.earlySweepReleased = false;
    this.spireExpandToggle = 0;
    this.musterCounts.fill(0);
    this.pitStrainCounts.fill(0);
  }

  private getPreferredLandingZone(): number {
    // 0 = West Meadows (Oriel), 0 = North Tundra (Rimeholt), 0 = East Oasis Rim (Vitrine)
    return 0;
  }

  step(world: SimWorld): void {
    if (world.planetId !== this.planetId) {
      this.reset(world.planetId);
    }

    if (world.phase === 'landing') {
      if (!this.landed && world.landingTimer <= 0) {
        this.landed = true;
        selectLandingZone(world, this.getPreferredLandingZone());
      }
      return;
    }

    if (world.phase !== 'play') {
      return;
    }

    if (!this.initializedPlay) {
      this.initializedPlay = true;
      setAutoRelease(world, 0);
      this.lastDecisionTick = -100;
    }

    if (world.tick - this.lastDecisionTick < DECISION_INTERVAL_TICKS) {
      return;
    }
    this.lastDecisionTick = world.tick;

    const hs = world.hiveStructs;
    const hsActive = hs.activeList;
    const hsCount = hs.activeCount;
    const hsKind = hs.kind;
    const hsX = hs.x;
    const hsY = hs.y;
    const hsTx = hs.tileX;
    const hsTy = hs.tileY;
    const hsStrain = hs.spawnStrain;

    // 1. Survey Hive structures and Bloom anchors
    let broodId = -1;
    let pitCount = 0;
    let gutCount = 0;
    let spireCount = 0;
    let anchorCount = 0;
    this.pitStrainCounts.fill(0);

    for (let i = 0; i < hsCount; i++) {
      const id = hsActive[i];
      const kind = hsKind[id];
      if (kind === HiveStructId.Broodheart) {
        broodId = id;
        this.anchorIds[anchorCount] = id;
        this.anchorTx[anchorCount] = hsTx[id] + 2;
        this.anchorTy[anchorCount] = hsTy[id] + 2;
        anchorCount++;
      } else if (kind === HiveStructId.BirthingPit) {
        pitCount++;
        const st = hsStrain[id];
        if (st < STRAIN_COUNT) {
          this.pitStrainCounts[st]++;
        }
      } else if (kind === HiveStructId.GutPool) {
        gutCount++;
      } else if (kind === HiveStructId.ChoirSpire) {
        spireCount++;
        this.anchorIds[anchorCount] = id;
        this.anchorTx[anchorCount] = hsTx[id];
        this.anchorTy[anchorCount] = hsTy[id];
        anchorCount++;
      } else if (kind === HiveStructId.Breach) {
        this.anchorIds[anchorCount] = id;
        this.anchorTx[anchorCount] = hsTx[id] + 1;
        this.anchorTy[anchorCount] = hsTy[id] + 1;
        anchorCount++;
      }
    }

    if (broodId === -1) {
      return;
    }

    const broodX = hsX[broodId];
    const broodY = hsY[broodId];
    const broodTx = hsTx[broodId] + 2;
    const broodTy = hsTy[broodId] + 2;
    const simTime = world.tick / TICK_RATE;
    const openingComplete = pitCount >= 2 && gutCount >= 1;

    // 2. Death-Learning: evolve available adaptations once opening is running
    if (openingComplete) {
      this.tryEvolveAdaptations(world, pitCount);
    }

    // 3. Birth Cantor as soon as affordable when unlocked (Vitrine / post-Rimeholt)
    if (openingComplete && pitCount >= 3) {
      this.tryBirthCantor(world);
    }

    // 4. Determine primary combat target, front anchor, and base defense threats
    const threatPos = this.findImmediateBaseThreat(world, broodX, broodY);
    const primaryTarget = this.selectStrategicTarget(world, broodX, broodY, simTime);

    // 5. Advance Muster point to safest forward Choir Spire
    this.updateForwardMuster(world, broodX, broodY, primaryTarget.x, primaryTarget.y);

    // 6. Execute macro construction & upgrades (up to 3 actions when biomass is abundant)
    const maxActions = world.biomass >= 500 ? 3 : world.biomass >= 260 ? 2 : 1;
    for (let action = 0; action < maxActions; action++) {
      const acted = this.runBuildAction(
        world,
        broodTx,
        broodTy,
        broodX,
        broodY,
        pitCount,
        gutCount,
        spireCount,
        anchorCount,
        simTime,
        primaryTarget.x,
        primaryTarget.y,
      );
      if (!acted) break;

      // Refresh lightweight counts after a build action
      pitCount = 0;
      gutCount = 0;
      spireCount = 0;
      anchorCount = 0;
      this.pitStrainCounts.fill(0);
      for (let i = 0; i < hs.activeCount; i++) {
        const id = hs.activeList[i];
        const kind = hs.kind[id];
        if (kind === HiveStructId.Broodheart) {
          this.anchorIds[anchorCount] = id;
          this.anchorTx[anchorCount] = hs.tileX[id] + 2;
          this.anchorTy[anchorCount] = hs.tileY[id] + 2;
          anchorCount++;
        } else if (kind === HiveStructId.BirthingPit) {
          pitCount++;
          const st = hs.spawnStrain[id];
          if (st < STRAIN_COUNT) this.pitStrainCounts[st]++;
        } else if (kind === HiveStructId.GutPool) {
          gutCount++;
        } else if (kind === HiveStructId.ChoirSpire) {
          spireCount++;
          this.anchorIds[anchorCount] = id;
          this.anchorTx[anchorCount] = hs.tileX[id];
          this.anchorTy[anchorCount] = hs.tileY[id];
          anchorCount++;
        } else if (kind === HiveStructId.Breach) {
          this.anchorIds[anchorCount] = id;
          this.anchorTx[anchorCount] = hs.tileX[id] + 1;
          this.anchorTy[anchorCount] = hs.tileY[id] + 1;
          anchorCount++;
        }
      }
    }

    // 7. Set wave target and decide whether to release a wave
    const musterTotal = getMusterCounts(world, this.musterCounts);

    if (threatPos !== null && musterTotal >= 25) {
      setWaveTarget(world, threatPos.x, threatPos.y);
      if (releaseWave(world) > 0) {
        this.lastReleaseTick = world.tick;
      }
      return;
    }

    // Update strategic wave target if shifted meaningfully
    if (distSq(world.targetX, world.targetY, primaryTarget.x, primaryTarget.y) > 24 * 24) {
      setWaveTarget(world, primaryTarget.x, primaryTarget.y);
    }

    this.maybeReleaseWave(world, musterTotal, simTime);
  }

  private tryEvolveAdaptations(world: SimWorld, pitCount: number): void {
    for (let d = 0; d < DAMAGE_TYPE_COUNT; d++) {
      const dmg = d as DamageKind;
      if (!canEvolveAdaptation(world, dmg)) continue;
      const rank = world.adaptationRank[dmg];
      const cost = ADAPTATION_COSTS[rank] ?? 9999;
      // Ensure we keep enough biomass to keep pits running on rank 2/3 evolutions
      const minReserve = rank === 0 ? 0 : rank === 1 ? 60 : 120;
      if (rank === 0 || pitCount >= 4 || world.biomass >= cost + minReserve) {
        evolveAdaptation(world, dmg);
      }
    }
  }

  private tryBirthCantor(world: SimWorld): void {
    if (!world.bonuses.unlockedStrains.includes(StrainId.Cantor)) return;
    if (world.biomass < STRAINS[StrainId.Cantor].cost) return;

    // Count currently alive Cantors
    let liveCantors = 0;
    const hive = world.hive;
    const active = hive.activeList;
    const count = hive.activeCount;
    const strains = hive.strain;
    for (let i = 0; i < count; i++) {
      if (strains[active[i]] === StrainId.Cantor) {
        liveCantors++;
      }
    }
    if (liveCantors < world.bonuses.maxCantors) {
      birthCantor(world);
    }
  }

  private findImmediateBaseThreat(
    world: SimWorld,
    broodX: number,
    broodY: number,
  ): Point2 | null {
    const du = world.defUnits;
    const active = du.activeList;
    const count = du.activeCount;
    const kind = du.kind;
    const dx = du.x;
    const dy = du.y;

    const hs = world.hiveStructs;
    const hsActive = hs.activeList;
    const hsCount = hs.activeCount;
    const hsX = hs.x;
    const hsY = hs.y;

    let bestDistSq = 300 * 300;
    let foundX = 0;
    let foundY = 0;
    let found = false;

    for (let i = 0; i < count; i++) {
      const id = active[i];
      if (kind[id] === DefUnitId.Gracer) continue;
      const ux = dx[id];
      const uy = dy[id];

      // Immediate Broodheart threat
      const bDistSq = distSq(ux, uy, broodX, broodY);
      if (bDistSq < bestDistSq) {
        bestDistSq = bDistSq;
        foundX = ux;
        foundY = uy;
        found = true;
        continue;
      }

      // Torch Troopers or Militia attacking any Hive structure
      for (let h = 0; h < hsCount; h++) {
        const hid = hsActive[h];
        const hDistSq = distSq(ux, uy, hsX[hid], hsY[hid]);
        if (hDistSq < 190 * 190 && hDistSq < bestDistSq) {
          bestDistSq = hDistSq;
          foundX = ux;
          foundY = uy;
          found = true;
          break;
        }
      }
    }

    if (!found) return null;
    this.threatPoint.x = foundX;
    this.threatPoint.y = foundY;
    return this.threatPoint;
  }

  private selectStrategicTarget(
    world: SimWorld,
    broodX: number,
    broodY: number,
    simTime: number,
  ): Point2 {
    const ds = world.defStructs;
    const dsActive = ds.activeList;
    const dsCount = ds.activeCount;
    const dsKind = ds.kind;
    const dsX = ds.x;
    const dsY = ds.y;
    const dsJammed = ds.jammed;

    // Early Gracer herd sweep on Oriel for rapid bonus biomass
    if (this.planetId === 'oriel' && !this.earlySweepReleased && simTime < 60) {
      const du = world.defUnits;
      const dActive = du.activeList;
      const dCount = du.activeCount;
      let bestGracerD2 = 700 * 700;
      let gx = -1;
      let gy = -1;
      for (let i = 0; i < dCount; i++) {
        const id = dActive[i];
        if (du.kind[id] !== DefUnitId.Gracer) continue;
        const d2 = distSq(broodX, broodY, du.x[id], du.y[id]);
        if (d2 < bestGracerD2) {
          bestGracerD2 = d2;
          gx = du.x[id];
          gy = du.y[id];
        }
      }
      if (gx >= 0) {
        this.targetPoint.x = gx;
        this.targetPoint.y = gy;
        return this.targetPoint;
      }
    }

    // Reference front position: current muster point (tracks forward expansion)
    const refX = world.musterX;
    const refY = world.musterY;

    let nearestShId = -1;
    let nearestShD2 = Infinity;

    let nearestUplinkId = -1;
    let nearestUplinkD2 = Infinity;

    let nearestSiloId = -1;
    let nearestSiloD2 = Infinity;

    let nearestAnyId = -1;
    let nearestAnyD2 = Infinity;

    for (let i = 0; i < dsCount; i++) {
      const id = dsActive[i];
      const k = dsKind[id];
      const d2 = distSq(refX, refY, dsX[id], dsY[id]);

      if (k !== DefStructId.Rampart && d2 < nearestAnyD2) {
        nearestAnyD2 = d2;
        nearestAnyId = id;
      }

      if (k === DefStructId.Stronghold) {
        if (d2 < nearestShD2) {
          nearestShD2 = d2;
          nearestShId = id;
        }
      } else if (k === DefStructId.Uplink && dsJammed[id] === 0) {
        if (d2 < nearestUplinkD2) {
          nearestUplinkD2 = d2;
          nearestUplinkId = id;
        }
      } else if (k === DefStructId.ScorchSilo) {
        if (d2 < nearestSiloD2) {
          nearestSiloD2 = d2;
          nearestSiloId = id;
        }
      }
    }

    let chosenId = -1;

    // Priority 1: Scorch Silo when Alarm >= 60%
    if (world.alarm >= 60 && nearestSiloId !== -1) {
      chosenId = nearestSiloId;
    }

    // Priority 2: Nearest un-jammed Uplink (shut down Alarm and dropships)
    if (chosenId === -1 && nearestUplinkId !== -1) {
      const shDist = Math.sqrt(nearestShD2);
      const upDist = Math.sqrt(nearestUplinkD2);
      if (world.alarm >= 15 || upDist <= shDist + 500) {
        chosenId = nearestUplinkId;
      }
    }

    // Priority 3: Nearest Mortar or Glasslance guarding the approach to nearest Stronghold
    if (chosenId === -1 && nearestShId !== -1) {
      const shDist = Math.sqrt(nearestShD2);
      let bestArtId = -1;
      let bestArtD2 = Infinity;
      for (let i = 0; i < dsCount; i++) {
        const id = dsActive[i];
        const k = dsKind[id];
        if (k !== DefStructId.Mortar && k !== DefStructId.Glasslance) continue;
        const d2 = distSq(refX, refY, dsX[id], dsY[id]);
        const d = Math.sqrt(d2);
        if (d <= shDist + 160 && d2 < bestArtD2) {
          bestArtD2 = d2;
          bestArtId = id;
        }
      }
      if (bestArtId !== -1) {
        chosenId = bestArtId;
      }
    }

    // Priority 4: Nearest Stronghold
    if (chosenId === -1) {
      chosenId = nearestShId !== -1 ? nearestShId : nearestAnyId;
    }

    // Override: If a Shield Mast shields our chosen target (within 175 px), target the Shield Mast first!
    if (chosenId !== -1 && dsKind[chosenId] !== DefStructId.ShieldMast) {
      const cx = dsX[chosenId];
      const cy = dsY[chosenId];
      let shieldId = -1;
      let shieldD2 = 175 * 175;
      for (let i = 0; i < dsCount; i++) {
        const id = dsActive[i];
        if (dsKind[id] !== DefStructId.ShieldMast) continue;
        const d2 = distSq(cx, cy, dsX[id], dsY[id]);
        if (d2 < shieldD2) {
          shieldD2 = d2;
          shieldId = id;
        }
      }
      if (shieldId !== -1) {
        chosenId = shieldId;
      }
    }

    // On Rimeholt, if a Rampart Gate or blocking Redoubt stands directly in the Spine Wall corridor
    // between our front and chosen target, focus it first to punch a clean breach.
    if (this.planetId === 'rimeholt' && chosenId !== -1) {
      const tx = dsX[chosenId];
      const ty = dsY[chosenId];
      const segDx = tx - refX;
      const segDy = ty - refY;
      const segLenSq = segDx * segDx + segDy * segDy;
      if (segLenSq > 360 * 360) {
        let blockerId = -1;
        let blockerD2 = Infinity;
        for (let i = 0; i < dsCount; i++) {
          const id = dsActive[i];
          const k = dsKind[id];
          if (k !== DefStructId.Gate && k !== DefStructId.Redoubt) continue;
          const bx = dsX[id];
          const by = dsY[id];
          const proj = ((bx - refX) * segDx + (by - refY) * segDy) / segLenSq;
          if (proj <= 0.1 || proj >= 0.85) continue;
          const px = refX + segDx * proj;
          const py = refY + segDy * proj;
          if (distSq(bx, by, px, py) <= 220 * 220) {
            const d2 = distSq(refX, refY, bx, by);
            if (d2 < blockerD2) {
              blockerD2 = d2;
              blockerId = id;
            }
          }
        }
        if (blockerId !== -1) {
          chosenId = blockerId;
        }
      }
    }

    if (chosenId !== -1) {
      this.targetPoint.x = dsX[chosenId];
      this.targetPoint.y = dsY[chosenId];
    } else {
      this.targetPoint.x = WORLD_W * 0.5;
      this.targetPoint.y = WORLD_H * 0.5;
    }
    return this.targetPoint;
  }

  private updateForwardMuster(
    world: SimWorld,
    broodX: number,
    broodY: number,
    targetX: number,
    targetY: number,
  ): void {
    const hs = world.hiveStructs;
    const active = hs.activeList;
    const count = hs.activeCount;
    const kind = hs.kind;
    const hx = hs.x;
    const hy = hs.y;

    // Pick Broodheart or the most forward Choir Spire that isn't directly under enemy fire
    let bestX = broodX;
    let bestY = broodY;
    let bestD2 = distSq(broodX, broodY, targetX, targetY);

    for (let i = 0; i < count; i++) {
      const id = active[i];
      if (kind[id] !== HiveStructId.ChoirSpire) continue;
      const sx = hx[id];
      const sy = hy[id];
      if (!this.isPointSafeFromTurrets(world, sx, sy, 64)) continue;
      const d2 = distSq(sx, sy, targetX, targetY);
      if (d2 < bestD2) {
        bestD2 = d2;
        bestX = sx;
        bestY = sy;
      }
    }

    // Offset slightly toward the current target on passable terrain
    const dx = targetX - bestX;
    const dy = targetY - bestY;
    const len = Math.hypot(dx, dy);
    let mx = bestX;
    let my = bestY;
    if (len > 32) {
      const candX = Math.max(48, Math.min(WORLD_W - 48, bestX + (dx / len) * 96));
      const candY = Math.max(48, Math.min(WORLD_H - 48, bestY + (dy / len) * 96));
      const tx = (candX * INV_TILE) | 0;
      const ty = (candY * INV_TILE) | 0;
      if (
        world.costGrid[ty * MAP_W + tx] < FLOW_WALL_COST &&
        this.isPointSafeFromTurrets(world, candX, candY, 56)
      ) {
        mx = candX;
        my = candY;
      }
    }

    if (distSq(world.musterX, world.musterY, mx, my) > 96 * 96) {
      setMusterPoint(world, mx, my);
    }
  }

  private runBuildAction(
    world: SimWorld,
    broodTx: number,
    broodTy: number,
    broodX: number,
    broodY: number,
    pitCount: number,
    gutCount: number,
    spireCount: number,
    anchorCount: number,
    simTime: number,
    targetX: number,
    targetY: number,
  ): boolean {
    const pitCost = HIVE_STRUCTURES[HiveStructId.BirthingPit].cost;
    const gutCost = HIVE_STRUCTURES[HiveStructId.GutPool].cost;
    const spireCost = HIVE_STRUCTURES[HiveStructId.ChoirSpire].cost;

    // --- OPENING PHASE (2 Skitterling Pits + 1 Gut Pool = 200 B) ---
    if (pitCount === 0) {
      if (world.biomass >= pitCost) {
        return this.tryPlacePit(world, broodTx, broodTy, StrainId.Skitterling);
      }
      return false;
    }
    if (gutCount === 0) {
      if (world.biomass >= gutCost) {
        return this.tryPlaceGutPool(world, anchorCount, 200);
      }
      return false;
    }
    if (pitCount === 1) {
      if (world.biomass >= pitCost) {
        return this.tryPlacePit(world, broodTx, broodTy, StrainId.Skitterling);
      }
      return false;
    }

    // --- MACRO EXPANSION & SCALING ---
    const willRatio = world.willCap > 0 ? world.willUsed / world.willCap : 1;
    const desiredSpires = Math.min(MAX_SPIRES, 1 + Math.floor(simTime / 28));
    const income = world.stats.income;

    // 1. Urgent or scheduled Choir Spire expansion — SAVE biomass instead of draining into pits!
    const needSpire =
      spireCount < MAX_SPIRES &&
      (willRatio >= 0.56 ||
        spireCount < desiredSpires ||
        (world.willCap < 17_500 && spireCount < 16 && pitCount >= 4));
    if (needSpire) {
      if (world.biomass >= spireCost) {
        if (this.tryPlaceChoirSpire(world, anchorCount, broodX, broodY, targetX, targetY)) {
          return true;
        }
      } else if (pitCount >= 3 || (pitCount >= 2 && spireCount === 0)) {
        // Hold biomass so pits/guts don't starve Choir Spire construction!
        return false;
      }
    }

    // 2. Resonant Spire upgrade if it immediately Hushes an un-jammed Uplink (within 18 tiles)
    const resonantCost = HIVE_STRUCTURES[HiveStructId.ChoirSpire].upgradeCost ?? 250;
    const hushSpireId = this.findSpireToHushUplink(world);
    if (hushSpireId !== -1) {
      if (world.biomass >= resonantCost && upgradeStructure(world, hushSpireId)) {
        return true;
      }
      if (world.unJammedUplinks > 0 && world.biomass >= 120) {
        return false; // save briefly to immediately Hush the Uplink
      }
    }

    // 3. Expand Gut Pools onto high-flora Bloom tiles before spamming more pits
    const maxGutsNow = Math.min(MAX_GUTS, 1 + spireCount);
    if (gutCount < maxGutsNow) {
      if (world.biomass >= gutCost) {
        const minFloraThreshold = gutCount < 3 ? 500 : 900;
        if (this.tryPlaceGutPool(world, anchorCount, minFloraThreshold)) {
          return true;
        }
      } else if (pitCount >= 3 && gutCount < 3) {
        return false; // save for early Gut Pool economy acceleration
      }
    }

    // 4. Fast early pit ramp to 4 pits (brings Scythejaws & Retchers online quickly)
    if (pitCount < 4 && world.biomass >= pitCost) {
      const strain = this.chooseNextPitStrain(world, pitCount);
      if (this.tryPlacePitNearAnchors(world, broodTx, broodTy, anchorCount, targetX, targetY, strain)) {
        return true;
      }
    }

    // 5. Scale Birthing Pits smoothly with income & biomass
    const healthyIncome =
      income.totalPerSec >= income.spendRatePerSec * 0.72 || world.biomass >= 160;
    if (pitCount < MAX_PITS && world.biomass >= pitCost && (pitCount < 6 || healthyIncome)) {
      const strain = this.chooseNextPitStrain(world, pitCount);
      if (this.tryPlacePitNearAnchors(world, broodTx, broodTy, anchorCount, targetX, targetY, strain)) {
        return true;
      }
    }

    // 6. Upgrade high-value Gut Pools to Deep Gut (200 B)
    const deepGutCost = HIVE_STRUCTURES[HiveStructId.GutPool].upgradeCost ?? 200;
    if (pitCount >= 4 && world.biomass >= deepGutCost + 40) {
      const gutId = this.findBestGutToUpgrade(world, 1000);
      if (gutId !== -1 && upgradeStructure(world, gutId)) {
        return true;
      }
    }

    // 7. Upgrade Birthing Pits to Dilated Pit (150 B) for explosive swarm density
    const dilatedCost = HIVE_STRUCTURES[HiveStructId.BirthingPit].upgradeCost ?? 150;
    if (pitCount >= 5 && world.biomass >= dilatedCost + 40) {
      const pitId = this.findBestPitToUpgrade(world);
      if (pitId !== -1 && upgradeStructure(world, pitId)) {
        return true;
      }
    }

    // 8. Late-game Resonant Spire upgrades to push Bloom & Hush further
    if (spireCount >= 4 && world.biomass >= resonantCost + 140) {
      const spireId = this.findForwardSpireToUpgrade(world, targetX, targetY);
      if (spireId !== -1 && upgradeStructure(world, spireId)) {
        return true;
      }
    }

    // 9. Overflow biomass -> extra Choir Spire for even higher Will cap
    if (spireCount < MAX_SPIRES && world.biomass >= 360) {
      if (this.tryPlaceChoirSpire(world, anchorCount, broodX, broodY, targetX, targetY)) {
        return true;
      }
    }

    return false;
  }

  private chooseNextPitStrain(world: SimWorld, currentPitCount: number): StrainType {
    const unlocked = world.bonuses.unlockedStrains;
    const weights = PLANET_STRAIN_WEIGHTS[this.planetId];

    // Normalize weights across currently unlocked pit strains
    let totalWeight = 0;
    for (let i = 0; i < PIT_STRAINS.length; i++) {
      const st = PIT_STRAINS[i];
      if (!unlocked.includes(st)) continue;
      totalWeight += weights[st];
    }

    if (totalWeight <= 0) {
      return StrainId.Skitterling;
    }

    const nextTotal = currentPitCount + 1;
    let bestStrain: StrainType = StrainId.Skitterling;
    let bestDeficit = -Infinity;

    for (let i = 0; i < PIT_STRAINS.length; i++) {
      const st = PIT_STRAINS[i];
      if (!unlocked.includes(st)) continue;
      const w = weights[st];
      if (w <= 0) continue;

      const normWeight = w / totalWeight;
      let desired = normWeight * nextTotal;

      // On Rimeholt/Vitrine, ensure key specialist counters come online by pit 4..7
      if (this.planetId !== 'oriel' && this.planetId !== 'tutorial') {
        if (st === StrainId.Scythejaw && currentPitCount >= 2 && this.pitStrainCounts[st] === 0) {
          desired += 1.5;
        } else if (st === StrainId.Retcher && currentPitCount >= 3 && this.pitStrainCounts[st] === 0) {
          desired += 1.4;
        } else if (st === StrainId.Bulwark && currentPitCount >= 4 && this.pitStrainCounts[st] === 0) {
          desired += 1.3;
        } else if (st === StrainId.Murmur && currentPitCount >= 5 && this.pitStrainCounts[st] === 0) {
          desired += 1.2;
        } else if (st === StrainId.Delver && currentPitCount >= 6 && this.pitStrainCounts[st] === 0) {
          desired += 1.1;
        }
      }

      const deficit = desired - this.pitStrainCounts[st];
      if (deficit > bestDeficit) {
        bestDeficit = deficit;
        bestStrain = st;
      }
    }

    return bestStrain;
  }

  private tryPlacePitNearAnchors(
    world: SimWorld,
    broodTx: number,
    broodTy: number,
    anchorCount: number,
    targetX: number,
    targetY: number,
    strain: StrainType,
  ): boolean {
    // Place first 6 pits around Broodheart; later pits also sprout near forward safe Choir Spires
    const hs = world.hiveStructs;
    if (anchorCount > 1 && this.pitStrainCounts[strain] > 0) {
      let bestAnchorIdx = 0;
      let bestD2 = distSq(broodTx * TILE_SIZE, broodTy * TILE_SIZE, targetX, targetY);
      for (let a = 1; a < anchorCount; a++) {
        const ax = this.anchorTx[a] * TILE_SIZE;
        const ay = this.anchorTy[a] * TILE_SIZE;
        if (!this.isPointSafeFromTurrets(world, ax, ay, 80)) continue;
        const id = this.anchorIds[a];
        if (hs.kind[id] !== HiveStructId.ChoirSpire) continue;
        const d2 = distSq(ax, ay, targetX, targetY);
        if (d2 < bestD2) {
          bestD2 = d2;
          bestAnchorIdx = a;
        }
      }
      if (
        bestAnchorIdx > 0 &&
        this.tryPlacePit(world, this.anchorTx[bestAnchorIdx], this.anchorTy[bestAnchorIdx], strain)
      ) {
        return true;
      }
    }
    return this.tryPlacePit(world, broodTx, broodTy, strain);
  }

  private tryPlacePit(
    world: SimWorld,
    centerTx: number,
    centerTy: number,
    strain: StrainType,
  ): boolean {
    // Deterministic ring search around anchor
    for (let r = 3; r <= 18; r += 2) {
      for (let dy = -r; dy <= r; dy += 2) {
        for (let dx = -r; dx <= r; dx += 2) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const tx = clampTileX(centerTx + dx);
          const ty = clampTileY(centerTy + dy);
          if (!canPlaceStructure(world, HiveStructId.BirthingPit, tx, ty)) continue;
          const wx = (tx + 1) * TILE_SIZE;
          const wy = (ty + 1) * TILE_SIZE;
          if (!this.isPointSafeFromTurrets(world, wx, wy, 48)) continue;
          if (placeStructure(world, HiveStructId.BirthingPit, tx, ty, strain) !== -1) {
            return true;
          }
        }
      }
    }
    return false;
  }

  private scoreFloraDisc(world: SimWorld, centerTx: number, centerTy: number): number {
    const flora = world.flora;
    const bloom = world.bloom;
    const gutBoost = world.gutBoost;
    const terrain = world.terrain;
    const siliconPenalty = world.glassPlanet && !world.bonuses.hasGlassGut;
    const r = HIVE_STRUCTURES[HiveStructId.GutPool].gutRadius;
    const r2 = r * r;

    const minX = Math.max(0, centerTx - r);
    const maxX = Math.min(MAP_W - 1, centerTx + r);
    const minY = Math.max(0, centerTy - r);
    const maxY = Math.min(MAP_H - 1, centerTy + r);

    let sum = 0;
    // Stride 2 sampling inside the r7 disc (~38 samples) scaled by 4 for fast evaluation
    for (let y = minY; y <= maxY; y += 2) {
      const dy = y - centerTy;
      const row = y * MAP_W;
      for (let x = minX; x <= maxX; x += 2) {
        const dx = x - centerTx;
        if (dx * dx + dy * dy > r2) continue;
        const idx = row + x;
        const f = flora[idx];
        if (f <= 1) continue;
        if (gutBoost[idx] >= ECONOMY_CONFIG.gutMaxStacks) continue;

        let effective = f;
        if (siliconPenalty && terrain[idx] === TerrainId.ChimeCoral) {
          effective *= ECONOMY_CONFIG.siliconFloraPenalty;
        }
        // Favor tiles already on Bloom (immediate yield), discount un-bloomed edge tiles
        const bloomWeight = bloom[idx] >= BLOOM_THRESHOLD ? 1.0 : 0.35;
        // Favor unsaturated tiles (0 stacks > 1 stack > 2 stacks)
        const stackWeight = gutBoost[idx] === 0 ? 1.0 : gutBoost[idx] === 1 ? 0.65 : 0.35;
        sum += effective * bloomWeight * stackWeight * 4;
      }
    }
    return sum;
  }

  private tryPlaceGutPool(
    world: SimWorld,
    anchorCount: number,
    minFloraThreshold: number,
  ): boolean {
    const best = this.tmpTile;
    best.tx = -1;
    best.ty = -1;
    best.score = minFloraThreshold;

    const bloom = world.bloom;

    for (let a = 0; a < anchorCount; a++) {
      const ax = this.anchorTx[a];
      const ay = this.anchorTy[a];
      const minX = Math.max(2, ax - 11);
      const maxX = Math.min(MAP_W - 4, ax + 11);
      const minY = Math.max(2, ay - 11);
      const maxY = Math.min(MAP_H - 4, ay + 11);

      for (let ty = minY; ty <= maxY; ty += 3) {
        const row = ty * MAP_W;
        for (let tx = minX; tx <= maxX; tx += 3) {
          if (bloom[row + tx] < BLOOM_THRESHOLD) continue;
          if (!canPlaceStructure(world, HiveStructId.GutPool, tx, ty)) continue;
          const wx = (tx + 1) * TILE_SIZE;
          const wy = (ty + 1) * TILE_SIZE;
          if (!this.isPointSafeFromTurrets(world, wx, wy, 48)) continue;

          const score = this.scoreFloraDisc(world, tx + 1, ty + 1);
          if (score > best.score) {
            best.score = score;
            best.tx = tx;
            best.ty = ty;
          }
        }
      }
    }

    if (best.tx !== -1) {
      return placeStructure(world, HiveStructId.GutPool, best.tx, best.ty) !== -1;
    }
    return false;
  }

  private tryPlaceChoirSpire(
    world: SimWorld,
    anchorCount: number,
    broodX: number,
    broodY: number,
    targetX: number,
    targetY: number,
  ): boolean {
    // Pick leapfrog destination:
    // Priority A: Nearest un-jammed Uplink (hush it to freeze Alarm!)
    // Priority B: Alternating between rich untouched flora patch & advancing toward Stronghold target
    let goalX = targetX;
    let goalY = targetY;
    let aimingUplink = false;

    const uplinkTarget = this.findBestUplinkForLeapfrog(world, broodX, broodY);
    if (uplinkTarget !== null) {
      goalX = uplinkTarget.x;
      goalY = uplinkTarget.y;
      aimingUplink = true;
    } else if ((this.spireExpandToggle & 1) === 0) {
      const richPatch = this.findRichFloraGoal(world, anchorCount);
      if (richPatch !== null) {
        goalX = richPatch.x;
        goalY = richPatch.y;
      }
    }

    let best = this.findBestSpireTile(world, anchorCount, goalX, goalY, 6, aimingUplink);
    if (best.tx === -1) {
      // Relax spacing so Will cap can always keep growing even in tight terrain
      best = this.findBestSpireTile(world, anchorCount, targetX, targetY, 4, false);
    }

    if (best.tx !== -1 && placeStructure(world, HiveStructId.ChoirSpire, best.tx, best.ty) !== -1) {
      this.spireExpandToggle++;
      return true;
    }
    return false;
  }

  private findBestSpireTile(
    world: SimWorld,
    anchorCount: number,
    goalX: number,
    goalY: number,
    minSpireSpacingTiles: number,
    allowNearUplink: boolean,
  ): TileScore {
    const best = this.tmpTile;
    best.tx = -1;
    best.ty = -1;
    best.score = -Infinity;

    const bloom = world.bloom;
    const hs = world.hiveStructs;
    const hsActive = hs.activeList;
    const hsCount = hs.activeCount;
    const hsKind = hs.kind;
    const hsTx = hs.tileX;
    const hsTy = hs.tileY;
    const minSpacingSq = minSpireSpacingTiles * minSpireSpacingTiles;

    for (let a = 0; a < anchorCount; a++) {
      const ax = this.anchorTx[a];
      const ay = this.anchorTy[a];
      const minX = Math.max(2, ax - 12);
      const maxX = Math.min(MAP_W - 3, ax + 12);
      const minY = Math.max(2, ay - 12);
      const maxY = Math.min(MAP_H - 3, ay + 12);

      for (let ty = minY; ty <= maxY; ty += 2) {
        const row = ty * MAP_W;
        for (let tx = minX; tx <= maxX; tx += 2) {
          if (bloom[row + tx] < BLOOM_THRESHOLD) continue;
          if (!canPlaceStructure(world, HiveStructId.ChoirSpire, tx, ty)) continue;

          // Keep Spires spaced apart so Bloom expands efficiently
          let tooClose = false;
          for (let h = 0; h < hsCount; h++) {
            const hid = hsActive[h];
            const k = hsKind[hid];
            if (k !== HiveStructId.ChoirSpire && k !== HiveStructId.Broodheart) continue;
            const ddx = tx - hsTx[hid];
            const ddy = ty - hsTy[hid];
            if (ddx * ddx + ddy * ddy < minSpacingSq) {
              tooClose = true;
              break;
            }
          }
          if (tooClose) continue;

          const wx = (tx + 0.5) * TILE_SIZE;
          const wy = (ty + 0.5) * TILE_SIZE;
          if (!this.isPointSafeFromTurrets(world, wx, wy, allowNearUplink ? 32 : 56)) continue;

          const distToGoal = Math.hypot(goalX - wx, goalY - wy);
          // Bonus for placing near high untouched flora so the new Bloom feeds economy too
          const localFlora = world.flora[row + tx];
          const score = -distToGoal + localFlora * 1.4;
          if (score > best.score) {
            best.score = score;
            best.tx = tx;
            best.ty = ty;
          }
        }
      }
    }

    return best;
  }

  private findBestUplinkForLeapfrog(
    world: SimWorld,
    broodX: number,
    broodY: number,
  ): Point2 | null {
    const ds = world.defStructs;
    const active = ds.activeList;
    const count = ds.activeCount;
    let bestId = -1;
    let bestD2 = Infinity;

    for (let i = 0; i < count; i++) {
      const id = active[i];
      if (ds.kind[id] !== DefStructId.Uplink) continue;
      if (ds.jammed[id] === 1) continue;
      const d2 = distSq(broodX, broodY, ds.x[id], ds.y[id]);
      if (d2 < bestD2) {
        bestD2 = d2;
        bestId = id;
      }
    }

    if (bestId === -1) return null;
    this.goalPoint.x = ds.x[bestId];
    this.goalPoint.y = ds.y[bestId];
    return this.goalPoint;
  }

  private findRichFloraGoal(world: SimWorld, anchorCount: number): Point2 | null {
    // Sample coarse grid (step 8 tiles) for rich un-bloomed flora near our existing Bloom anchors
    const flora = world.flora;
    const bloom = world.bloom;
    const terrain = world.terrain;
    const siliconPenalty = world.glassPlanet && !world.bonuses.hasGlassGut;

    let bestScore = 0;
    let bestX = -1;
    let bestY = -1;

    for (let ty = 8; ty < MAP_H - 8; ty += 8) {
      const row = ty * MAP_W;
      for (let tx = 8; tx < MAP_W - 8; tx += 8) {
        const idx = row + tx;
        if (bloom[idx] >= BLOOM_THRESHOLD) continue;
        let f = flora[idx];
        if (f < 35) continue;
        if (siliconPenalty && terrain[idx] === TerrainId.ChimeCoral) {
          f *= ECONOMY_CONFIG.siliconFloraPenalty;
          if (f < 25) continue;
        }
        const wx = (tx + 0.5) * TILE_SIZE;
        const wy = (ty + 0.5) * TILE_SIZE;
        if (!this.isPointSafeFromTurrets(world, wx, wy, 72)) continue;

        let minAnchorDist = Infinity;
        for (let a = 0; a < anchorCount; a++) {
          const d = Math.hypot(tx - this.anchorTx[a], ty - this.anchorTy[a]);
          if (d < minAnchorDist) minAnchorDist = d;
        }
        if (minAnchorDist > 42) continue;
        const score = f * 10 - minAnchorDist * 14;
        if (score > bestScore) {
          bestScore = score;
          bestX = wx;
          bestY = wy;
        }
      }
    }

    if (bestX < 0) return null;
    this.goalPoint.x = bestX;
    this.goalPoint.y = bestY;
    return this.goalPoint;
  }

  private findSpireToHushUplink(world: SimWorld): number {
    const hs = world.hiveStructs;
    const ds = world.defStructs;
    const resonantRadiusPx = ECONOMY_CONFIG.resonantSpireHushRadius * TILE_SIZE;
    const r2 = resonantRadiusPx * resonantRadiusPx;

    for (let i = 0; i < hs.activeCount; i++) {
      const sid = hs.activeList[i];
      if (hs.kind[sid] !== HiveStructId.ChoirSpire || hs.upgraded[sid] === 1) continue;
      const sx = hs.x[sid];
      const sy = hs.y[sid];
      for (let j = 0; j < ds.activeCount; j++) {
        const did = ds.activeList[j];
        if (ds.kind[did] !== DefStructId.Uplink || ds.jammed[did] === 1) continue;
        if (distSq(sx, sy, ds.x[did], ds.y[did]) <= r2) {
          return sid;
        }
      }
    }
    return -1;
  }

  private findBestGutToUpgrade(world: SimWorld, minFloraScore: number): number {
    const hs = world.hiveStructs;
    let bestId = -1;
    let bestScore = minFloraScore;

    for (let i = 0; i < hs.activeCount; i++) {
      const id = hs.activeList[i];
      if (hs.kind[id] !== HiveStructId.GutPool || hs.upgraded[id] === 1) continue;
      const score = this.scoreFloraDisc(world, hs.tileX[id] + 1, hs.tileY[id] + 1);
      if (score > bestScore) {
        bestScore = score;
        bestId = id;
      }
    }
    return bestId;
  }

  private findBestPitToUpgrade(world: SimWorld): number {
    const hs = world.hiveStructs;
    // Prioritize upgrading non-fodder high-impact pits first, then Skitterling pits for huge swarm volume
    let bestId = -1;
    let bestPriority = -1;

    for (let i = 0; i < hs.activeCount; i++) {
      const id = hs.activeList[i];
      if (hs.kind[id] !== HiveStructId.BirthingPit || hs.upgraded[id] === 1) continue;
      const st = hs.spawnStrain[id];
      let prio = 1;
      if (st === StrainId.Retcher || st === StrainId.Scythejaw) prio = 4;
      else if (st === StrainId.Bulwark || st === StrainId.Murmur) prio = 3;
      else if (st === StrainId.Skitterling) prio = 2;
      if (prio > bestPriority) {
        bestPriority = prio;
        bestId = id;
      }
    }
    return bestId;
  }

  private findForwardSpireToUpgrade(world: SimWorld, targetX: number, targetY: number): number {
    const hs = world.hiveStructs;
    let bestId = -1;
    let bestD2 = Infinity;

    for (let i = 0; i < hs.activeCount; i++) {
      const id = hs.activeList[i];
      if (hs.kind[id] !== HiveStructId.ChoirSpire || hs.upgraded[id] === 1) continue;
      const d2 = distSq(hs.x[id], hs.y[id], targetX, targetY);
      if (d2 < bestD2) {
        bestD2 = d2;
        bestId = id;
      }
    }
    return bestId;
  }

  private isPointSafeFromTurrets(
    world: SimWorld,
    wx: number,
    wy: number,
    marginPx: number,
  ): boolean {
    const ds = world.defStructs;
    const dsActive = ds.activeList;
    const dsCount = ds.activeCount;
    const dsKind = ds.kind;
    const dsX = ds.x;
    const dsY = ds.y;

    for (let i = 0; i < dsCount; i++) {
      const id = dsActive[i];
      const k = dsKind[id];
      if (
        k !== DefStructId.Redoubt &&
        k !== DefStructId.Glasslance &&
        k !== DefStructId.Stronghold
      ) {
        continue;
      }
      const def = DEF_STRUCTURES[k as keyof typeof DEF_STRUCTURES];
      const dangerRange = (k === DefStructId.Stronghold ? 160 : def.range) + marginPx;
      if (distSq(wx, wy, dsX[id], dsY[id]) < dangerRange * dangerRange) {
        return false;
      }
    }

    // Avoid building right beside active Torch Troopers
    const du = world.defUnits;
    const duActive = du.activeList;
    const duCount = du.activeCount;
    for (let i = 0; i < duCount; i++) {
      const id = duActive[i];
      if (du.kind[id] === DefUnitId.Gracer) continue;
      if (distSq(wx, wy, du.x[id], du.y[id]) < 120 * 120) {
        return false;
      }
    }

    return true;
  }

  private maybeReleaseWave(world: SimWorld, musterTotal: number, simTime: number): void {
    if (musterTotal <= 0) return;

    const activeInWaves = Math.max(0, world.hive.activeCount - musterTotal);
    const availableWillHeadroom = Math.max(120, world.willCap - activeInWaves);

    let desiredSize: number;
    if (simTime < 85) {
      // Small opening sweep (~120–200) to harvest Gracers and clear forward patrols
      desiredSize = !this.earlySweepReleased ? 120 : 200;
    } else if (simTime < 270) {
      // Mid-game combined waves (~600–2,400) to break Redoubts, Uplinks, and Rampart Gates
      const t = (simTime - 85) / 185;
      desiredSize = Math.round(600 + t * 1800);
    } else {
      // Late-game overwhelming tides (~8,000–13,500) to smash Strongholds and showcase 10,000+ swarms
      const baseLate = this.planetId === 'oriel' ? 10500 : 6500;
      desiredSize = Math.min(13500, Math.max(baseLate, Math.floor(world.willCap * 0.62)));
    }

    // Never stall waiting for a wave larger than our current Will capacity allows
    const cappedDesired = Math.min(desiredSize, Math.floor(availableWillHeadroom * 0.78));
    const nearWillCap = world.willCap > 0 && world.willUsed >= world.willCap * 0.85 && musterTotal >= 200;
    const waitWindowSec = simTime >= 270 && this.planetId === 'oriel' ? 110 : 55;
    const longWait = world.tick - this.lastReleaseTick >= waitWindowSec * TICK_RATE && musterTotal >= 350;

    if (musterTotal >= Math.max(60, cappedDesired) || nearWillCap || longWait) {
      if (releaseWave(world) > 0) {
        this.lastReleaseTick = world.tick;
        this.earlySweepReleased = true;
      }
    }
  }
}
